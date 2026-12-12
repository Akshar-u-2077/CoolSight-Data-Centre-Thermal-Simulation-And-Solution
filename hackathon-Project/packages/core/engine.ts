import type {
  OperatorTriageEntry,
  RackAssessment,
  RackForecast,
  RackMeta,
  RackStatus,
  SafetyRuleCheck,
  SiteConfig,
  TelemetryReading,
  TriagePriority,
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

/**
 * Evaluate all 5 safety rules from PRD §6.4 for a zone before offering a setpoint change.
 */
export function buildZoneRecommendation(
  zone: ZoneMeta,
  currentSetpointC: number,
  assessments: RackAssessment[],
  config: SiteConfig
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
  ];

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
      rules,
    };
  }

  // Case B: All safety rules pass -> safe to warm setpoint and save energy!
  if (rule1Pass && rule2Pass && rule3Pass && rule4Pass) {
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
  staleSimulatedRackIds: Set<string>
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

  return {
    zone,
    currentSetpointC: round1(currentSetpointC),
    status: worst.status,
    avgInletTempC: round2(assessments.reduce((a, r) => a + r.reading.inletTempC, 0) / assessments.length),
    maxInletTempC: Math.max(...assessments.map((r) => r.reading.inletTempC)),
    totalPowerKw: round2(assessments.reduce((a, r) => a + r.reading.itPowerKw, 0)),
    avgAirflowPct,
    staleCount: assessments.filter((r) => r.isStale).length,
    racks: assessments,
    recommendation: buildZoneRecommendation(zone, currentSetpointC, assessments, config),
  };
}

export function buildOperatorTriageMap(zones: ZoneSnapshot[]): OperatorTriageEntry[] {
  const priorityOrder: Record<TriagePriority, number> = { P1: 0, P2: 1, P3: 2, P4: 3 };
  const priorityLabels: Record<TriagePriority, string> = {
    P1: 'P1 · Immediate Action',
    P2: 'P2 · Elevated Risk',
    P3: 'P3 · Watch / Sensor Check',
    P4: 'P4 · Stable Headroom',
  };

  const entries: OperatorTriageEntry[] = [];
  for (const z of zones) {
    for (const r of z.racks) {
      const slopePerMin = Math.max(0, r.forecast.trendPer30mC / 30);
      const etaToWarningMin =
        r.headroomC <= 0 ? 0 : slopePerMin > 0.01 ? round1(r.headroomC / slopePerMin) : null;

      let priority: TriagePriority = 'P4';
      if (r.status === 'critical') priority = 'P1';
      else if (r.status === 'warning' || (etaToWarningMin !== null && etaToWarningMin <= 20)) priority = 'P2';
      else if (r.status === 'watch' || r.isStale) priority = 'P3';

      let telemetryDetection = 'Nominal telemetry';
      if (r.isStale) telemetryDetection = `Sensor stale (${r.ageSeconds}s old)`;
      else if (r.status === 'critical') telemetryDetection = `Critical thermal breach (${r.reading.inletTempC.toFixed(1)} °C)`;
      else if (r.status === 'warning') telemetryDetection = `Warning threshold (${r.reading.inletTempC.toFixed(1)} °C)`;
      else if (r.status === 'watch') telemetryDetection = `Elevated watch (${r.reading.inletTempC.toFixed(1)} °C)`;

      let recommendedAction = 'Maintain monitoring; headroom available.';
      if (priority === 'P1') {
        recommendedAction = `Lower ${z.zone.coolingUnitId} setpoint; inspect ${r.rack.id} airflow & shift heavy compute.`;
      } else if (priority === 'P2') {
        recommendedAction = `Hold ${z.zone.coolingUnitId} setpoint; check ${r.rack.id} aisle airflow and workload.`;
      } else if (priority === 'P3') {
        recommendedAction = r.isStale
          ? `Inspect ${r.rack.id} sensor link (stale telemetry).`
          : `Watch ${r.rack.id} approach margin (${r.headroomC.toFixed(1)} °C headroom).`;
      }

      entries.push({
        priority,
        priorityLabel: priorityLabels[priority],
        rackId: r.rack.id,
        rackName: r.rack.name,
        zoneId: z.zone.id,
        zoneName: z.zone.name,
        coolingUnitId: z.zone.coolingUnitId,
        row: r.rack.row,
        col: r.rack.col,
        status: r.status,
        inletTempC: r.reading.inletTempC,
        airflowPct: r.reading.airflowPct,
        headroomC: r.headroomC,
        etaToWarningMin,
        telemetryDetection,
        recommendedAction,
      });
    }
  }

  return entries.sort((a, b) => {
    const pd = priorityOrder[a.priority] - priorityOrder[b.priority];
    if (pd !== 0) return pd;
    return a.headroomC - b.headroomC;
  });
}
