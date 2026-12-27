import { PersonField } from "@/src/components/person-field";
import { useState } from "react";
import { Text, View } from "react-native";
import { KeyboardAwareScrollView } from "react-native-keyboard-controller";
import { useLocalSearchParams } from "expo-router";
import { CheckCircle, CircleDashed } from "phosphor-react-native";

import { useCached } from "@/src/cache";
import { Screen } from "@/src/components/screen";
import { LoadState, StackHeader, StaleNote } from "@/src/components/stack";
import { toast } from "@/src/components/toast";
import { Button, Chip, Eyebrow, Field } from "@/src/components/ui";
import { fonts } from "@/src/fonts";
import { newEventId, sendOrQueue } from "@/src/outbox";
import { makeStyles, useTheme } from "@/src/theme";
import { statusLabel } from "@/src/format";

function Info({ label, value }: { label: string; value?: string | null }) {
  const s = useStyles();
  return <View style={s.info}><Text style={s.infoLabel}>{label}</Text><Text style={s.infoValue}>{value || "—"}</Text></View>;
}

export default function SwmsDetail() {
  const s = useStyles();
  const { colors } = useTheme();
  const { id } = useLocalSearchParams<{ id: string }>();
  const { data: d, error, loading, stale, refresh, setData } = useCached<any>(`/swms/${id}`);
  const [who, setWho] = useState("");
  const [sig, setSig] = useState("");
  const [busy, setBusy] = useState(false);

  // Same in-person sign-off as the web SWMS: pick the worker, then they type their full name as the signature.
  const sign = async () => {
    if (!who.trim()) { toast.error("Select worker"); return; }
    if (!sig.trim()) { toast.error("Type initials or full name as signature"); return; }
    setBusy(true);
    try {
      const payload = { name: who.trim(), signature_data: sig.trim(), signed_via: "in_person", client_event_id: newEventId() };
      const r = await sendOrQueue("swms_sign", `${who.trim()} signed ${d.reference}`, `/swms/${id}/sign`, payload);
      const now = new Date().toISOString();
      const workers = [...(d.workers || [])];
      const i = workers.findIndex((w: any) => w.name === payload.name);
      if (i >= 0) workers[i] = { ...workers[i], signed: true, signed_at: now, pending: r === "queued" };
      else workers.push({ name: payload.name, signed: true, signed_at: now, pending: r === "queued" });
      setData({ ...d, workers });
      toast.success(r === "sent" ? `${payload.name} signed` : `Saved on this phone. ${payload.name}'s signature sends when signal returns.`);
      setWho(""); setSig("");
      if (r === "sent") refresh();
    } catch (e) {
      toast.error(e instanceof Error ? e.message : "Sign failed");
    } finally { setBusy(false); }
  };

  return (
    <Screen testID="swms-detail-screen">
      <StackHeader eyebrow={d?.reference} title={d ? d.work_activity || d.activity || "SWMS" : "SWMS"} />
      <StaleNote stale={stale} />
      {!d ? <LoadState loading={loading} error={error} onRetry={refresh} /> : (
        <KeyboardAwareScrollView contentContainerStyle={s.main} bottomOffset={24} keyboardShouldPersistTaps="handled">
          <View style={s.grid}>
            <Info label="Status" value={statusLabel(d.status)} />
            <Info label="Site" value={d.site_location} />
            <Info label="Trade" value={d.trade} />
            <Info label="Start date" value={d.start_date ? new Date(d.start_date).toLocaleDateString("en-AU") : null} />
            <Info label="Works manager" value={d.works_manager_name} />
            <Info label="Emergency contact" value={d.emergency_contact} />
          </View>

          <View style={s.section}>
            <Eyebrow tone="warning">Tasks, hazards and controls</Eyebrow>
            {(d.rows || []).length === 0 ? <Text style={s.sub}>No task steps recorded yet.</Text> : d.rows.map((r: any, i: number) => (
              <View key={r.row_id || i} style={s.card} testID={`swms-step-${i}`}>
                <Text style={s.step}>{i + 1}. {r.task}</Text>
                {(r.hazards || []).length > 0 && <Text style={s.sub}><Text style={s.strong}>Hazards: </Text>{r.hazards.join(", ")}</Text>}
                {(r.controls || []).map((c: any, j: number) => <Text key={j} style={s.sub}>• {c.level ? `${String(c.level).replace(/_/g, " ")}: ` : ""}{c.text}</Text>)}
                {r.responsible ? <Text style={s.sub}><Text style={s.strong}>Responsible: </Text>{r.responsible}</Text> : null}
              </View>
            ))}
          </View>

          {[["PPE", d.ppe], ["Plant", d.plant], ["Training", d.training]].map(([l, v]: any) => (v || []).length > 0 && (
            <View key={l} style={s.section}><Eyebrow>{l}</Eyebrow><Text style={s.sub}>{v.map((x: any) => (typeof x === "string" ? x : x.name || x.label)).join(", ")}</Text></View>
          ))}

          <View style={s.section} testID="swms-workers">
            <Eyebrow tone="warning">Worker sign-off</Eyebrow>
            {(d.workers || []).map((w: any, i: number) => (
              <View key={`${w.name}-${i}`} style={s.worker} testID={`swms-worker-${i}`}>
                {w.signed ? <CheckCircle size={20} weight="fill" color={colors.success} /> : <CircleDashed size={20} color={colors.onSurfaceSecondary} />}
                <Text style={s.workerName}>{w.name}</Text>
                <Text style={s.sub}>{w.pending ? "Waiting for signal" : w.signed ? `Signed ${new Date(w.signed_at).toLocaleDateString("en-AU")}` : "Not signed"}</Text>
              </View>
            ))}
          </View>

          <View style={s.signBox} testID="swms-sign-form">
            <Text style={s.signTitle}>Sign in person</Text>
            <View style={s.chips}>{(d.workers || []).filter((w: any) => !w.signed).map((w: any) => <Chip key={w.name} label={w.name} active={who === w.name} onPress={() => setWho(w.name)} testID={`swms-pick-${w.name}`} />)}</View>
            <PersonField label="Worker" required value={who} onChange={setWho} testID="swms-sign-worker" />
            <Field label="Signature" required value={sig} onChangeText={setSig} placeholder="Type initials or full name" testID="swms-sign-text" />
            <Text style={s.sub}>By signing, the worker confirms they have read and understood this SWMS.</Text>
            <Button title="Submit Signature" onPress={sign} loading={busy} testID="swms-sign-submit" />
          </View>
        </KeyboardAwareScrollView>
      )}
    </Screen>
  );
}

const useStyles = makeStyles((c) => ({
  main: { padding: 16, gap: 24, paddingBottom: 48 },
  grid: { flexDirection: "row", flexWrap: "wrap", gap: 8 },
  info: { width: "48%", borderWidth: 1, borderColor: c.border, borderRadius: 10, padding: 12 },
  infoLabel: { fontFamily: fonts.sansSemi, fontSize: 13, color: c.onSurfaceSecondary },
  infoValue: { fontFamily: fonts.sansBold, fontSize: 15, color: c.onSurface, marginTop: 2 },
  section: { gap: 8 },
  card: { borderWidth: 1, borderColor: c.border, borderRadius: 10, padding: 12, gap: 4 },
  step: { fontFamily: fonts.sansBold, fontSize: 15, color: c.onSurface },
  sub: { fontFamily: fonts.sans, fontSize: 14, color: c.onSurfaceSecondary },
  strong: { fontFamily: fonts.sansBold, color: c.onSurface },
  worker: { flexDirection: "row", alignItems: "center", gap: 8, minHeight: 44, borderBottomWidth: 1, borderColor: c.border },
  workerName: { flex: 1, fontFamily: fonts.sansSemi, fontSize: 15, color: c.onSurface },
  signBox: { borderWidth: 2, borderColor: c.brand200, borderRadius: 10, padding: 16, gap: 12 },
  signTitle: { fontFamily: fonts.display, fontSize: 20, color: c.onSurface },
  chips: { flexDirection: "row", flexWrap: "wrap", gap: 8 },
}));
