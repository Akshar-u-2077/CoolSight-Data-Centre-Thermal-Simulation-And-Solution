import http from 'node:http';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import {
  DEFAULT_SITE_CONFIG,
  buildZoneSnapshot,
  buildOperatorTriageMap,
  buildHallRecoverySummary,
  collectTelemetryDetections,
  findNearbyHealthyRackIds,
} from '../../packages/core/engine.ts';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const ROOT = path.resolve(__dirname, '..', '..');

const TELEMETRY_PATH = path.join(ROOT, 'data', 'coolsight_telemetry.json');
const MANIFEST_PATH = path.join(ROOT, 'data', 'dataset_manifest.json');
const STORE_PATH = path.join(__dirname, 'store.json');
const PORT = Number(process.env.PORT || 4000);

// Load normalized Hugging Face telemetry
const telemetry = JSON.parse(fs.readFileSync(TELEMETRY_PATH, 'utf-8'));
const manifest = JSON.parse(fs.readFileSync(MANIFEST_PATH, 'utf-8'));

const DEFAULT_PERSISTED = {
  tick: 24, // Start at an informative demo tick where Zone A is cool, B3 is warm, and C2 is heating up
  config: { ...DEFAULT_SITE_CONFIG },
  setpoints: Object.fromEntries(telemetry.zones.map((z) => [z.id, z.baseSetpointC])),
  staleSimulatedRackIds: [],
  damagedFanRackIds: [],
  degradingFanRackIds: [],
  repairedFansCount: 0,
  interruption: {
    active: false,
    mode: 'none', // 'none' | 'uniform_outage' | 'localized_bank'
    coolingDistribution: 'uniform', // 'uniform' | 'localized'
    affectedZoneIds: [],
    startedAtTick: null,
    restoredAtTick: null,
    startedAtSimTs: null,
    restoredAtSimTs: null,
    peakTempDuringOutageC: null,
    recoveryStepsElapsed: 0,
  },
  auditLog: [],
  ingestedOverrides: {}, // rackId -> TelemetryReading[]
};

function loadStore() {
  try {
    if (fs.existsSync(STORE_PATH)) {
      const parsed = JSON.parse(fs.readFileSync(STORE_PATH, 'utf-8'));
      return {
        ...DEFAULT_PERSISTED,
        ...parsed,
        config: { ...DEFAULT_SITE_CONFIG, ...(parsed.config || {}) },
        setpoints: { ...DEFAULT_PERSISTED.setpoints, ...(parsed.setpoints || {}) },
        damagedFanRackIds: Array.isArray(parsed.damagedFanRackIds) ? parsed.damagedFanRackIds : [],
        degradingFanRackIds: Array.isArray(parsed.degradingFanRackIds) ? parsed.degradingFanRackIds : [],
        repairedFansCount: Number(parsed.repairedFansCount || 0),
        interruption: { ...DEFAULT_PERSISTED.interruption, ...(parsed.interruption || {}) },
      };
    }
  } catch (err) {
    console.warn('Could not load store.json, using defaults:', err.message);
  }
  return structuredClone(DEFAULT_PERSISTED);
}

let store = loadStore();

function saveStore() {
  try {
    fs.writeFileSync(STORE_PATH, JSON.stringify(store, null, 2), 'utf-8');
  } catch (err) {
    console.warn('Could not persist store.json:', err.message);
  }
}

function applyInterruptionPhysics(reading, rack, tickIdx, intr) {
  if (!intr || (intr.mode === 'none' && !intr.active && intr.restoredAtTick === null)) {
    return reading;
  }
  const isAffected = intr.affectedZoneIds.includes(rack.zoneId);
  const powerScale = Math.max(0.6, rack.ratedPowerKw / 8.0);
  const localizedMultiplier = intr.coolingDistribution === 'localized' ? 1.45 : 1.0;

  if (intr.active && isAffected) {
    const elapsedTicks = Math.max(1, tickIdx - (intr.startedAtTick ?? tickIdx) + 1);
    const deltaTempC = Math.round(elapsedTicks * 1.15 * powerScale * localizedMultiplier * 100) / 100;
    const baseAirflow = reading.airflowPct ?? 85;
    const droppedAirflow = intr.mode === 'localized_bank'
      ? Math.max(12, Math.round((baseAirflow * 0.22) * 10) / 10)
      : Math.max(5, Math.round((baseAirflow * 0.08) * 10) / 10);
    return {
      ...reading,
      inletTempC: Math.round((reading.inletTempC + deltaTempC) * 100) / 100,
      outletTempC: reading.outletTempC !== null ? Math.round((reading.outletTempC + deltaTempC * 1.25) * 100) / 100 : null,
      airflowPct: droppedAirflow,
      airflowCfm: reading.airflowCfm !== null ? Math.round(reading.airflowCfm * (droppedAirflow / 100)) : null,
    };
  }

  if (!intr.active && intr.restoredAtTick !== null && intr.recoveryStepsElapsed > 0) {
    // Post-return thermal recovery lag: localized cooling lags longer in interior zones than uniform cooling
    const decayTicks = Math.max(0, 6 - intr.recoveryStepsElapsed);
    if (decayTicks > 0) {
      const lagFactor = intr.coolingDistribution === 'localized' ? 0.85 : 0.45;
      const residualHeatC = Math.round(decayTicks * 0.75 * powerScale * lagFactor * 100) / 100;
      return {
        ...reading,
        inletTempC: Math.round((reading.inletTempC + residualHeatC) * 100) / 100,
        outletTempC: reading.outletTempC !== null ? Math.round((reading.outletTempC + residualHeatC * 1.1) * 100) / 100 : null,
        airflowPct: Math.min(100, Math.round(((reading.airflowPct ?? 85) + 12) * 10) / 10),
      };
    }
  }
  return reading;
}

function resolveRecoveryPhase(intr, maxTempC) {
  if (intr.active) return 'interrupted';
  if (intr.restoredAtTick === null) return 'normal';
  if (intr.recoveryStepsElapsed <= 2 || maxTempC >= 27.0) return 'recovering_saturated';
  if (intr.recoveryStepsElapsed <= 5 || maxTempC >= 24.5) return 'recovering_stabilizing';
  return 'recovered';
}

function applyFanPhysics(reading, rack, damagedSet, degradingSet, boostedByMap) {
  if (damagedSet.has(rack.id)) {
    const baseFlow = reading.airflowPct ?? 80;
    // Nearby boosted fans partially preserve airflow while the damaged fan is awaiting repair
    const compensatedFlow = Math.max(28, Math.round(baseFlow * 0.52 * 10) / 10);
    return {
      ...reading,
      fanSpeedPct: 8,
      airflowPct: compensatedFlow,
      inletTempC: Math.round((reading.inletTempC + 1.45) * 100) / 100,
    };
  }
  if (boostedByMap.has(rack.id)) {
    const baseFlow = reading.airflowPct ?? 75;
    return {
      ...reading,
      fanSpeedPct: 100,
      airflowPct: Math.min(100, Math.round((baseFlow + 24) * 10) / 10),
    };
  }
  if (degradingSet.has(rack.id)) {
    return {
      ...reading,
      fanSpeedPct: 62,
      airflowPct: reading.airflowPct !== null ? Math.max(35, Math.round((reading.airflowPct - 8) * 10) / 10) : 65,
    };
  }
  return reading;
}

function getCurrentHallState() {
  const tickIndex = Math.max(0, Math.min(telemetry.timeline.length - 1, store.tick));
  const currentFrame = telemetry.timeline[tickIndex];
  const nowSimTs = currentFrame.timestamp;
  const intr = store.interruption || DEFAULT_PERSISTED.interruption;
  const damagedSet = new Set(store.damagedFanRackIds || []);
  const degradingSet = new Set(store.degradingFanRackIds || []);
  const boostedByMap = new Map();

  for (const z of telemetry.zones) {
    const zoneRacks = telemetry.racks.filter((r) => r.zoneId === z.id);
    for (const dmgId of damagedSet) {
      const dmgRack = zoneRacks.find((r) => r.id === dmgId);
      if (!dmgRack) continue;
      for (const nId of findNearbyHealthyRackIds(dmgRack, zoneRacks, damagedSet, 2)) {
        const arr = boostedByMap.get(nId) || [];
        arr.push(dmgId);
        boostedByMap.set(nId, arr);
      }
    }
  }

  const historyByRack = new Map();
  const latestByRack = new Map();

  for (const rack of telemetry.racks) {
    const rackHist = [];
    for (let i = Math.max(0, tickIndex - 11); i <= tickIndex; i++) {
      const raw = telemetry.timeline[i].readings.find((x) => x.rackId === rack.id);
      if (raw) {
        const afterIntr = applyInterruptionPhysics(raw, rack, i, intr);
        rackHist.push(applyFanPhysics(afterIntr, rack, damagedSet, degradingSet, boostedByMap));
      }
    }
    const extra = store.ingestedOverrides[rack.id] || [];
    const combined = [...rackHist, ...extra];
    historyByRack.set(rack.id, combined);
    latestByRack.set(rack.id, combined[combined.length - 1]);
  }

  const currentMaxTempC = Math.max(
    ...Array.from(latestByRack.values()).map((r) => r.inletTempC)
  );
  if (intr.active) {
    intr.peakTempDuringOutageC = Math.max(intr.peakTempDuringOutageC ?? currentMaxTempC, currentMaxTempC);
  }
  const recoveryPhase = resolveRecoveryPhase(intr, currentMaxTempC);
  const interruptionState = {
    active: Boolean(intr.active),
    mode: intr.mode || 'none',
    coolingDistribution: intr.coolingDistribution || 'uniform',
    affectedZoneIds: intr.affectedZoneIds || [],
    affectedCoolingUnits: telemetry.zones
      .filter((z) => (intr.affectedZoneIds || []).includes(z.id))
      .map((z) => z.coolingUnitId),
    capacityRemainingPct: !intr.active
      ? 100
      : intr.mode === 'localized_bank'
        ? Math.round(((telemetry.zones.length - (intr.affectedZoneIds || []).length) / telemetry.zones.length) * 100)
        : 0,
    startedAtSimTs: intr.startedAtSimTs ?? null,
    restoredAtSimTs: intr.restoredAtSimTs ?? null,
    recoveryPhase,
  };

  const staleSet = new Set(store.staleSimulatedRackIds);
  const zones = telemetry.zones.map((z) => {
    const zoneInterrupted = interruptionState.active && interruptionState.affectedZoneIds.includes(z.id);
    return buildZoneSnapshot(
      z,
      store.setpoints[z.id] ?? z.baseSetpointC,
      telemetry.racks,
      latestByRack,
      historyByRack,
      nowSimTs,
      store.config,
      staleSet,
      zoneInterrupted,
      recoveryPhase,
      damagedSet,
      degradingSet
    );
  });

  const allRacks = zones.flatMap((z) => z.racks);
  const watchList = [...allRacks].sort((a, b) => {
    if (a.isStale && !b.isStale) return 1;
    if (!a.isStale && b.isStale) return -1;
    return a.headroomC - b.headroomC;
  });

  const triageMap = buildOperatorTriageMap(zones, interruptionState);
  const telemetryDetections = collectTelemetryDetections(zones, interruptionState, nowSimTs);
  const effectiveHvacKw = interruptionState.active
    ? Math.round(currentFrame.hvacPowerKw * (interruptionState.capacityRemainingPct / 100) * 10) / 10
    : recoveryPhase === 'recovering_saturated'
      ? Math.max(currentFrame.hvacPowerKw, 62.5)
      : currentFrame.hvacPowerKw;
  const recovery = buildHallRecoverySummary(
    zones,
    interruptionState,
    effectiveHvacKw,
    intr.peakTempDuringOutageC ?? null
  );

  const accepted = store.auditLog.filter((e) => e.action === 'accept');
  const rejected = store.auditLog.filter((e) => e.action === 'reject');
  const adjusted = store.auditLog.filter((e) => e.action === 'adjust');
  const estimatedSavedKwhPerDay = Math.round(
    store.auditLog
      .filter((e) => e.action === 'accept' || e.action === 'adjust')
      .reduce((acc, e) => acc + (e.estimatedSavingKwhPerDay || 0), 0) * 10
  ) / 10;

  const allDamagedIds = allRacks.filter((r) => r.fanHealth.status === 'damaged').map((r) => r.rack.id);
  const allDegradingIds = allRacks.filter((r) => r.fanHealth.status === 'degrading').map((r) => r.rack.id);
  const allBoostedIds = allRacks.filter((r) => r.fanHealth.status === 'boosted').map((r) => r.rack.id);
  const fanControl = {
    degradingRackIds: allDegradingIds,
    damagedRackIds: allDamagedIds,
    boostedRackIds: allBoostedIds,
    repairedCount: store.repairedFansCount || 0,
    activeSummary: allDamagedIds.length
      ? `Damaged fan detected on ${allDamagedIds.join(', ')} — nearby fans (${allBoostedIds.join(', ') || 'none'}) automatically boosted to 100% until repaired.`
      : allDegradingIds.length
        ? `Fan pre-warning on ${allDegradingIds.join(', ')} — monitor health and service before failure.`
        : 'All hall fans operating at nominal health.',
  };

  return {
    hallId: telemetry.hallId,
    hallName: telemetry.hallName,
    tick: tickIndex,
    totalTicks: telemetry.timeline.length,
    simTimestamp: nowSimTs,
    outdoorTempC: currentFrame.outdoorTempC,
    hvacPowerKw: effectiveHvacKw,
    config: store.config,
    staleSimulatedRackIds: store.staleSimulatedRackIds,
    fanControl,
    interruption: interruptionState,
    recovery,
    triageMap,
    telemetryDetections,
    zones,
    watchList,
    auditLog: [...store.auditLog].reverse().slice(0, 50),
    summary: {
      totalRacks: allRacks.length,
      headroomCount: allRacks.filter((r) => r.status === 'headroom').length,
      watchCount: allRacks.filter((r) => r.status === 'watch').length,
      warningCount: allRacks.filter((r) => r.status === 'warning').length,
      criticalCount: allRacks.filter((r) => r.status === 'critical').length,
      staleCount: allRacks.filter((r) => r.status === 'stale').length,
      acceptedCount: accepted.length,
      rejectedCount: rejected.length,
      adjustedCount: adjusted.length,
      estimatedSavedKwhPerDay,
      totalItPowerKw: Math.round(allRacks.reduce((a, r) => a + r.reading.itPowerKw, 0) * 10) / 10,
    },
    datasetManifest: manifest,
  };
}

function sendJson(res, status, data) {
  res.writeHead(status, {
    'Content-Type': 'application/json; charset=utf-8',
    'Access-Control-Allow-Origin': '*',
    'Access-Control-Allow-Methods': 'GET,POST,PATCH,OPTIONS',
    'Access-Control-Allow-Headers': 'Content-Type',
  });
  res.end(JSON.stringify(data));
}

function readBody(req) {
  return new Promise((resolve, reject) => {
    let raw = '';
    req.on('data', (chunk) => {
      raw += chunk;
      if (raw.length > 5_000_000) reject(new Error('Payload too large'));
    });
    req.on('end', () => {
      if (!raw) return resolve({});
      try {
        resolve(JSON.parse(raw));
      } catch {
        reject(new Error('Invalid JSON body'));
      }
    });
    req.on('error', reject);
  });
}

function csvCell(v) {
  const s = String(v ?? '');
  return /[",\n]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s;
}

const server = http.createServer(async (req, res) => {
  if (req.method === 'OPTIONS') {
    res.writeHead(204, {
      'Access-Control-Allow-Origin': '*',
      'Access-Control-Allow-Methods': 'GET,POST,PATCH,OPTIONS',
      'Access-Control-Allow-Headers': 'Content-Type',
    });
    return res.end();
  }

  const url = new URL(req.url || '/', `http://localhost:${PORT}`);
  const pathname = url.pathname;

  try {
    if (req.method === 'GET' && (pathname === '/' || pathname === '/landing.html')) {
      const landingPath = path.join(ROOT, 'apps', 'web', 'landing.html');
      const html = fs.readFileSync(landingPath, 'utf-8');
      res.writeHead(200, { 'Content-Type': 'text/html; charset=utf-8', 'Cache-Control': 'no-store' });
      return res.end(html);
    }

    if (req.method === 'GET' && (pathname === '/simulator' || pathname === '/index.html')) {
      const htmlPath = path.join(ROOT, 'apps', 'web', 'index.html');
      const html = fs.readFileSync(htmlPath, 'utf-8');
      res.writeHead(200, { 'Content-Type': 'text/html; charset=utf-8', 'Cache-Control': 'no-store' });
      return res.end(html);
    }

    if (req.method === 'GET' && pathname.startsWith('/assets/')) {
      const safeName = path.basename(pathname);
      const assetPath = path.join(ROOT, 'apps', 'web', 'assets', safeName);
      if (fs.existsSync(assetPath)) {
        const ext = path.extname(assetPath).toLowerCase();
        const mime = ext === '.png' ? 'image/png' : ext === '.jpg' || ext === '.jpeg' ? 'image/jpeg' : ext === '.svg' ? 'image/svg+xml' : ext === '.webp' ? 'image/webp' : 'application/octet-stream';
        res.writeHead(200, { 'Content-Type': mime, 'Cache-Control': 'public, max-age=3600' });
        return fs.createReadStream(assetPath).pipe(res);
      }
    }

    if (req.method === 'GET' && pathname === '/api/health') {
      return sendJson(res, 200, {
        ok: true,
        service: 'coolsight-backend',
        version: '1.0.0',
        datasetSources: manifest.sources.map((s) => s.id),
      });
    }

    if (req.method === 'GET' && pathname === '/api/state') {
      return sendJson(res, 200, getCurrentHallState());
    }

    if (req.method === 'GET' && pathname === '/api/telemetry/history') {
      const rackId = url.searchParams.get('rackId');
      const limit = Math.min(60, Math.max(5, Number(url.searchParams.get('limit') || 24)));
      const endTick = Math.max(0, Math.min(telemetry.timeline.length - 1, store.tick));
      const startTick = Math.max(0, endTick - limit + 1);
      const points = [];
      for (let i = startTick; i <= endTick; i++) {
        const frame = telemetry.timeline[i];
        const reading = rackId
          ? frame.readings.find((r) => r.rackId === rackId)
          : null;
        points.push({
          tick: i,
          timestamp: frame.timestamp,
          outdoorTempC: frame.outdoorTempC,
          hvacPowerKw: frame.hvacPowerKw,
          ...(reading || {}),
        });
      }
      return sendJson(res, 200, { rackId, points });
    }

    if (req.method === 'GET' && pathname === '/api/audit') {
      return sendJson(res, 200, { entries: [...store.auditLog].reverse() });
    }

    if (req.method === 'GET' && pathname === '/api/audit/export.csv') {
      const headers = [
        'id',
        'timestamp',
        'zoneId',
        'coolingUnitId',
        'operator',
        'action',
        'previousSetpointC',
        'suggestedSetpointC',
        'appliedSetpointC',
        'estimatedSavingKwhPerDay',
        'rulesPassed',
        'rulesTotal',
        'note',
      ];
      const rows = store.auditLog.map((e) =>
        headers.map((h) => csvCell(h === 'timestamp' ? new Date(e[h]).toISOString() : e[h])).join(',')
      );
      const csv = [headers.join(','), ...rows].join('\n');
      res.writeHead(200, {
        'Content-Type': 'text/csv; charset=utf-8',
        'Content-Disposition': 'attachment; filename="coolsight-audit-log.csv"',
        'Access-Control-Allow-Origin': '*',
      });
      return res.end(csv);
    }

    const decisionMatch = pathname.match(/^\/api\/recommendations\/([^/]+)\/decision$/);
    if (req.method === 'POST' && decisionMatch) {
      const zoneId = decodeURIComponent(decisionMatch[1]);
      const body = await readBody(req);
      const action = body.action;
      if (!['accept', 'reject', 'adjust'].includes(action)) {
        return sendJson(res, 400, { error: 'Invalid action. Use accept, reject, or adjust.' });
      }
      const state = getCurrentHallState();
      const zoneSnap = state.zones.find((z) => z.zone.id === zoneId);
      if (!zoneSnap) return sendJson(res, 404, { error: 'Zone not found' });

      const rec = zoneSnap.recommendation;
      const previousSetpointC = zoneSnap.currentSetpointC;
      let appliedSetpointC = previousSetpointC;
      if (action === 'accept') {
        if (rec.direction === 'warm' && !rec.canIncreaseSetpoint) {
          return sendJson(res, 409, {
            error: rec.blockedReason || 'Built-in safety rules blocked setpoint increase.',
            blocked: true,
            rules: rec.rules,
            state,
          });
        }
        appliedSetpointC = rec.suggestedSetpointC;
      } else if (action === 'adjust') {
        const requested = Number(body.adjustedSetpointC);
        if (!Number.isFinite(requested) || requested < 16 || requested > 28) {
          return sendJson(res, 400, { error: 'adjustedSetpointC must be between 16 and 28°C' });
        }
        appliedSetpointC = Math.round(requested * 2) / 2;
        // Built-in safety rules automatically block any setpoint increases
        if (appliedSetpointC > previousSetpointC && !rec.canIncreaseSetpoint) {
          return sendJson(res, 409, {
            error:
              rec.blockedReason ||
              `Built-in safety rules automatically blocked raising ${zoneSnap.zone.coolingUnitId} setpoint above ${previousSetpointC.toFixed(1)}°C.`,
            blocked: true,
            rules: rec.rules,
            state,
          });
        }
      }

      if (action === 'accept' || action === 'adjust') {
        store.setpoints[zoneId] = appliedSetpointC;
      }

      const appliedDelta = Math.round((appliedSetpointC - previousSetpointC) * 10) / 10;
      const estimatedSavingKwhPerDay =
        appliedDelta === 0
          ? 0
          : Math.round(appliedDelta * store.config.savingsKwPerC * 24 * 10) / 10;

      const entry = {
        id: `AUD-${Date.now()}-${Math.floor(Math.random() * 1000)}`,
        timestamp: Date.now(),
        zoneId,
        zoneName: zoneSnap.zone.name,
        coolingUnitId: zoneSnap.zone.coolingUnitId,
        operator: String(body.operator || 'On-Shift Operator'),
        action,
        previousSetpointC,
        suggestedSetpointC: rec.suggestedSetpointC,
        appliedSetpointC,
        note: String(body.note || rec.reason).slice(0, 400),
        estimatedSavingKwhPerDay,
        rulesPassed: rec.rules.filter((r) => r.passed).length,
        rulesTotal: rec.rules.length,
      };
      store.auditLog.push(entry);
      saveStore();
      return sendJson(res, 200, { entry, state: getCurrentHallState() });
    }

    if (req.method === 'PATCH' && pathname === '/api/config') {
      const body = await readBody(req);
      const next = { ...store.config };
      if (Number.isFinite(Number(body.warningTempC))) next.warningTempC = Math.max(20, Math.min(35, Number(body.warningTempC)));
      if (Number.isFinite(Number(body.criticalTempC))) next.criticalTempC = Math.max(next.warningTempC + 1, Math.min(40, Number(body.criticalTempC)));
      if (Number.isFinite(Number(body.headroomMarginC))) next.headroomMarginC = Math.max(1, Math.min(8, Number(body.headroomMarginC)));
      if (Number.isFinite(Number(body.maxStepC))) next.maxStepC = Math.max(0.5, Math.min(2.0, Number(body.maxStepC)));
      if (Number.isFinite(Number(body.freshnessWindowMs))) next.freshnessWindowMs = Math.max(30_000, Math.min(900_000, Number(body.freshnessWindowMs)));
      store.config = next;
      saveStore();
      return sendJson(res, 200, getCurrentHallState());
    }

    if (req.method === 'POST' && pathname === '/api/replay/step') {
      const body = await readBody(req);
      if (typeof body.tick === 'number' && Number.isFinite(body.tick)) {
        store.tick = Math.max(0, Math.min(telemetry.timeline.length - 1, Math.round(body.tick)));
      } else {
        const delta = Number(body.delta ?? 1);
        store.tick = (store.tick + delta + telemetry.timeline.length) % telemetry.timeline.length;
      }
      if (store.interruption && !store.interruption.active && store.interruption.restoredAtTick !== null) {
        store.interruption.recoveryStepsElapsed = (store.interruption.recoveryStepsElapsed || 0) + 1;
      }
      saveStore();
      return sendJson(res, 200, getCurrentHallState());
    }

    if (req.method === 'POST' && pathname === '/api/cooling/distribution') {
      const body = await readBody(req);
      const dist = body.coolingDistribution === 'localized' ? 'localized' : 'uniform';
      store.interruption = {
        ...DEFAULT_PERSISTED.interruption,
        ...(store.interruption || {}),
        coolingDistribution: dist,
      };
      saveStore();
      return sendJson(res, 200, getCurrentHallState());
    }

    if (req.method === 'POST' && (pathname === '/api/cooling/interrupt' || pathname === '/api/replay/toggle-interruption')) {
      const body = await readBody(req);
      const current = store.interruption || structuredClone(DEFAULT_PERSISTED.interruption);
      const shouldActivate =
        pathname === '/api/cooling/interrupt' ? true : !current.active;
      const currentTs = telemetry.timeline[store.tick].timestamp;
      const dist =
        body.coolingDistribution === 'localized' || body.coolingDistribution === 'uniform'
          ? body.coolingDistribution
          : current.coolingDistribution || 'uniform';

      if (shouldActivate) {
        const mode =
          body.mode === 'localized_bank' || (dist === 'localized' && body.mode !== 'uniform_outage')
            ? 'localized_bank'
            : 'uniform_outage';
        const affectedZoneIds = Array.isArray(body.affectedZoneIds) && body.affectedZoneIds.length
          ? body.affectedZoneIds
          : mode === 'localized_bank'
            ? ['zone-c', 'zone-b']
            : telemetry.zones.map((z) => z.id);
        store.interruption = {
          active: true,
          mode,
          coolingDistribution: dist,
          affectedZoneIds,
          startedAtTick: store.tick,
          restoredAtTick: null,
          startedAtSimTs: currentTs,
          restoredAtSimTs: null,
          peakTempDuringOutageC: null,
          recoveryStepsElapsed: 0,
        };
      } else {
        store.interruption = {
          ...current,
          active: false,
          coolingDistribution: dist,
          restoredAtTick: store.tick,
          restoredAtSimTs: currentTs,
          recoveryStepsElapsed: 1,
        };
      }
      saveStore();
      return sendJson(res, 200, getCurrentHallState());
    }

    if (req.method === 'POST' && pathname === '/api/cooling/restore') {
      const current = store.interruption || structuredClone(DEFAULT_PERSISTED.interruption);
      const currentTs = telemetry.timeline[store.tick].timestamp;
      store.interruption = {
        ...current,
        active: false,
        restoredAtTick: store.tick,
        restoredAtSimTs: currentTs,
        recoveryStepsElapsed: 1,
      };
      saveStore();
      return sendJson(res, 200, getCurrentHallState());
    }

    if (req.method === 'POST' && pathname === '/api/fans/toggle-prewarning') {
      const body = await readBody(req);
      const rackId = String(body.rackId || 'A2');
      store.degradingFanRackIds = store.degradingFanRackIds || [];
      const idx = store.degradingFanRackIds.indexOf(rackId);
      if (idx >= 0) {
        store.degradingFanRackIds.splice(idx, 1);
      } else {
        store.degradingFanRackIds.push(rackId);
      }
      saveStore();
      return sendJson(res, 200, getCurrentHallState());
    }

    if (req.method === 'POST' && pathname === '/api/fans/toggle-damage') {
      const body = await readBody(req);
      const rackId = String(body.rackId || 'B3');
      store.damagedFanRackIds = store.damagedFanRackIds || [];
      store.degradingFanRackIds = store.degradingFanRackIds || [];
      const idx = store.damagedFanRackIds.indexOf(rackId);
      if (idx >= 0) {
        store.damagedFanRackIds.splice(idx, 1);
        store.repairedFansCount = (store.repairedFansCount || 0) + 1;
      } else {
        store.damagedFanRackIds.push(rackId);
        // Promote from pre-warning to damaged if present
        const dIdx = store.degradingFanRackIds.indexOf(rackId);
        if (dIdx >= 0) store.degradingFanRackIds.splice(dIdx, 1);
      }
      saveStore();
      return sendJson(res, 200, getCurrentHallState());
    }

    if (req.method === 'POST' && pathname === '/api/fans/repair') {
      const body = await readBody(req);
      const rackId = body.rackId ? String(body.rackId) : null;
      if (rackId) {
        const hadDmg = (store.damagedFanRackIds || []).includes(rackId);
        store.damagedFanRackIds = (store.damagedFanRackIds || []).filter((id) => id !== rackId);
        store.degradingFanRackIds = (store.degradingFanRackIds || []).filter((id) => id !== rackId);
        if (hadDmg) store.repairedFansCount = (store.repairedFansCount || 0) + 1;
      } else {
        const repairedNow = (store.damagedFanRackIds || []).length;
        store.damagedFanRackIds = [];
        store.degradingFanRackIds = [];
        store.repairedFansCount = (store.repairedFansCount || 0) + repairedNow;
      }
      saveStore();
      return sendJson(res, 200, getCurrentHallState());
    }

    if (req.method === 'POST' && pathname === '/api/replay/toggle-stale') {
      const body = await readBody(req);
      const rackId = String(body.rackId || 'A2');
      const idx = store.staleSimulatedRackIds.indexOf(rackId);
      if (idx >= 0) {
        store.staleSimulatedRackIds.splice(idx, 1);
      } else {
        store.staleSimulatedRackIds.push(rackId);
      }
      saveStore();
      return sendJson(res, 200, getCurrentHallState());
    }

    if (req.method === 'POST' && pathname === '/api/replay/reset') {
      store = structuredClone(DEFAULT_PERSISTED);
      saveStore();
      return sendJson(res, 200, getCurrentHallState());
    }

    if (req.method === 'POST' && pathname === '/api/ingest') {
      const body = await readBody(req);
      const readings = Array.isArray(body.readings) ? body.readings : [];
      if (!readings.length) {
        return sendJson(res, 400, { error: 'Provide { readings: [...] }' });
      }
      const currentTs = telemetry.timeline[store.tick].timestamp;
      let accepted = 0;
      for (const r of readings) {
        if (!r.rackId || !Number.isFinite(Number(r.inletTempC))) continue;
        const rack = telemetry.racks.find((x) => x.id === r.rackId);
        if (!rack) continue;
        const normalized = {
          rackId: rack.id,
          zoneId: rack.zoneId,
          timestamp: Number(r.timestamp) || currentTs,
          inletTempC: Number(r.inletTempC),
          outletTempC: r.outletTempC !== undefined && r.outletTempC !== '' ? Number(r.outletTempC) : null,
          itPowerKw: Number(r.itPowerKw || 8.0),
          airflowCfm: r.airflowCfm !== undefined && r.airflowCfm !== '' ? Number(r.airflowCfm) : null,
          airflowPct: r.airflowPct !== undefined && r.airflowPct !== '' ? Number(r.airflowPct) : null,
          sourceEquipId: 'UPLOADED_CSV',
        };
        if (!store.ingestedOverrides[rack.id]) store.ingestedOverrides[rack.id] = [];
        store.ingestedOverrides[rack.id].push(normalized);
        accepted++;
      }
      saveStore();
      return sendJson(res, 200, { accepted, state: getCurrentHallState() });
    }

    return sendJson(res, 404, { error: `Unknown endpoint: ${req.method} ${pathname}` });
  } catch (err) {
    console.error(err);
    return sendJson(res, 500, { error: err.message || 'Internal server error' });
  }
});

server.listen(PORT, '0.0.0.0', () => {
  console.log(`CoolSight API listening on http://localhost:${PORT}`);
  console.log(`  Dataset: ${manifest.totalReadings} readings across ${manifest.ticks} ticks from ${manifest.sources.map((s) => s.id).join(' + ')}`);
});
