import http from 'node:http';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { DEFAULT_SITE_CONFIG, buildZoneSnapshot } from '../../packages/core/engine.ts';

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
  stoppedFanZoneIds: [],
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

function getCurrentHallState() {
  const tickIndex = Math.max(0, Math.min(telemetry.timeline.length - 1, store.tick));
  const currentFrame = telemetry.timeline[tickIndex];
  const nowSimTs = currentFrame.timestamp;

  const historyByRack = new Map();
  const latestByRack = new Map();

  for (const rack of telemetry.racks) {
    const rackHist = [];
    for (let i = Math.max(0, tickIndex - 11); i <= tickIndex; i++) {
      const r = telemetry.timeline[i].readings.find((x) => x.rackId === rack.id);
      if (r) rackHist.push(r);
    }
    const extra = store.ingestedOverrides[rack.id] || [];
    const combined = [...rackHist, ...extra];
    historyByRack.set(rack.id, combined);
    latestByRack.set(rack.id, combined[combined.length - 1]);
  }

  const staleSet = new Set(store.staleSimulatedRackIds);
  const stoppedFanSet = new Set(store.stoppedFanZoneIds || []);
  for (const rack of telemetry.racks) {
    if (stoppedFanSet.has(rack.zoneId)) {
      const latest = latestByRack.get(rack.id);
      if (latest) {
        const degraded = {
          ...latest,
          fanSpeedPct: 0,
          airflowPct: latest.airflowPct !== null ? Math.round(latest.airflowPct * 0.7 * 10) / 10 : null,
        };
        latestByRack.set(rack.id, degraded);
        const hist = historyByRack.get(rack.id) || [];
        if (hist.length > 0) {
          historyByRack.set(rack.id, [...hist.slice(0, -1), degraded]);
        }
      }
    }
  }

  const zones = telemetry.zones.map((z) =>
    buildZoneSnapshot(
      z,
      store.setpoints[z.id] ?? z.baseSetpointC,
      telemetry.racks,
      latestByRack,
      historyByRack,
      nowSimTs,
      store.config,
      staleSet,
      stoppedFanSet
    )
  );

  const allRacks = zones.flatMap((z) => z.racks);
  const watchList = [...allRacks].sort((a, b) => {
    if (a.isStale && !b.isStale) return 1;
    if (!a.isStale && b.isStale) return -1;
    return a.headroomC - b.headroomC;
  });

  const accepted = store.auditLog.filter((e) => e.action === 'accept');
  const rejected = store.auditLog.filter((e) => e.action === 'reject');
  const adjusted = store.auditLog.filter((e) => e.action === 'adjust');
  const estimatedSavedKwhPerDay = Math.round(
    store.auditLog
      .filter((e) => e.action === 'accept' || e.action === 'adjust')
      .reduce((acc, e) => acc + (e.estimatedSavingKwhPerDay || 0), 0) * 10
  ) / 10;

  return {
    hallId: telemetry.hallId,
    hallName: telemetry.hallName,
    tick: tickIndex,
    totalTicks: telemetry.timeline.length,
    simTimestamp: nowSimTs,
    outdoorTempC: currentFrame.outdoorTempC,
    hvacPowerKw: currentFrame.hvacPowerKw,
    config: store.config,
    staleSimulatedRackIds: store.staleSimulatedRackIds,
    stoppedFanZoneIds: store.stoppedFanZoneIds || [],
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
      stoppedFanCount: zones.filter((z) => z.fanStopped).length,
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
        appliedSetpointC = rec.suggestedSetpointC;
      } else if (action === 'adjust') {
        const requested = Number(body.adjustedSetpointC);
        if (!Number.isFinite(requested) || requested < 16 || requested > 28) {
          return sendJson(res, 400, { error: 'adjustedSetpointC must be between 16 and 28°C' });
        }
        appliedSetpointC = Math.round(requested * 2) / 2;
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

    if (req.method === 'POST' && pathname === '/api/replay/toggle-fan-stop') {
      const body = await readBody(req);
      const zoneId = String(body.zoneId || 'zone-b');
      if (!telemetry.zones.some((z) => z.id === zoneId)) {
        return sendJson(res, 404, { error: `Unknown zoneId: ${zoneId}` });
      }
      if (!Array.isArray(store.stoppedFanZoneIds)) store.stoppedFanZoneIds = [];
      const idx = store.stoppedFanZoneIds.indexOf(zoneId);
      if (idx >= 0) {
        store.stoppedFanZoneIds.splice(idx, 1);
      } else {
        store.stoppedFanZoneIds.push(zoneId);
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
