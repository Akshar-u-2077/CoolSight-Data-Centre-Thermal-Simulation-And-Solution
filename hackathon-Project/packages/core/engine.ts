import type {
  RackAssessment,
  RackForecast,
  RackMeta,
  RackStatus,
  SafetyRuleCheck,
  SiteConfig,
  TelemetryReading,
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
    powerDeltaKw,
    airflowDeltaPct,
    primaryDriver,
    uncertaintyNote: 'Trend estimate based on recent window; confirm before acting.',
  };
}

export function assessRack(
  rack: RackMeta,
  latest: TelemetryReading,
  history: TelemetryReading[],
  nowSimTimestamp: number,
  config: SiteConfig,
  forceStale = false
): RackAssessment {
  const ageMs = forceStale ? config.freshnessWindowMs + 180_000 : Math.max(0, nowSimTimestamp - latest.timestamp);
  const isStale = forceStale || ageMs > config.freshnessWindowMs;
  const forecast = forecastRack(history, latest);
  const headroomC = round2(config.warningTempC - latest.inletTempC);
  const flags: string[] = [];

  if (isStale) {
    flags.push('Sensor data is stale (> freshness window)');
  }
  if (latest.airflowPct !== null && latest.airflowPct < 75 && latest.itPowerKw >= rack.ratedPowerKw * 0.75) {
    flags.push('Low airflow under high IT load');
  }
  if (forecast.temp30mC >= config.warningTempC && latest.inletTempC < config.warningTempC) {
    flags.push(`Forecast crosses ${config.warningTempC}°C within 30 min`);
  }
  if (latest.airflowPct === null) {
    flags.push('Airflow sensor unavailable');
  }
  if (latest.fanSpeedPct !== null && latest.fanSpeedPct !== undefined && latest.fanSpeedPct <= 0) {
    flags.push('Cooling fan stopped (0% RPM)');
  }

  let status: RackStatus = 'headroom';
  let statusLabel = 'Headroom';

  if (isStale) {
    status = 'stale';
    statusLabel = 'Stale sensor';
  } else if (latest.inletTempC >= config.criticalTempC) {
    status = 'critical';
    statusLabel = 'Critical';
  } else if (latest.inletTempC >= config.warningTempC) {
    status = 'warning';
    statusLabel = 'Warning';
  } else if (
    latest.inletTempC > config.warningTempC - config.headroomMarginC ||
    forecast.temp30mC >= config.warningTempC - 1.0
  ) {
    status = 'watch';
    statusLabel = 'Watch';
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
  };
}

function adjacentCoolingUnits(zoneId: string): string {
  if (zoneId === 'zone-a') return 'CRAH-B1';
  if (zoneId === 'zone-b') return 'CRAH-A1 & CRAH-C1';
  return 'CRAH-B1';
}

function buildStoppedFanActions(
  zone: ZoneMeta,
  currentSetpointC: number,
  suggestedSetpointC: number,
  assessments: RackAssessment[],
  config: SiteConfig
): string[] {
  const hottest = assessments.reduce((a, b) => (b.reading.inletTempC > a.reading.inletTempC ? b : a), assessments[0]);
  const neighbors = adjacentCoolingUnits(zone.id);
  const actions: string[] = [
    `Ramp remaining healthy fans on ${zone.coolingUnitId} to 100% speed to compensate for lost airflow and static pressure.`,
  ];

  if (suggestedSetpointC < currentSetpointC) {
    actions.push(
      `Lower ${zone.coolingUnitId} supply setpoint from ${currentSetpointC.toFixed(1)}°C to ${suggestedSetpointC.toFixed(1)}°C to build immediate thermal headroom.`
    );
  } else {
    actions.push(
      `Hold ${zone.coolingUnitId} at minimum ${currentSetpointC.toFixed(1)}°C setpoint and block all energy-saving warming steps.`
    );
  }

  actions.push(
    `Request cross-aisle airflow support from adjacent unit (${neighbors}) and verify cold-aisle containment pressure.`
  );

  if (hottest.reading.inletTempC >= config.warningTempC || hottest.forecast.temp30mC >= config.warningTempC) {
    actions.push(
      `Throttle or live-migrate non-critical workload off rack ${hottest.rack.id} (${hottest.reading.inletTempC.toFixed(1)}°C inlet, 30m forecast ${hottest.forecast.temp30mC.toFixed(1)}°C).`
    );
  } else {
    actions.push(
      `Place rack ${hottest.rack.id} (${hottest.reading.inletTempC.toFixed(1)}°C) on watch and cap burst compute jobs until fan redundancy is restored.`
    );
  }

  actions.push(
    `Dispatch facility technician to inspect and replace the stopped fan on ${zone.coolingUnitId} before clearing fault.`
  );
  return actions;
}

/**
 * Evaluate all 6 safety rules (5 PRD §6.4 rules + cooling fan operational check) before offering a setpoint change.
 */
export function buildZoneRecommendation(
  zone: ZoneMeta,
  currentSetpointC: number,
  assessments: RackAssessment[],
  config: SiteConfig,
  fanStopped = false,
  stoppedFanLabel: string | null = null
): ZoneRecommendation {
  const stepC = Math.min(config.maxStepC, 1.0);
  const hotNow = assessments.filter((r) => r.status === 'warning' || r.status === 'critical');
  const criticalNow = assessments.filter((r) => r.status === 'critical');
  const staleRacks = assessments.filter((r) => r.isStale);

  const projectedAfterWarm = assessments.map((r) => ({
    id: r.rack.id,
    temp: round2(r.forecast.temp30mC + stepC * config.coolingPenaltyPerC),
  }));
  const maxProjectedAfterWarm = Math.max(...projectedAfterWarm.map((p) => p.temp));
  const forecastBreachers = projectedAfterWarm.filter((p) => p.temp >= config.warningTempC);

  const rule1Pass = hotNow.length === 0;
  const rule2Pass = forecastBreachers.length === 0;
  const rule3Pass = staleRacks.length === 0;
  const rule4Pass = stepC <= config.maxStepC;
  const rule5Triggered = criticalNow.length > 0;
  const rule6Pass = !fanStopped;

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
      label: 'All cooling fans operational',
      passed: rule6Pass,
      detail: rule6Pass
        ? `All fans on ${zone.coolingUnitId} running normally.`
        : `Fan stopped (${stoppedFanLabel || `${zone.coolingUnitId} Fan #1`}) — warming blocked; defensive cooling active.`,
    },
  ];

  // Case F: Stopped cooling fan -> defensive cooling + controller action checklist
  if (fanStopped) {
    const suggested = round1(Math.max(16.0, currentSetpointC - stepC));
    const canCool = suggested < round1(currentSetpointC);
    const maxCurrent = Math.max(...assessments.map((r) => r.reading.inletTempC));
    const hottest = assessments.reduce((a, b) => (b.reading.inletTempC > a.reading.inletTempC ? b : a), assessments[0]);
    const fanName = stoppedFanLabel || `${zone.coolingUnitId} Fan #1`;
    const controllerActions = buildStoppedFanActions(zone, currentSetpointC, suggested, assessments, config);
    const blocking = Array.from(new Set([
      hottest.rack.id,
      ...hotNow.map((r) => r.rack.id),
      ...forecastBreachers.map((b) => b.id),
      ...staleRacks.map((r) => r.rack.id),
    ]));
    const staleNote = staleRacks.length
      ? ` Note: stale sensor on ${staleRacks.map((r) => r.rack.id).join(', ')} — verify readings physically.`
      : '';

    return {
      zoneId: zone.id,
      zoneName: zone.name,
      coolingUnitId: zone.coolingUnitId,
      currentSetpointC: round1(currentSetpointC),
      suggestedSetpointC: suggested,
      stepC: canCool ? round1(suggested - round1(currentSetpointC)) : 0,
      direction: canCool ? 'cool' : 'hold',
      canProceed: canCool,
      headline: canCool
        ? `Fan stopped (${fanName}) — lower ${zone.coolingUnitId} to ${suggested.toFixed(1)}°C & boost remaining fans`
        : `Fan stopped (${fanName}) — hold ${zone.coolingUnitId} at ${currentSetpointC.toFixed(1)}°C & shift load`,
      reason: `${fanName} stopped; airflow redundancy lost (peak rack ${hottest.rack.id} at ${hottest.reading.inletTempC.toFixed(1)}°C). Ramp healthy fans to 100% and apply defensive cooling.${staleNote}`,
      safetyMarginC: round2(config.warningTempC - maxCurrent),
      projectedMaxTempC: round2(maxProjectedAfterWarm - (canCool ? 2 * stepC * config.coolingPenaltyPerC : 0)),
      protectedRackIds: assessments.map((r) => r.rack.id),
      blockingRackIds: blocking,
      estimatedSavingLabel: canCool ? 'Extra cooling' : 'None',
      estimatedSavingKwhPerDay: canCool ? round1(-config.savingsKwPerC * stepC * 24) : 0,
      fanStopped: true,
      stoppedFanLabel: fanName,
      controllerActions,
      rules,
    };
  }

  // Case A: Critical rack -> recommend cooler setpoint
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
      headline: `Lower ${zone.coolingUnitId} setpoint to ${suggested.toFixed(1)}°C`,
      reason: `Critical thermal limit reached on ${criticalNow.map((r) => `${r.rack.id} (${r.reading.inletTempC}°C)`).join(', ')}. Immediate cooling margin recommended.`,
      safetyMarginC: round2(config.warningTempC - maxCurrent),
      projectedMaxTempC: round2(maxProjectedAfterWarm - 2 * stepC * config.coolingPenaltyPerC),
      protectedRackIds: criticalNow.map((r) => r.rack.id),
      blockingRackIds: criticalNow.map((r) => r.rack.id),
      estimatedSavingLabel: 'Extra cooling',
      estimatedSavingKwhPerDay: round1(-config.savingsKwPerC * stepC * 24),
      fanStopped: false,
      stoppedFanLabel: null,
      controllerActions: [],
      rules,
    };
  }

  // Case B: All safety rules pass -> safe to warm setpoint and save energy!
  if (rule1Pass && rule2Pass && rule3Pass && rule4Pass && rule6Pass) {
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

  // Case C: Hold — explicitly explain why CoolSight refuses to warm this zone (Acceptance Demo #5)
  const blocking = Array.from(new Set([
    ...hotNow.map((r) => r.rack.id),
    ...forecastBreachers.map((b) => b.id),
    ...staleRacks.map((r) => r.rack.id),
  ]));
  const reasonParts: string[] = [];
  if (!rule3Pass) reasonParts.push(`stale sensor on ${staleRacks.map((r) => r.rack.id).join(', ')}`);
  if (!rule1Pass) reasonParts.push(`${hotNow.map((r) => `${r.rack.id} is at ${r.reading.inletTempC}°C`).join(', ')}`);
  if (rule1Pass && !rule2Pass) reasonParts.push(`forecast reaches warning on ${forecastBreachers.map((b) => `${b.id} (${b.temp}°C)`).join(', ')}`);

  return {
    zoneId: zone.id,
    zoneName: zone.name,
    coolingUnitId: zone.coolingUnitId,
    currentSetpointC: round1(currentSetpointC),
    suggestedSetpointC: round1(currentSetpointC),
    stepC: 0,
    direction: 'hold',
    canProceed: false,
    headline: `Hold ${zone.coolingUnitId} at ${currentSetpointC.toFixed(1)}°C — warming blocked`,
    reason: `Refusing to raise setpoint due to ${reasonParts.join(' and ')}.`,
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
  stoppedFanZoneIds: Set<string> = new Set()
): ZoneSnapshot {
  const assessments = rackMetas
    .filter((r) => r.zoneId === zone.id)
    .map((r) =>
      assessRack(
        r,
        latestByRack.get(r.id)!,
        historyByRack.get(r.id) || [],
        nowSimTimestamp,
        config,
        staleSimulatedRackIds.has(r.id)
      )
    );

  const telemetryStoppedRack = assessments.find(
    (r) => r.reading.fanSpeedPct !== null && r.reading.fanSpeedPct !== undefined && r.reading.fanSpeedPct <= 0
  );
  const fanStopped = stoppedFanZoneIds.has(zone.id) || Boolean(telemetryStoppedRack);
  const stoppedFanLabel = fanStopped
    ? telemetryStoppedRack
      ? `${zone.coolingUnitId} (${telemetryStoppedRack.rack.id} Fan)`
      : `${zone.coolingUnitId} Fan #1`
    : null;

  const statusPriority: Record<RackStatus, number> = {
    critical: 4,
    warning: 3,
    stale: 2,
    watch: 1,
    headroom: 0,
  };
  let worst = assessments.reduce((acc, r) => (statusPriority[r.status] > statusPriority[acc.status] ? r : acc), assessments[0]);
  const zoneStatus: RackStatus =
    fanStopped && statusPriority[worst.status] < statusPriority.watch ? 'watch' : worst.status;

  const airflowValues = assessments.map((r) => r.reading.airflowPct).filter((v): v is number => v !== null);
  const avgAirflowPct = airflowValues.length
    ? round1(airflowValues.reduce((a, b) => a + b, 0) / airflowValues.length)
    : null;

  return {
    zone,
    currentSetpointC: round1(currentSetpointC),
    status: zoneStatus,
    avgInletTempC: round2(assessments.reduce((a, r) => a + r.reading.inletTempC, 0) / assessments.length),
    maxInletTempC: Math.max(...assessments.map((r) => r.reading.inletTempC)),
    totalPowerKw: round2(assessments.reduce((a, r) => a + r.reading.itPowerKw, 0)),
    avgAirflowPct,
    staleCount: assessments.filter((r) => r.isStale).length,
    fanStopped,
    stoppedFanLabel,
    racks: assessments,
    recommendation: buildZoneRecommendation(zone, currentSetpointC, assessments, config, fanStopped, stoppedFanLabel),
  };
}
