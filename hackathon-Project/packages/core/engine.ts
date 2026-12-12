import type {
  CoolingInterruptionState,
  FanHealthInfo,
  FanHealthStatus,
  HallRecoverySummary,
  OperatorTriageEntry,
  RackAssessment,
  RackForecast,
  RackMeta,
  RackStatus,
  SafetyRuleCheck,
  SiteConfig,
  TelemetryAlertCode,
  TelemetryDetectionEvent,
  TelemetryReading,
  TriagePriority,
  ZoneFanHealthSummary,
  ZoneMeta,
  ZoneRecommendation,
  ZoneSnapshot,
} from './types.ts';

export const DEFAULT_SITE_CONFIG: SiteConfig = {
  warningTempC: 27.0,
  criticalTempC: 32.0,
  headroomMarginC: 3.0,
  freshnessWindowMs: 2 * 60 * 1000, // 2 minutes (PRD §6.4)
  maxStepC: 1.0,                    // 1°C max step per suggestion
  coolingPenaltyPerC: 0.85,
  savingsKwPerC: 2.1,               // directional estimate per zone per +1°C
};

function round1(v: number): number {
  return Math.round(v * 10) / 10;
}

function round2(v: number): number {
  return Math.round(v * 100) / 100;
}

/**
 * Simple, explainable per-rack trend model (PRD §6.2).
 * Forecasts inlet temperature 15 and 30 minutes ahead using recent temperature trend,
 * IT power delta, and airflow delta (when airflow sensors are available).
 */
export function forecastRack(history: TelemetryReading[], latest: TelemetryReading): RackForecast {
  const window = history.slice(-6);
  const first = window.length >= 2 ? window[0] : latest;
  const elapsedMin = Math.max(5, (latest.timestamp - first.timestamp) / 60000);

  const tempSlopePerMin = window.length >= 2 ? (latest.inletTempC - first.inletTempC) / elapsedMin : 0;
  const dTPerMin = round2(tempSlopePerMin);
  const powerDeltaKw = round2(latest.itPowerKw - first.itPowerKw);
  const hasAirflow = latest.airflowPct !== null && first.airflowPct !== null;
  const airflowDeltaPct = hasAirflow ? round1((latest.airflowPct as number) - (first.airflowPct as number)) : null;

  // Explainable adjustments: higher power adds heat, dropping airflow slows heat removal
  const powerAdj30m = Math.max(-0.4, Math.min(1.6, powerDeltaKw * 0.22));
  const airflowAdj30m =
    airflowDeltaPct !== null ? Math.max(-0.3, Math.min(1.8, -airflowDeltaPct * 0.08)) : 0;

  const rawTrend30m = tempSlopePerMin * 30 * 0.65 + powerAdj30m + airflowAdj30m;
  const clampedTrend30m = Math.max(-2.5, Math.min(4.5, rawTrend30m));

  const temp15mC = round2(latest.inletTempC + clampedTrend30m * 0.55);
  const temp30mC = round2(latest.inletTempC + clampedTrend30m);

  let primaryDriver = 'Readings stable';
  if (airflowDeltaPct !== null && airflowDeltaPct <= -4) {
    primaryDriver = 'Airflow dropped';
  } else if (powerDeltaKw >= 0.8) {
    primaryDriver = 'Power increased';
  } else if (clampedTrend30m >= 0.5) {
    primaryDriver = 'Temperature is rising';
  } else if (clampedTrend30m <= -0.5) {
    primaryDriver = 'Temperature is cooling';
  }

  return {
    temp15mC,
    temp30mC,
    trendPer30mC: round2(clampedTrend30m),
    dTPerMin,
    powerDeltaKw,
    airflowDeltaPct,
    primaryDriver,
    uncertaintyNote: 'Trend estimate based on recent window; confirm before acting.',
  };
}

export function findNearbyHealthyRackIds(
  damagedRack: RackMeta,
  zoneRacks: RackMeta[],
  damagedRackIds: Set<string>,
  maxNeighbors = 2
): string[] {
  return zoneRacks
    .filter((r) => r.id !== damagedRack.id && !damagedRackIds.has(r.id))
    .sort((a, b) => {
      const da = Math.abs(a.row - damagedRack.row) + Math.abs(a.col - damagedRack.col);
      const db = Math.abs(b.row - damagedRack.row) + Math.abs(b.col - damagedRack.col);
      return da - db;
    })
    .slice(0, maxNeighbors)
    .map((r) => r.id);
}

export function evaluateRackFanHealth(
  rack: RackMeta,
  latest: TelemetryReading,
  isStale: boolean,
  isDamaged: boolean,
  isDegrading: boolean,
  boostedByDamageOf: string[],
  compensatedBy: string[]
): FanHealthInfo {
  const baseRpm =
    latest.fanSpeedPct !== null && latest.fanSpeedPct !== undefined
      ? latest.fanSpeedPct
      : latest.airflowPct !== null
        ? Math.min(95, Math.max(55, latest.airflowPct + 45))
        : 82;

  if (isDamaged || (!isStale && latest.fanSpeedPct !== null && latest.fanSpeedPct !== undefined && latest.fanSpeedPct < 25)) {
    const rpmPct = round1(Math.min(18, Math.max(0, latest.fanSpeedPct ?? 8)));
    return {
      healthPct: Math.max(5, Math.round(rpmPct * 1.2)),
      status: 'damaged',
      statusLabel: 'Damaged Fan',
      rpmPct,
      preWarningReason: compensatedBy.length
        ? `Fan failure detected (${rpmPct}% RPM) — nearby fans ${compensatedBy.join(', ')} boosted until repair.`
        : `Fan failure detected (${rpmPct}% RPM) — repair required.`,
      boostedByDamageOf: [],
      compensatedBy,
    };
  }

  if (boostedByDamageOf.length > 0) {
    const rpmPct = round1(Math.min(100, Math.max(96, baseRpm + 25)));
    return {
      healthPct: 98,
      status: 'boosted',
      statusLabel: 'Boosted (Compensating)',
      rpmPct,
      preWarningReason: `Boosted to ${rpmPct}% RPM to compensate for damaged fan on ${boostedByDamageOf.join(', ')} until repair.`,
      boostedByDamageOf,
      compensatedBy: [],
    };
  }

  const flowGap =
    latest.fanSpeedPct !== null &&
    latest.fanSpeedPct !== undefined &&
    latest.airflowPct !== null
      ? latest.fanSpeedPct - latest.airflowPct
      : 0;
  const naturalDegrading =
    !isStale &&
    ((latest.fanSpeedPct !== null && latest.fanSpeedPct !== undefined && latest.fanSpeedPct < 65) ||
      flowGap >= 22);

  if (isDegrading || naturalDegrading) {
    const rpmPct = round1(isDegrading ? Math.min(baseRpm, 62) : baseRpm);
    const healthPct = isDegrading ? 64 : Math.max(58, Math.min(76, Math.round(92 - flowGap * 0.7)));
    return {
      healthPct,
      status: 'degrading',
      statusLabel: 'Pre-Warning',
      rpmPct,
      preWarningReason:
        flowGap >= 22 && !isDegrading
          ? `Fan-to-airflow drift (${rpmPct}% RPM vs ${latest.airflowPct}% flow) — early bearing/filter wear pre-warning.`
          : `Fan health degraded to ${healthPct}% (${rpmPct}% RPM) — pre-warning before thermal spike.`,
      boostedByDamageOf: [],
      compensatedBy: [],
    };
  }

  const rpmPct = round1(baseRpm);
  const healthPct = isStale ? 50 : Math.min(99, Math.max(84, Math.round(80 + rpmPct * 0.2)));
  return {
    healthPct,
    status: 'healthy',
    statusLabel: 'Healthy',
    rpmPct,
    preWarningReason: null,
    boostedByDamageOf: [],
    compensatedBy: [],
  };
}

export function assessRack(
  rack: RackMeta,
  latest: TelemetryReading,
  history: TelemetryReading[],
  nowSimTimestamp: number,
  config: SiteConfig,
  forceStale = false,
  zoneCoolingInterrupted = false,
  recoveryPhase: CoolingInterruptionState['recoveryPhase'] = 'normal',
  fanCtx: {
    isDamaged?: boolean;
    isDegrading?: boolean;
    boostedByDamageOf?: string[];
    compensatedBy?: string[];
  } = {}
): RackAssessment {
  const ageMs = forceStale ? config.freshnessWindowMs + 180_000 : Math.max(0, nowSimTimestamp - latest.timestamp);
  const isStale = forceStale || ageMs > config.freshnessWindowMs;
  const forecast = forecastRack(history, latest);
  const headroomC = round2(config.warningTempC - latest.inletTempC);
  const flags: string[] = [];
  const telemetryAlerts: TelemetryAlertCode[] = [];

  const fanHealth = evaluateRackFanHealth(
    rack,
    latest,
    isStale,
    Boolean(fanCtx.isDamaged),
    Boolean(fanCtx.isDegrading),
    fanCtx.boostedByDamageOf || [],
    fanCtx.compensatedBy || []
  );

  const coolingLossDetected =
    !isStale &&
    (zoneCoolingInterrupted ||
      (latest.airflowPct !== null && latest.airflowPct < 25 && fanHealth.status !== 'damaged'));

  if (isStale) {
    flags.push('Sensor data is stale (> freshness window)');
    telemetryAlerts.push('STALE_TELEMETRY');
  }
  if (fanHealth.status === 'damaged') {
    flags.push(fanHealth.preWarningReason || 'Damaged fan detected by sensors');
    telemetryAlerts.push('FAN_DAMAGED');
  } else if (fanHealth.status === 'degrading') {
    flags.push(fanHealth.preWarningReason || 'Fan health pre-warning');
    telemetryAlerts.push('FAN_PRE_WARNING');
  } else if (fanHealth.status === 'boosted') {
    flags.push(fanHealth.preWarningReason || 'Fan boosted for nearby damaged unit');
    telemetryAlerts.push('FAN_BOOST_ACTIVE');
  }
  if (coolingLossDetected) {
    flags.push('Cooling interruption detected via airflow/supply telemetry drop');
    telemetryAlerts.push('COOLING_INTERRUPTED');
  }
  if (latest.airflowPct !== null && latest.airflowPct < 75 && latest.itPowerKw >= rack.ratedPowerKw * 0.75) {
    flags.push('Low airflow under high IT load');
    telemetryAlerts.push('LOW_AIRFLOW');
  }
  if (!isStale && forecast.dTPerMin >= 0.15) {
    flags.push(`Rapid temperature rise (+${forecast.dTPerMin.toFixed(2)} °C/min)`);
    telemetryAlerts.push('RAPID_TEMP_RISE');
  }
  if (forecast.temp30mC >= config.warningTempC && latest.inletTempC < config.warningTempC) {
    flags.push(`Forecast crosses ${config.warningTempC}°C within 30 min`);
  }
  if (latest.airflowPct === null) {
    flags.push('Airflow sensor unavailable');
  }

  let status: RackStatus = 'headroom';
  let statusLabel = 'Headroom';

  if (isStale) {
    status = 'stale';
    statusLabel = 'Stale sensor';
  } else if (latest.inletTempC >= config.criticalTempC) {
    status = 'critical';
    statusLabel = 'Critical';
    telemetryAlerts.push('CRITICAL_BREACH');
  } else if (latest.inletTempC >= config.warningTempC) {
    status = 'warning';
    statusLabel = 'Warning';
    telemetryAlerts.push('WARNING_BREACH');
  } else if (
    latest.inletTempC > config.warningTempC - config.headroomMarginC ||
    forecast.temp30mC >= config.warningTempC - 1.0 ||
    coolingLossDetected ||
    fanHealth.status === 'damaged' ||
    fanHealth.status === 'degrading'
  ) {
    status = 'watch';
    statusLabel = coolingLossDetected
      ? 'Cooling fault'
      : fanHealth.status === 'damaged'
        ? 'Fan damaged'
        : fanHealth.status === 'degrading'
          ? 'Fan pre-warning'
          : 'Watch';
  }

  if (
    !zoneCoolingInterrupted &&
    (recoveryPhase === 'recovering_saturated' || recoveryPhase === 'recovering_stabilizing')
  ) {
    telemetryAlerts.push('RECOVERY_ACTIVE');
  }

  const effectiveSlopePerMin = Math.max(forecast.dTPerMin, forecast.trendPer30mC / 30);
  const etaToWarningMin =
    latest.inletTempC >= config.warningTempC
      ? 0
      : effectiveSlopePerMin > 0.01
        ? round1((config.warningTempC - latest.inletTempC) / effectiveSlopePerMin)
        : null;
  const etaToCriticalMin =
    latest.inletTempC >= config.criticalTempC
      ? 0
      : effectiveSlopePerMin > 0.01
        ? round1((config.criticalTempC - latest.inletTempC) / effectiveSlopePerMin)
        : null;

  let triagePriority: TriagePriority = 'P4';
  if (status === 'critical' || (coolingLossDetected && latest.inletTempC >= config.warningTempC)) {
    triagePriority = 'P1';
  } else if (
    status === 'warning' ||
    coolingLossDetected ||
    fanHealth.status === 'damaged' ||
    (etaToWarningMin !== null && etaToWarningMin <= 20)
  ) {
    triagePriority = 'P2';
  } else if (status === 'watch' || isStale || fanHealth.status === 'degrading') {
    triagePriority = 'P3';
  }

  return {
    rack,
    reading: latest,
    status,
    statusLabel,
    isStale,
    ageSeconds: Math.round(ageMs / 1000),
    headroomC,
    forecast,
    flags,
    telemetryAlerts,
    coolingLossDetected,
    fanHealth,
    triagePriority,
    etaToWarningMin,
    etaToCriticalMin,
  };
}

/**
 * Evaluate all built-in safety rules (including cooling-interruption & recovery locks)
 * before offering any setpoint increase. Automatically blocks any setpoint increase
 * whenever cooling is interrupted, hall is recovering, any rack is hot/forecast-breaching,
 * or telemetry is stale.
 */
export function buildZoneRecommendation(
  zone: ZoneMeta,
  currentSetpointC: number,
  assessments: RackAssessment[],
  config: SiteConfig,
  zoneCoolingInterrupted = false,
  recoveryPhase: CoolingInterruptionState['recoveryPhase'] = 'normal'
): ZoneRecommendation {
  const stepC = Math.min(config.maxStepC, 1.0);
  const hotNow = assessments.filter((r) => r.status === 'warning' || r.status === 'critical');
  const criticalNow = assessments.filter((r) => r.status === 'critical');
  const staleRacks = assessments.filter((r) => r.isStale);
  const coolingFaultRacks = assessments.filter((r) => r.coolingLossDetected);
  const damagedFanRacks = assessments.filter((r) => r.fanHealth.status === 'damaged');

  const projectedAfterWarm = assessments.map((r) => ({
    id: r.rack.id,
    temp: round2(r.forecast.temp30mC + stepC * config.coolingPenaltyPerC),
  }));
  const maxProjectedAfterWarm = Math.max(...projectedAfterWarm.map((p) => p.temp));
  const forecastBreachers = projectedAfterWarm.filter((p) => p.temp >= config.warningTempC);

  const coolingActivePass =
    !zoneCoolingInterrupted && coolingFaultRacks.length === 0 && damagedFanRacks.length === 0;
  const recoveryStablePass =
    recoveryPhase !== 'recovering_saturated' && recoveryPhase !== 'recovering_stabilizing';
  const rule1Pass = hotNow.length === 0;
  const rule2Pass = forecastBreachers.length === 0;
  const rule3Pass = staleRacks.length === 0;
  const rule4Pass = stepC <= config.maxStepC;
  const rule5Triggered = criticalNow.length > 0;

  const canIncreaseSetpoint =
    coolingActivePass && recoveryStablePass && rule1Pass && rule2Pass && rule3Pass && rule4Pass && !rule5Triggered;

  const rules: SafetyRuleCheck[] = [
    {
      id: 1,
      label: 'No rack in warning or critical state',
      passed: rule1Pass,
      detail: rule1Pass
        ? `All ${assessments.length} racks below ${config.warningTempC}°C warning limit.`
        : `Blocked by ${hotNow.map((r) => `${r.rack.id} (${r.reading.inletTempC}°C)`).join(', ')}.`,
    },
    {
      id: 2,
      label: 'No rack forecast to reach warning in 30 min after change',
      passed: rule2Pass,
      detail: rule2Pass
        ? `Highest projected rack inlet: ${maxProjectedAfterWarm}°C (< ${config.warningTempC}°C).`
        : `Would push ${forecastBreachers.map((b) => `${b.id} (${b.temp}°C)`).join(', ')} to/above warning.`,
    },
    {
      id: 3,
      label: 'Sensor data is fresh',
      passed: rule3Pass,
      detail: rule3Pass
        ? `All sensors updated within ${Math.round(config.freshnessWindowMs / 1000)}s.`
        : `Stale sensor on ${staleRacks.map((r) => r.rack.id).join(', ')} — cannot assume safe.`,
    },
    {
      id: 4,
      label: 'Setpoint step within max step size',
      passed: rule4Pass,
      detail: `Proposed step ${stepC.toFixed(1)}°C ≤ limit ${config.maxStepC.toFixed(1)}°C.`,
    },
    {
      id: 5,
      label: 'Cooler setpoint recommended if any rack is critical',
      passed: !rule5Triggered,
      detail: rule5Triggered
        ? `Critical rack(s): ${criticalNow.map((r) => `${r.rack.id} (${r.reading.inletTempC}°C)`).join(', ')}. Lower setpoint instead.`
        : 'No critical racks present.',
    },
    {
      id: 6,
      label: 'Cooling system & fans healthy, hall thermally stabilized',
      passed: coolingActivePass && recoveryStablePass,
      detail: damagedFanRacks.length > 0
        ? `Damaged fan on ${damagedFanRacks.map((r) => r.rack.id).join(', ')} (nearby fans boosted) — setpoint increases blocked until repair.`
        : !coolingActivePass
          ? `Cooling interruption detected on ${zone.coolingUnitId} — all setpoint increases automatically blocked.`
          : !recoveryStablePass
            ? `Hall in post-outage recovery (${recoveryPhase.replace('_', ' ')}) — setpoint increases locked until stabilized.`
            : `${zone.coolingUnitId} cooling & fans healthy; hall stabilized.`,
    },
  ];

  // Case A: Critical rack -> recommend cooler setpoint (setpoint increases strictly blocked)
  if (rule5Triggered) {
    const suggested = round1(Math.max(16.0, currentSetpointC - stepC));
    const maxCurrent = Math.max(...assessments.map((r) => r.reading.inletTempC));
    return {
      zoneId: zone.id,
      zoneName: zone.name,
      coolingUnitId: zone.coolingUnitId,
      currentSetpointC: round1(currentSetpointC),
      suggestedSetpointC: suggested,
      stepC: -stepC,
      direction: 'cool',
      canProceed: true,
      canIncreaseSetpoint: false,
      coolingInterruptionActive: !coolingActivePass,
      blockedReason: `Critical rack(s) ${criticalNow.map((r) => r.rack.id).join(', ')} — setpoint increases blocked.`,
      headline: `Lower ${zone.coolingUnitId} setpoint to ${suggested.toFixed(1)}°C`,
      reason: `Critical thermal limit reached on ${criticalNow.map((r) => `${r.rack.id} (${r.reading.inletTempC}°C)`).join(', ')}. Immediate cooling margin recommended.`,
      safetyMarginC: round2(config.warningTempC - maxCurrent),
      projectedMaxTempC: round2(maxProjectedAfterWarm - 2 * stepC * config.coolingPenaltyPerC),
      protectedRackIds: criticalNow.map((r) => r.rack.id),
      blockingRackIds: criticalNow.map((r) => r.rack.id),
      estimatedSavingLabel: 'Extra cooling',
      estimatedSavingKwhPerDay: round1(-config.savingsKwPerC * stepC * 24),
      rules,
    };
  }

  // Case B: All safety rules pass -> safe to warm setpoint and save energy!
  if (canIncreaseSetpoint) {
    const suggested = round1(Math.min(26.0, currentSetpointC + stepC));
    const marginAfter = round2(config.warningTempC - maxProjectedAfterWarm);
    const savingKwhDay = round1(config.savingsKwPerC * stepC * 24);
    return {
      zoneId: zone.id,
      zoneName: zone.name,
      coolingUnitId: zone.coolingUnitId,
      currentSetpointC: round1(currentSetpointC),
      suggestedSetpointC: suggested,
      stepC,
      direction: 'warm',
      canProceed: true,
      canIncreaseSetpoint: true,
      coolingInterruptionActive: false,
      blockedReason: null,
      headline: `Raise ${zone.coolingUnitId} setpoint to ${suggested.toFixed(1)}°C`,
      reason: `All ${assessments.length} racks have comfortable headroom. Highest 30-min forecast after +${stepC.toFixed(1)}°C is ${maxProjectedAfterWarm}°C, leaving ${marginAfter.toFixed(1)}°C safety margin.`,
      safetyMarginC: marginAfter,
      projectedMaxTempC: maxProjectedAfterWarm,
      protectedRackIds: assessments.map((r) => r.rack.id),
      blockingRackIds: [],
      estimatedSavingLabel: savingKwhDay >= 40 ? 'Medium saving' : 'Small saving',
      estimatedSavingKwhPerDay: savingKwhDay,
      rules,
    };
  }

  // Case C: Hold — explicitly explain why CoolSight automatically blocks any setpoint increases
  const blocking = Array.from(new Set([
    ...hotNow.map((r) => r.rack.id),
    ...forecastBreachers.map((b) => b.id),
    ...staleRacks.map((r) => r.rack.id),
    ...coolingFaultRacks.map((r) => r.rack.id),
    ...damagedFanRacks.map((r) => r.rack.id),
  ]));
  const reasonParts: string[] = [];
  if (damagedFanRacks.length > 0) reasonParts.push(`damaged fan on ${damagedFanRacks.map((r) => r.rack.id).join(', ')} (nearby boost active)`);
  if (zoneCoolingInterrupted || coolingFaultRacks.length > 0) reasonParts.push(`cooling interruption on ${zone.coolingUnitId}`);
  if (!recoveryStablePass) reasonParts.push('ongoing post-outage thermal recovery');
  if (!rule3Pass) reasonParts.push(`stale sensor on ${staleRacks.map((r) => r.rack.id).join(', ')}`);
  if (!rule1Pass) reasonParts.push(`${hotNow.map((r) => `${r.rack.id} is at ${r.reading.inletTempC}°C`).join(', ')}`);
  if (rule1Pass && !rule2Pass) reasonParts.push(`forecast reaches warning on ${forecastBreachers.map((b) => `${b.id} (${b.temp}°C)`).join(', ')}`);

  const blockedReason = `Built-in safety rules blocked setpoint increase due to ${reasonParts.join(' and ')}.`;

  return {
    zoneId: zone.id,
    zoneName: zone.name,
    coolingUnitId: zone.coolingUnitId,
    currentSetpointC: round1(currentSetpointC),
    suggestedSetpointC: round1(currentSetpointC),
    stepC: 0,
    direction: 'hold',
    canProceed: false,
    canIncreaseSetpoint: false,
    coolingInterruptionActive: !coolingActivePass,
    blockedReason,
    headline: !coolingActivePass
      ? `LOCKED ${zone.coolingUnitId} at ${currentSetpointC.toFixed(1)}°C — cooling interrupted`
      : `Hold ${zone.coolingUnitId} at ${currentSetpointC.toFixed(1)}°C — warming blocked`,
    reason: blockedReason,
    safetyMarginC: round2(config.warningTempC - Math.max(...assessments.map((r) => r.reading.inletTempC))),
    projectedMaxTempC: maxProjectedAfterWarm,
    protectedRackIds: assessments.map((r) => r.rack.id),
    blockingRackIds: blocking,
    estimatedSavingLabel: 'None',
    estimatedSavingKwhPerDay: 0,
    rules,
  };
}

export function buildZoneSnapshot(
  zone: ZoneMeta,
  currentSetpointC: number,
  rackMetas: RackMeta[],
  latestByRack: Map<string, TelemetryReading>,
  historyByRack: Map<string, TelemetryReading[]>,
  nowSimTimestamp: number,
  config: SiteConfig,
  staleSimulatedRackIds: Set<string>,
  zoneCoolingInterrupted = false,
  recoveryPhase: CoolingInterruptionState['recoveryPhase'] = 'normal',
  damagedFanRackIds: Set<string> = new Set(),
  degradingFanRackIds: Set<string> = new Set()
): ZoneSnapshot {
  const zoneRacks = rackMetas.filter((r) => r.zoneId === zone.id);
  const effectiveDamaged = new Set(
    zoneRacks
      .filter((r) => {
        const latest = latestByRack.get(r.id);
        return (
          damagedFanRackIds.has(r.id) ||
          (latest?.fanSpeedPct !== null && latest?.fanSpeedPct !== undefined && latest.fanSpeedPct < 25)
        );
      })
      .map((r) => r.id)
  );

  const compensatedByMap = new Map<string, string[]>();
  const boostedByMap = new Map<string, string[]>();
  for (const dmgId of effectiveDamaged) {
    const dmgRack = zoneRacks.find((r) => r.id === dmgId);
    if (!dmgRack) continue;
    const neighbors = findNearbyHealthyRackIds(dmgRack, zoneRacks, effectiveDamaged, 2);
    compensatedByMap.set(dmgId, neighbors);
    for (const nId of neighbors) {
      const list = boostedByMap.get(nId) || [];
      list.push(dmgId);
      boostedByMap.set(nId, list);
    }
  }

  const assessments = zoneRacks.map((r) =>
    assessRack(
      r,
      latestByRack.get(r.id)!,
      historyByRack.get(r.id) || [],
      nowSimTimestamp,
      config,
      staleSimulatedRackIds.has(r.id),
      zoneCoolingInterrupted,
      recoveryPhase,
      {
        isDamaged: effectiveDamaged.has(r.id),
        isDegrading: degradingFanRackIds.has(r.id),
        boostedByDamageOf: boostedByMap.get(r.id) || [],
        compensatedBy: compensatedByMap.get(r.id) || [],
      }
    )
  );

  const statusPriority: Record<RackStatus, number> = {
    critical: 4,
    warning: 3,
    stale: 2,
    watch: 1,
    headroom: 0,
  };
  const worst = assessments.reduce((acc, r) => (statusPriority[r.status] > statusPriority[acc.status] ? r : acc), assessments[0]);

  const airflowValues = assessments.map((r) => r.reading.airflowPct).filter((v): v is number => v !== null);
  const avgAirflowPct = airflowValues.length
    ? round1(airflowValues.reduce((a, b) => a + b, 0) / airflowValues.length)
    : null;

  const damagedList = assessments.filter((r) => r.fanHealth.status === 'damaged').map((r) => r.rack.id);
  const preWarnList = assessments.filter((r) => r.fanHealth.status === 'degrading').map((r) => r.rack.id);
  const boostedList = assessments.filter((r) => r.fanHealth.status === 'boosted').map((r) => r.rack.id);
  const avgFanHealth = Math.round(
    assessments.reduce((a, r) => a + r.fanHealth.healthPct, 0) / Math.max(1, assessments.length)
  );
  const fanStatus: ZoneFanHealthSummary['status'] = damagedList.length
    ? 'damaged_compensating'
    : preWarnList.length
      ? 'pre_warning'
      : 'healthy';
  const fanHealth: ZoneFanHealthSummary = {
    avgHealthPct: avgFanHealth,
    status: fanStatus,
    statusLabel:
      fanStatus === 'damaged_compensating'
        ? `Damaged (${damagedList.join(',')}) · Boosted`
        : fanStatus === 'pre_warning'
          ? `Pre-Warning (${preWarnList.join(',')})`
          : `Healthy (${avgFanHealth}%)`,
    damagedRackIds: damagedList,
    preWarningRackIds: preWarnList,
    boostedRackIds: boostedList,
    summaryText:
      fanStatus === 'damaged_compensating'
        ? `Damaged fan on ${damagedList.join(', ')} — nearby fans ${boostedList.join(', ') || 'none'} boosted until repair.`
        : fanStatus === 'pre_warning'
          ? `Pre-warning: ${preWarnList.join(', ')} fan health degrading (${avgFanHealth}% avg). Schedule service.`
          : `All ${assessments.length} rack fans healthy (${avgFanHealth}% avg).`,
  };

  return {
    zone,
    currentSetpointC: round1(currentSetpointC),
    status: worst.status,
    avgInletTempC: round2(assessments.reduce((a, r) => a + r.reading.inletTempC, 0) / assessments.length),
    maxInletTempC: Math.max(...assessments.map((r) => r.reading.inletTempC)),
    totalPowerKw: round2(assessments.reduce((a, r) => a + r.reading.itPowerKw, 0)),
    avgAirflowPct,
    staleCount: assessments.filter((r) => r.isStale).length,
    fanHealth,
    racks: assessments,
    recommendation: buildZoneRecommendation(
      zone,
      currentSetpointC,
      assessments,
      config,
      zoneCoolingInterrupted,
      recoveryPhase
    ),
  };
}

export function buildOperatorTriageMap(
  zones: ZoneSnapshot[],
  interruption: CoolingInterruptionState
): OperatorTriageEntry[] {
  const priorityOrder: Record<TriagePriority, number> = { P1: 0, P2: 1, P3: 2, P4: 3 };
  const priorityLabels: Record<TriagePriority, string> = {
    P1: 'P1 · Immediate Action',
    P2: 'P2 · Elevated Risk',
    P3: 'P3 · Watch / Sensor Check',
    P4: 'P4 · Stable Headroom',
  };

  const entries: OperatorTriageEntry[] = [];
  for (const z of zones) {
    const zoneInterrupted =
      interruption.active && interruption.affectedZoneIds.includes(z.zone.id);
    for (const r of z.racks) {
      let telemetryDetection = 'Nominal telemetry';
      if (r.isStale) {
        telemetryDetection = `Sensor stale (${r.ageSeconds}s old)`;
      } else if (r.fanHealth.status === 'damaged') {
        telemetryDetection = `Fan damaged (${r.fanHealth.rpmPct}% RPM) · Boosted: ${r.fanHealth.compensatedBy.join(', ') || 'none'}`;
      } else if (r.coolingLossDetected) {
        telemetryDetection = `Cooling loss · airflow ${r.reading.airflowPct ?? 0}% · +${Math.max(0, r.forecast.dTPerMin).toFixed(2)} °C/min`;
      } else if (r.fanHealth.status === 'degrading') {
        telemetryDetection = `Fan pre-warning (${r.fanHealth.healthPct}% health, ${r.fanHealth.rpmPct}% RPM)`;
      } else if (r.fanHealth.status === 'boosted') {
        telemetryDetection = `Fan boosted to ${r.fanHealth.rpmPct}% RPM (covering ${r.fanHealth.boostedByDamageOf.join(', ')})`;
      } else if (r.telemetryAlerts.includes('CRITICAL_BREACH')) {
        telemetryDetection = `Critical thermal breach (${r.reading.inletTempC.toFixed(1)} °C)`;
      } else if (r.telemetryAlerts.includes('WARNING_BREACH')) {
        telemetryDetection = `Warning threshold (${r.reading.inletTempC.toFixed(1)} °C)`;
      } else if (r.telemetryAlerts.includes('RAPID_TEMP_RISE')) {
        telemetryDetection = `Rapid rise (+${r.forecast.dTPerMin.toFixed(2)} °C/min)`;
      } else if (r.telemetryAlerts.includes('RECOVERY_ACTIVE')) {
        telemetryDetection = `Post-outage recovery (${r.forecast.dTPerMin.toFixed(2)} °C/min)`;
      }

      let recommendedAction = 'Maintain monitoring; headroom available.';
      if (r.triagePriority === 'P1') {
        recommendedAction = zoneInterrupted
          ? `Restore ${z.zone.coolingUnitId} immediately; shed/migrate IT load off ${r.rack.id}; setpoint rises locked.`
          : `Lower ${z.zone.coolingUnitId} setpoint; inspect ${r.rack.id} airflow & shift heavy compute.`;
      } else if (r.triagePriority === 'P2') {
        recommendedAction = r.fanHealth.status === 'damaged'
          ? `Repair damaged fan on ${r.rack.id}; nearby ${r.fanHealth.compensatedBy.join(', ') || 'zone'} fans boosted until repaired.`
          : zoneInterrupted
            ? `Verify ${z.zone.coolingUnitId} plant/CRAH restart; block setpoint rises; track ETA ${r.etaToCriticalMin ?? '—'}m.`
            : `Hold ${z.zone.coolingUnitId} setpoint; check ${r.rack.id} aisle airflow and workload.`;
      } else if (r.triagePriority === 'P3') {
        recommendedAction = r.isStale
          ? `Inspect ${r.rack.id} sensor link (stale telemetry locks warming).`
          : r.fanHealth.status === 'degrading'
            ? `Pre-warning: schedule fan service on ${r.rack.id} (${r.fanHealth.healthPct}% health) before failure.`
            : `Watch ${r.rack.id} approach margin (${r.headroomC.toFixed(1)} °C headroom).`;
      }

      entries.push({
        priority: r.triagePriority,
        priorityLabel: priorityLabels[r.triagePriority],
        rackId: r.rack.id,
        rackName: r.rack.name,
        zoneId: z.zone.id,
        zoneName: z.zone.name,
        coolingUnitId: z.zone.coolingUnitId,
        row: r.rack.row,
        col: r.rack.col,
        status: r.status,
        inletTempC: r.reading.inletTempC,
        dTPerMin: r.forecast.dTPerMin,
        airflowPct: r.reading.airflowPct,
        headroomC: r.headroomC,
        etaToWarningMin: r.etaToWarningMin,
        etaToCriticalMin: r.etaToCriticalMin,
        telemetryDetection,
        recommendedAction,
        setpointIncreaseBlocked: !z.recommendation.canIncreaseSetpoint,
      });
    }
  }

  return entries.sort((a, b) => {
    const pd = priorityOrder[a.priority] - priorityOrder[b.priority];
    if (pd !== 0) return pd;
    return a.headroomC - b.headroomC;
  });
}

export function buildHallRecoverySummary(
  zones: ZoneSnapshot[],
  interruption: CoolingInterruptionState,
  hvacPowerKw: number,
  peakTempDuringOutageC: number | null
): HallRecoverySummary {
  const allRacks = zones.flatMap((z) => z.racks);
  const warningOrCriticalCount = allRacks.filter(
    (r) => r.status === 'warning' || r.status === 'critical'
  ).length;
  const maxTempC = Math.max(...allRacks.map((r) => r.reading.inletTempC));
  const avgCoolingRate =
    allRacks.reduce((sum, r) => sum + r.forecast.dTPerMin, 0) / Math.max(1, allRacks.length);

  let estimatedMinutesToStabilize: number | null = null;
  if (interruption.recoveryPhase === 'recovering_saturated' || interruption.recoveryPhase === 'recovering_stabilizing') {
    const excessC = Math.max(0, maxTempC - 24.0);
    const rateDown = Math.max(0.15, -avgCoolingRate);
    estimatedMinutesToStabilize = excessC > 0 ? round1(excessC / rateDown) : 2.0;
  }

  const safetyGateLocked = zones.some((z) => !z.recommendation.canIncreaseSetpoint);
  const phaseLabels: Record<CoolingInterruptionState['recoveryPhase'], string> = {
    normal: 'Normal Operation',
    interrupted: 'Cooling Interrupted · Fault Active',
    recovering_saturated: 'Stage 1–2 · Capacity-Saturated Recovery',
    recovering_stabilizing: 'Stage 3 · Thermal Stabilization',
    recovered: 'Stage 4 · Recovered (Headroom Restored)',
  };

  let summaryText = 'All cooling units nominal; safety rules evaluate normal headroom.';
  if (interruption.recoveryPhase === 'interrupted') {
    summaryText =
      interruption.mode === 'localized_bank'
        ? `Localized cooling bank offline (${interruption.affectedCoolingUnits.join(', ')}). Heat is accumulating around uncooled racks while remaining capacity saturates; setpoint increases locked.`
        : `Hall-wide uniform cooling interrupted. Sensor telemetry flags airflow collapse and positive dT/dt; built-in safety rules block all setpoint increases.`;
  } else if (interruption.recoveryPhase === 'recovering_saturated') {
    summaryText =
      interruption.coolingDistribution === 'localized'
        ? `Cooling returned (${interruption.affectedCoolingUnits.join(', ') || 'CRAH'}). Perimeter cools first while interior racks clear heat via diffusion lag; setpoint rises remain locked.`
        : `Cooling returned across all zones at high utilization. Temperatures are decaying evenly; setpoint increases remain blocked until headroom stabilizes.`;
  } else if (interruption.recoveryPhase === 'recovering_stabilizing') {
    summaryText = `Peak heat cleared below warning thresholds; hall stabilizing toward setpoint band before safety gate unlocks.`;
  } else if (interruption.recoveryPhase === 'recovered') {
    summaryText = `Hall has recovered from cooling interruption and stabilized within thermal limits.`;
  }

  const capacityUtil =
    interruption.active && interruption.capacityRemainingPct === 0
      ? 0
      : interruption.recoveryPhase === 'recovering_saturated'
        ? 100
        : Math.min(100, round1((hvacPowerKw / 65) * 100));

  return {
    phase: interruption.recoveryPhase,
    phaseLabel: phaseLabels[interruption.recoveryPhase],
    outageActive: interruption.active,
    peakTempDuringOutageC,
    coolingCapacityUtilizationPct: capacityUtil,
    affectedZonesCount: interruption.active ? interruption.affectedZoneIds.length : 0,
    recoveringZonesCount:
      interruption.recoveryPhase === 'recovering_saturated' ||
      interruption.recoveryPhase === 'recovering_stabilizing'
        ? zones.length
        : 0,
    warningOrCriticalCount,
    estimatedMinutesToStabilize,
    safetyGateLocked,
    summaryText,
  };
}

export function collectTelemetryDetections(
  zones: ZoneSnapshot[],
  interruption: CoolingInterruptionState,
  simTimestamp: number
): TelemetryDetectionEvent[] {
  const events: TelemetryDetectionEvent[] = [];
  for (const z of zones) {
    for (const r of z.racks) {
      for (const code of r.telemetryAlerts) {
        const severity: TelemetryDetectionEvent['severity'] =
          code === 'CRITICAL_BREACH' || code === 'COOLING_INTERRUPTED' || code === 'FAN_DAMAGED'
            ? 'critical'
            : code === 'RECOVERY_ACTIVE' || code === 'FAN_BOOST_ACTIVE'
              ? 'info'
              : 'warning';
        const messageMap: Record<TelemetryAlertCode, string> = {
          COOLING_INTERRUPTED: `Airflow dropped to ${r.reading.airflowPct ?? 0}% on ${z.zone.coolingUnitId} while inlet at ${r.reading.inletTempC.toFixed(1)}°C`,
          RAPID_TEMP_RISE: `Positive thermal slope +${r.forecast.dTPerMin.toFixed(2)} °C/min detected at ${r.rack.id}`,
          WARNING_BREACH: `Inlet ${r.reading.inletTempC.toFixed(1)}°C crossed warning limit`,
          CRITICAL_BREACH: `Inlet ${r.reading.inletTempC.toFixed(1)}°C reached critical thermal limit`,
          STALE_TELEMETRY: `Telemetry stale (${r.ageSeconds}s) — sensor health degraded`,
          LOW_AIRFLOW: `Low airflow (${r.reading.airflowPct ?? 0}%) under ${r.reading.itPowerKw.toFixed(1)} kW load`,
          RECOVERY_ACTIVE: `Cooling restored (${interruption.coolingDistribution}) — recovery slope ${r.forecast.dTPerMin.toFixed(2)} °C/min`,
          FAN_PRE_WARNING: `Fan health pre-warning on ${r.rack.id} (${r.fanHealth.healthPct}% health, ${r.fanHealth.rpmPct}% RPM) — service recommended`,
          FAN_DAMAGED: `Damaged fan detected on ${r.rack.id} (${r.fanHealth.rpmPct}% RPM) — boosting nearby fans ${r.fanHealth.compensatedBy.join(', ')} until repaired`,
          FAN_BOOST_ACTIVE: `Nearby fan ${r.rack.id} automatically boosted to ${r.fanHealth.rpmPct}% RPM compensating for ${r.fanHealth.boostedByDamageOf.join(', ')}`,
        };
        events.push({
          id: `TEL-${r.rack.id}-${code}-${simTimestamp}`,
          timestamp: simTimestamp,
          rackId: r.rack.id,
          zoneId: z.zone.id,
          coolingUnitId: z.zone.coolingUnitId,
          code,
          severity,
          message: messageMap[code],
          inletTempC: r.reading.inletTempC,
          dTPerMin: r.forecast.dTPerMin,
          airflowPct: r.reading.airflowPct,
        });
      }
    }
  }
  const sevOrder = { critical: 0, warning: 1, info: 2 };
  return events.sort((a, b) => sevOrder[a.severity] - sevOrder[b.severity]);
}
