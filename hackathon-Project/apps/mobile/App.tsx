import React, { useEffect, useState } from 'react';
import { SafeAreaView, ScrollView, StyleSheet, Text, TouchableOpacity, View } from 'react-native';
import { StatusBar } from 'expo-status-bar';

// Replace localhost with your machine's LAN IP when running on a physical phone via Expo Go
const API_BASE = 'http://10.124.239.40:4000';

type ZoneItem = {
  zone: { id: string; name: string; coolingUnitId: string };
  currentSetpointC: number;
  maxInletTempC: number;
  status: string;
  fanHealth?: {
    avgHealthPct: number;
    status: string;
    statusLabel: string;
    summaryText: string;
  };
  recommendation: {
    headline: string;
    reason: string;
    canProceed: boolean;
    canIncreaseSetpoint?: boolean;
    blockedReason?: string | null;
    direction: string;
  };
};

type TriageItem = {
  priority: string;
  rackId: string;
  inletTempC: number;
  telemetryDetection: string;
  recommendedAction: string;
};

type RecoverySummary = {
  phaseLabel: string;
  outageActive: boolean;
  safetyGateLocked: boolean;
  summaryText: string;
};

type FanControlSummary = {
  degradingRackIds: string[];
  damagedRackIds: string[];
  boostedRackIds: string[];
  activeSummary: string;
};

export default function App() {
  const [zones, setZones] = useState<ZoneItem[]>([]);
  const [triage, setTriage] = useState<TriageItem[]>([]);
  const [recovery, setRecovery] = useState<RecoverySummary | null>(null);
  const [fanControl, setFanControl] = useState<FanControlSummary | null>(null);
  const [coolingDist, setCoolingDist] = useState<'uniform' | 'localized'>('uniform');
  const [detectionCount, setDetectionCount] = useState<number>(0);
  const [error, setError] = useState<string | null>(null);

  const load = async () => {
    try {
      const res = await fetch(`${API_BASE}/api/state`);
      const json = await res.json();
      setZones(json.zones || []);
      setTriage((json.triageMap || []).slice(0, 4));
      setRecovery(json.recovery || null);
      setFanControl(json.fanControl || null);
      setCoolingDist(json.interruption?.coolingDistribution || 'uniform');
      setDetectionCount((json.telemetryDetections || []).length);
      setError(null);
    } catch {
      setError(`Could not reach ${API_BASE}. Update API_BASE to your laptop LAN IP for Expo Go.`);
    }
  };

  useEffect(() => {
    load();
    const id = setInterval(load, 5000);
    return () => clearInterval(id);
  }, []);

  const toggleInterruption = async () => {
    await fetch(`${API_BASE}/api/replay/toggle-interruption`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ coolingDistribution: coolingDist }),
    });
    load();
  };

  const toggleCoolingDist = async () => {
    const next = coolingDist === 'uniform' ? 'localized' : 'uniform';
    await fetch(`${API_BASE}/api/cooling/distribution`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ coolingDistribution: next }),
    });
    load();
  };

  const toggleDamagedFan = async () => {
    const hasDamaged = (fanControl?.damagedRackIds || []).length > 0;
    await fetch(`${API_BASE}/api/fans/${hasDamaged ? 'repair' : 'toggle-damage'}`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(hasDamaged ? {} : { rackId: 'B3' }),
    });
    load();
  };

  const decide = async (zoneId: string, action: 'accept' | 'reject') => {
    const res = await fetch(`${API_BASE}/api/recommendations/${zoneId}/decision`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ action, operator: 'Expo Mobile Operator' }),
    });
    if (!res.ok) {
      const errJson = await res.json().catch(() => ({}));
      setError(errJson.error || 'Safety rule blocked this action.');
    }
    load();
  };

  return (
    <SafeAreaView style={styles.container}>
      <StatusBar style="dark" />
      <ScrollView contentContainerStyle={styles.scroll}>
        <Text style={styles.brand}>COOLSIGHT MOBILE</Text>
        <Text style={styles.title}>Hall Status, Triage &amp; Recovery</Text>
        {error ? <Text style={styles.error}>{error}</Text> : null}

        <View style={[styles.card, recovery?.outageActive && styles.cardAlert]}>
          <View style={styles.row}>
            <Text style={styles.unit}>{recovery?.phaseLabel || 'Normal Operation'}</Text>
            <Text style={styles.badge}>{coolingDist.toUpperCase()}</Text>
          </View>
          <Text style={styles.recReason}>
            {recovery?.summaryText || 'Connecting to hall telemetry…'} ({detectionCount} telemetry alerts)
          </Text>
          <View style={styles.actions}>
            <TouchableOpacity
              onPress={toggleInterruption}
              style={[styles.btnPrimary, recovery?.outageActive && styles.btnRestore]}
            >
              <Text style={styles.btnPrimaryText}>
                {recovery?.outageActive ? 'Restore Cooling' : 'Interrupt Cooling'}
              </Text>
            </TouchableOpacity>
            <TouchableOpacity onPress={toggleCoolingDist} style={styles.btnGhost}>
              <Text style={styles.btnGhostText}>
                Switch to {coolingDist === 'uniform' ? 'Localized' : 'Uniform'}
              </Text>
            </TouchableOpacity>
          </View>
          <View style={styles.actions}>
            <TouchableOpacity onPress={toggleDamagedFan} style={styles.btnGhost}>
              <Text style={styles.btnGhostText}>
                {(fanControl?.damagedRackIds || []).length > 0 ? 'Repair Damaged Fan (B3)' : 'Simulate Damaged Fan (B3)'}
              </Text>
            </TouchableOpacity>
          </View>
          {fanControl ? <Text style={styles.recReason}>{fanControl.activeSummary}</Text> : null}
        </View>

        {triage.length > 0 ? (
          <View style={styles.card}>
            <Text style={styles.unit}>Operator Triage Queue (Top Racks)</Text>
            {triage.map((t) => (
              <Text key={t.rackId} style={styles.triageRow}>
                [{t.priority}] {t.rackId} · {t.inletTempC.toFixed(1)}°C · {t.telemetryDetection} — {t.recommendedAction}
              </Text>
            ))}
          </View>
        ) : null}

        {zones.map((z) => (
          <View key={z.zone.id} style={styles.card}>
            <View style={styles.row}>
              <Text style={styles.unit}>{z.zone.coolingUnitId}</Text>
              <Text style={styles.badge}>{z.status.toUpperCase()}</Text>
            </View>
            <Text style={styles.zoneName}>{z.zone.name}</Text>
            <Text style={styles.metrics}>
              Peak {z.maxInletTempC.toFixed(1)}°C  ·  Setpoint {z.currentSetpointC.toFixed(1)}°C
            </Text>
            {z.fanHealth ? (
              <Text style={styles.recReason}>Fan health: {z.fanHealth.statusLabel} — {z.fanHealth.summaryText}</Text>
            ) : null}
            <Text style={styles.recTitle}>{z.recommendation.headline}</Text>
            <Text style={styles.recReason}>{z.recommendation.reason}</Text>
            {z.recommendation.canIncreaseSetpoint === false ? (
              <Text style={styles.lockNote}>Built-in safety rules: setpoint increases automatically blocked</Text>
            ) : null}

            <View style={styles.actions}>
              <TouchableOpacity
                disabled={!z.recommendation.canProceed}
                onPress={() => decide(z.zone.id, 'accept')}
                style={[styles.btnPrimary, !z.recommendation.canProceed && styles.btnDisabled]}
              >
                <Text style={styles.btnPrimaryText}>Accept</Text>
              </TouchableOpacity>
              <TouchableOpacity onPress={() => decide(z.zone.id, 'reject')} style={styles.btnGhost}>
                <Text style={styles.btnGhostText}>Reject</Text>
              </TouchableOpacity>
            </View>
          </View>
        ))}
      </ScrollView>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1, backgroundColor: '#F8FAFC' },
  scroll: { padding: 18, gap: 12 },
  brand: { fontSize: 11, fontWeight: '700', letterSpacing: 1.2, color: '#0779B8' },
  title: { fontSize: 22, fontWeight: '700', color: '#0E1014', marginBottom: 4 },
  error: { padding: 12, borderRadius: 10, backgroundColor: '#FEE2E2', color: '#991B1B', fontSize: 12 },
  card: { backgroundColor: '#FFFFFF', borderRadius: 16, padding: 16, borderWidth: 1, borderColor: '#E2E8F0' },
  cardAlert: { backgroundColor: '#FEF2F2', borderColor: '#FCA5A5' },
  row: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center' },
  unit: { fontSize: 16, fontWeight: '700', color: '#1E3A4A' },
  badge: { fontSize: 11, fontWeight: '700', color: '#1E3A4A', backgroundColor: '#E8F1F6', paddingHorizontal: 8, paddingVertical: 3, borderRadius: 99 },
  zoneName: { fontSize: 13, color: '#5D6272', marginTop: 2 },
  metrics: { fontSize: 13, fontWeight: '600', color: '#0E1014', marginTop: 8 },
  recTitle: { fontSize: 14, fontWeight: '700', color: '#0E1014', marginTop: 10 },
  recReason: { fontSize: 12, color: '#5D6272', marginTop: 3, lineHeight: 17 },
  lockNote: { fontSize: 11, fontWeight: '700', color: '#991B1B', marginTop: 6 },
  triageRow: { fontSize: 12, color: '#1E293B', marginTop: 6, lineHeight: 17 },
  actions: { flexDirection: 'row', gap: 8, marginTop: 12 },
  btnPrimary: { flex: 1, backgroundColor: '#12242E', paddingVertical: 10, borderRadius: 10, alignItems: 'center' },
  btnRestore: { backgroundColor: '#15803D' },
  btnDisabled: { backgroundColor: '#CBD5E1' },
  btnPrimaryText: { color: '#FFFFFF', fontWeight: '700', fontSize: 13 },
  btnGhost: { flex: 1, borderWidth: 1, borderColor: '#E2E8F0', paddingVertical: 10, borderRadius: 10, alignItems: 'center' },
  btnGhostText: { color: '#1E3A4A', fontWeight: '700', fontSize: 13 },
});
