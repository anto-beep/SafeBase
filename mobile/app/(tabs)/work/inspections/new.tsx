import { PersonField } from "@/src/components/person-field";
import { useState } from "react";
import { Text, View } from "react-native";
import { KeyboardAwareScrollView } from "react-native-keyboard-controller";
import { useRouter } from "expo-router";

import { useAuth } from "@/src/auth";
import { Screen } from "@/src/components/screen";
import { StackHeader } from "@/src/components/stack";
import { toast } from "@/src/components/toast";
import { Button, Chip, Field, Label } from "@/src/components/ui";
import { fonts } from "@/src/fonts";
import { auToIsoDate, todayAu } from "@/src/format";
import { newEventId, sendOrQueue } from "@/src/outbox";
import { makeStyles } from "@/src/theme";

// Same templates, fields and required rules as the web Inspections page.
const TEMPLATES = ["Site Safety, General Construction", "Pre-Start Vehicle Check", "Pre-Start EWP / Boom Lift Check", "Electrical Installation Inspection", "Plumbing Work Inspection",
  "Working at Heights Setup Check", "Confined Space Pre-Entry Check", "Scaffold Inspection", "Emergency Equipment Check", "Office / Workshop Safety"];
const STATUS = [["scheduled", "Scheduled"], ["passed", "Passed"], ["failed", "Failed"], ["in_progress", "In progress"]];

export default function NewInspection() {
  const s = useStyles();
  const router = useRouter();
  const { user } = useAuth();
  const blank = { template_name: "", site: "", conducted_by: user?.name || "", conducted_at: todayAu(), score: "", status: "scheduled", fail_count: "", notes: "" };
  const [f, setF] = useState(blank);
  const [busy, setBusy] = useState(false);
  const set = (k: string, v: string) => setF((x) => ({ ...x, [k]: v }));

  const save = async () => {
    const labels: Record<string, string> = { template_name: "Template", site: "Site", conducted_by: "Conducted by", conducted_at: "Date", score: "Score (%)", status: "Status", fail_count: "Items failed" };
    const miss = Object.keys(labels).filter((k) => !String((f as any)[k]).trim()).map((k) => labels[k]);
    if (miss.length) { toast.error(`Complete the required fields: ${miss.join(", ")}`); return; }
    const date = auToIsoDate(f.conducted_at);
    if (!date) { toast.error("Date must look like 14/12/2026"); return; }
    const score = Number(f.score), fails = Number(f.fail_count);
    if (!(score >= 0 && score <= 100)) { toast.error("Score (%) must be between 0 and 100"); return; }
    if (!(fails >= 0)) { toast.error("Items failed must be 0 or more"); return; }
    setBusy(true);
    try {
      const payload = { ...f, conducted_at: date, score, fail_count: fails, client_event_id: newEventId() };
      const r = await sendOrQueue("inspection", `Inspection: ${f.template_name}`, "/safety/inspections", payload);
      toast.success(r === "sent" ? "Inspection submitted" : "Saved on this phone. It sends when signal returns.");
      router.back();
    } catch (e) { toast.error(e instanceof Error ? e.message : "Not saved"); } finally { setBusy(false); }
  };

  return (
    <Screen testID="inspection-screen">
      <StackHeader eyebrow="Inspections" title="New inspection" />
      <KeyboardAwareScrollView contentContainerStyle={s.main} bottomOffset={24} keyboardShouldPersistTaps="handled">
        <View style={s.gap8}><Label required>Template</Label>
          <View style={s.chips}>{TEMPLATES.map((t) => <Chip key={t} label={t} active={f.template_name === t} onPress={() => set("template_name", t)} testID={`insp-template-${TEMPLATES.indexOf(t)}`} />)}</View>
        </View>
        <Field label="Site" required value={f.site} onChangeText={(v) => set("site", v)} testID="insp-site" />
        <PersonField label="Conducted by" required value={f.conducted_by} onChange={(v) => set("conducted_by", v)} testID="insp-conducted-by" />
        <Field label="Date" required value={f.conducted_at} onChangeText={(v) => set("conducted_at", v)} placeholder="DD/MM/YYYY" testID="insp-date" />
        <Field label="Score (%)" required value={f.score} onChangeText={(v) => set("score", v.replace(/[^0-9]/g, ""))} keyboardType="number-pad" testID="insp-score" />
        <View style={s.gap8}><Label required>Status</Label>
          <View style={s.chips}>{STATUS.map(([v, l]) => <Chip key={v} label={l} active={f.status === v} onPress={() => set("status", v)} testID={`insp-status-${v}`} />)}</View>
        </View>
        <Field label="Items failed" required value={f.fail_count} onChangeText={(v) => set("fail_count", v.replace(/[^0-9]/g, ""))} keyboardType="number-pad" testID="insp-fails" />
        <Field label="Notes" multiline value={f.notes} onChangeText={(v) => set("notes", v)} testID="insp-notes" />
        <Text style={s.sub}>With no signal, the inspection is saved on this phone and sent later.</Text>
        <Button title="Submit Inspection" onPress={save} loading={busy} testID="insp-save" />
      </KeyboardAwareScrollView>
    </Screen>
  );
}

const useStyles = makeStyles((c) => ({
  main: { padding: 16, gap: 16, paddingBottom: 48 },
  gap8: { gap: 8 },
  chips: { flexDirection: "row", flexWrap: "wrap", gap: 8 },
  sub: { fontFamily: fonts.sans, fontSize: 14, color: c.onSurfaceSecondary },
}));
