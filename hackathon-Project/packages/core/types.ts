export type RackStatus = 'headroom' | 'watch' | 'warning' | 'critical' | 'stale';

export type RecommendationDirection = 'warm' | 'cool' | 'hold';

export type DecisionAction = 'accept' | 'reject' | 'adjust';

export type CoolingDistributionMode = 'uniform' | 'localized';

export type CoolingInterruptionMode = 'none' | 'uniform_outage' | 'localized_bank';

export type RecoveryPhase =
  | 'normal'
  | 'interrupted'
  | 'recovering_saturated'
  | 'recovering_stabilizing'
  | 'recovered';

export type TriagePriority = 'P1' | 'P2' | 'P3' | 'P4';

export type TelemetryAlertCode =
  | 'COOLING_INTERRUPTED'
  | 'RAPID_TEMP_RISE'
  | 'WARNING_BREACH'
  | 'CRITICAL_BREACH'
  | 'STALE_TELEMETRY'
  | 'LOW_AIRFLOW'
  | 'RECOVERY_ACTIVE'
  | 'FAN_PRE_WARNING'
  | 'FAN_DAMAGED'
  | 'FAN_BOOST_ACTIVE';

export type FanHealthStatus =
  | 'healthy'
  | 'degrading'
  | 'damaged'
  | 'boosted';

export interface FanHealthInfo {
  healthPct: number;
  status: FanHealthStatus;
  statusLabel: string;
  rpmPct: number;
  preWarningReason: string | null;
  boostedByDamageOf: string[];
  compensatedBy: string[];
}

export interface ZoneFanHealthSummary {
  avgHealthPct: number;
  status: 'healthy' | 'pre_warning' | 'damaged_compensating';
  statusLabel: string;
  damagedRackIds: string[];
  preWarningRackIds: string[];
  boostedRackIds: string[];
  summaryText: string;
}

export interface FanCompensationState {
  degradingRackIds: string[];
  damagedRackIds: string[];
  boostedRackIds: string[];
  repairedCount: number;
  activeSummary: string;
}

export interface CoolingInterruptionState {
  active: boolean;
  mode: CoolingInterruptionMode;
  coolingDistribution: CoolingDistributionMode;
  affectedZoneIds: string[];
  affectedCoolingUnits: string[];
  capacityRemainingPct: number;
  startedAtSimTs: number | null;
  restoredAtSimTs: number | null;
  recoveryPhase: RecoveryPhase;
}

export interface TelemetryDetectionEvent {
  id: string;
  timestamp: number;
  rackId: string;
  zoneId: string;
  coolingUnitId: string;
  code: TelemetryAlertCode;
  severity: 'info' | 'warning' | 'critical';
  message: string;
  inletTempC: number;
  dTPerMin: number;
  airflowPct: number | null;
}

export interface OperatorTriageEntry {
  priority: TriagePriority;
  priorityLabel: string;
  rackId: string;
  rackName: string;
  zoneId: string;
  zoneName: string;
  coolingUnitId: string;
  row: number;
  col: number;
  status: RackStatus;
  inletTempC: number;
  dTPerMin: number;
  airflowPct: number | null;
  headroomC: number;
  etaToWarningMin: number | null;
  etaToCriticalMin: number | null;
  telemetryDetection: string;
  recommendedAction: string;
  setpointIncreaseBlocked: boolean;
}

export interface HallRecoverySummary {
  phase: RecoveryPhase;
  phaseLabel: string;
  outageActive: boolean;
  peakTempDuringOutageC: number | null;
  coolingCapacityUtilizationPct: number;
  affectedZonesCount: number;
  recoveringZonesCount: number;
  warningOrCriticalCount: number;
  estimatedMinutesToStabilize: number | null;
  safetyGateLocked: boolean;
  summaryText: string;
}

export interface SiteConfig {
  warningTempC: number;       // default 27°C (PRD §6.3)
  criticalTempC: number;      // default 32°C (PRD §6.3)
  headroomMarginC: number;    // default 3°C below warning -> <= 24°C is comfortable
  freshnessWindowMs: number;  // default 2 minutes (120_000 ms) (PRD §6.4)
  maxStepC: number;           // default 1°C per suggestion (PRD §6.4)
  coolingPenaltyPerC: number; // directional setpoint effect when warming (+0.85°C inlet per +1°C setpoint)
  savingsKwPerC: number;      // illustrative cooling energy reduction per °C raised per zone
}

export interface ZoneMeta {
  id: string;
  name: string;
  coolingUnitId: string;
  baseSetpointC: number;
  rackIds: string[];
  description: string;
}

export interface RackMeta {
  id: string;
  zoneId: string;
  name: string;
  role: string;
  row: number;
  col: number;
  designAirflowCfm: number;
  ratedPowerKw: number;
}

export interface TelemetryReading {
  rackId: string;
  zoneId: string;
  timestamp: number;
  inletTempC: number;
  outletTempC: number | null;
  itPowerKw: number;
  airflowCfm: number | null;
  airflowPct: number | null;
  fanSpeedPct?: number | null;
  humidityPct?: number | null;
  sourceEquipId?: string;
  sourceHfTimestamp?: string;
  sourceOutdoorTempC?: number;
  sourceSetpointC?: number;
}

export interface RackForecast {
  temp15mC: number;
  temp30mC: number;
  trendPer30mC: number;
  dTPerMin: number;
  powerDeltaKw: number;
  airflowDeltaPct: number | null;
  primaryDriver: string;
  uncertaintyNote: string;
}

export interface RackAssessment {
  rack: RackMeta;
  reading: TelemetryReading;
  status: RackStatus;
  statusLabel: string;
  isStale: boolean;
  ageSeconds: number;
  headroomC: number;
  forecast: RackForecast;
  flags: string[];
  telemetryAlerts: TelemetryAlertCode[];
  coolingLossDetected: boolean;
  fanHealth: FanHealthInfo;
  triagePriority: TriagePriority;
  etaToWarningMin: number | null;
  etaToCriticalMin: number | null;
}

export interface SafetyRuleCheck {
  id: number;
  label: string;
  passed: boolean;
  detail: string;
}

export interface ZoneRecommendation {
  zoneId: string;
  zoneName: string;
  coolingUnitId: string;
  currentSetpointC: number;
  suggestedSetpointC: number;
  stepC: number;
  direction: RecommendationDirection;
  canProceed: boolean;
  canIncreaseSetpoint: boolean;
  coolingInterruptionActive: boolean;
  blockedReason: string | null;
  headline: string;
  reason: string;
  safetyMarginC: number;
  projectedMaxTempC: number;
  protectedRackIds: string[];
  blockingRackIds: string[];
  estimatedSavingLabel: 'None' | 'Small saving' | 'Medium saving' | 'Extra cooling';
  estimatedSavingKwhPerDay: number | null;
  rules: SafetyRuleCheck[];
}

export interface AuditEntry {
  id: string;
  timestamp: number;
  zoneId: string;
  zoneName: string;
  coolingUnitId: string;
  operator: string;
  action: DecisionAction;
  previousSetpointC: number;
  suggestedSetpointC: number;
  appliedSetpointC: number;
  note: string;
  estimatedSavingKwhPerDay: number | null;
  rulesPassed: number;
  rulesTotal: number;
}

export interface ZoneSnapshot {
  zone: ZoneMeta;
  currentSetpointC: number;
  status: RackStatus;
  avgInletTempC: number;
  maxInletTempC: number;
  totalPowerKw: number;
  avgAirflowPct: number | null;
  staleCount: number;
  fanHealth: ZoneFanHealthSummary;
  racks: RackAssessment[];
  recommendation: ZoneRecommendation;
}

export interface HallState {
  hallId: string;
  hallName: string;
  tick: number;
  totalTicks: number;
  simTimestamp: number;
  outdoorTempC: number;
  hvacPowerKw: number;
  config: SiteConfig;
  staleSimulatedRackIds: string[];
  fanControl: FanCompensationState;
  interruption: CoolingInterruptionState;
  recovery: HallRecoverySummary;
  triageMap: OperatorTriageEntry[];
  telemetryDetections: TelemetryDetectionEvent[];
  zones: ZoneSnapshot[];
  watchList: RackAssessment[];
  auditLog: AuditEntry[];
  summary: {
    totalRacks: number;
    headroomCount: number;
    watchCount: number;
    warningCount: number;
    criticalCount: number;
    staleCount: number;
    acceptedCount: number;
    rejectedCount: number;
    adjustedCount: number;
    estimatedSavedKwhPerDay: number;
    totalItPowerKw: number;
  };
  datasetManifest: {
    sources: Array<{
      id: string;
      url: string;
      license: string;
      rowsFetched: number;
      fieldsUsed: string[];
    }>;
    mappingNotes: string;
    ticks: number;
    totalReadings: number;
  };
}
