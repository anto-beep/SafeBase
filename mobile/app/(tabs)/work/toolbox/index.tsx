import { PersonField } from "@/src/components/person-field";
import { useState } from "react";
import { FlatList, Pressable, Text, View } from "react-native";
import { KeyboardAwareScrollView } from "react-native-keyboard-controller";
import { CheckCircle, CheckSquare, Square, ChatCircleText } from "phosphor-react-native";

import { useAuth } from "@/src/auth";
import { useCached } from "@/src/cache";
import { Screen } from "@/src/components/screen";
import { Empty, LoadState, StackHeader, StaleNote } from "@/src/components/stack";
import { toast } from "@/src/components/toast";
import { Button, Field, Label } from "@/src/components/ui";
import { fonts } from "@/src/fonts";
import { newEventId, sendOrQueue } from "@/src/outbox";
import { makeStyles, useTheme } from "@/src/theme";

// Same conduct flow as the web Toolbox talks page: pick attendees, add notes, sign off. Works with no signal.
function Conduct({ item, onDone, onCancel }: { item: any; onDone: (queued: boolean) => void; onCancel: () => void }) {
  const s = useStyles();
  const { colors } = useTheme();
  const { user } = useAuth();
  const { data: workers, error, loading, refresh } = useCached<any[]>("/workers");
  const [sel, setSel] = useState<Set<string>>(new Set());
  const [notes, setNotes] = useState("");
  const [signed, setSigned] = useState("");
  const [busy, setBusy] = useState(false);
  const list = workers || [];
  const toggle = (id: string) => setSel((p) => { const n = new Set(p); if (n.has(id)) n.delete(id); else n.add(id); return n; });

  const submit = async () => {
    if (sel.size === 0) { toast.error("Select at least one attendee"); return; }
    if (!signed.trim()) { toast.error("Sign-off name required"); return; }
    setBusy(true);
    try {
      const attendees = list.filter((w) => sel.has(w.worker_id)).map((w) => ({ worker_id: w.worker_id, name: w.name }));
      const payload = { attendees, signed_off_by: signed.trim(), notes, conducted_at: new Date().toISOString(), client_event_id: newEventId() };
      const r = await sendOrQueue("toolbox", `Toolbox talk: ${item.topic}`, `/toolbox-talks/${item.item_id}/conduct`, payload);
      toast.success(r === "sent" ? `${attendees.length} worker(s) briefed, competency stamped` : `Saved on this phone. ${attendees.length} attendee(s) send when signal returns.`);
      onDone(r === "queued");
    } catch (e) { toast.error(e instanceof Error ? e.message : "Failed to conduct toolbox"); } finally { setBusy(false); }
  };

  return (
    <KeyboardAwareScrollView contentContainerStyle={s.main} bottomOffset={24} keyboardShouldPersistTaps="handled" testID="conduct-form">
      <Text style={s.h2}>Conduct toolbox talk</Text>
      <Text style={s.sub}>Mark <Text style={s.strong}>{item.topic}</Text> as conducted and stamp each attending worker&apos;s Competency Matrix. Each stamp is valid for 12 months.</Text>
      <View style={s.rowBetween}>
        <Label>Attendees</Label>
        <Pressable onPress={() => setSel(sel.size === list.length ? new Set() : new Set(list.map((w) => w.worker_id)))} hitSlop={10} testID="toggle-all-attendees">
          <Text style={s.link}>{sel.size === list.length && list.length ? "Deselect all" : "Select all"}</Text>
        </Pressable>
      </View>
      {!workers ? <LoadState loading={loading} error={error} onRetry={refresh} /> : list.length === 0 ? <Empty text="No workers found, add workers first." /> : (
        <View style={s.box} testID="attendees-list">
          {list.map((w) => (
            <Pressable key={w.worker_id} style={s.att} onPress={() => toggle(w.worker_id)} testID={`attendee-${w.worker_id}`}>
              {sel.has(w.worker_id) ? <CheckSquare size={24} weight="fill" color={colors.brand} /> : <Square size={24} color={colors.borderStrong} />}
              <View style={s.flex}><Text style={s.strong}>{w.name}</Text><Text style={s.sub}>{w.role}{w.trade ? ` · ${w.trade}` : ""}</Text></View>
            </Pressable>
          ))}
        </View>
      )}
      <Text style={s.sub}>{sel.size}/{list.length} selected</Text>
      <Field label="Notes covered (optional)" multiline value={notes} onChangeText={setNotes} placeholder="Brief summary of what was covered and any worker feedback…" testID="conduct-notes" />
      <PersonField label="Sign-off (safety manager / supervisor)" required value={signed} testID="conduct-signed-off" onChange={(v) => { setSigned(v); const me = list.find((w) => w.email && user?.email && w.email.toLowerCase() === user.email.toLowerCase()); if (me && v === user?.name) setSel((p) => new Set(p).add(me.worker_id)); }} />
      <View style={s.btns}>
        <Button variant="outline" title="Cancel" onPress={onCancel} style={s.flex} testID="conduct-cancel" />
        <Button title={`Submit Talk (${sel.size} attending)`} onPress={submit} loading={busy} style={s.flex} testID="conduct-submit" />
      </View>
    </KeyboardAwareScrollView>
  );
}

export default function Toolbox() {
  const s = useStyles();
  const { colors } = useTheme();
  const { data, error, loading, stale, refresh, setData } = useCached<any[]>("/safety/toolbox_talks");
  const [active, setActive] = useState<any>(null);
  return (
    <Screen testID="toolbox-screen">
      <StackHeader eyebrow="Safety briefings" title="Toolbox talks" />
      <StaleNote stale={stale} />
      {active ? (
        <Conduct item={active} onCancel={() => setActive(null)} onDone={(queued) => {
          setData((data || []).map((t) => (t.item_id === active.item_id ? { ...t, status: "conducted", pending: queued } : t)));
          setActive(null);
          if (!queued) refresh();
        }} />
      ) : !data ? <LoadState loading={loading} error={error} onRetry={refresh} /> : (
        <FlatList data={data} keyExtractor={(t) => t.item_id} contentContainerStyle={s.main} onRefresh={refresh} refreshing={loading}
          ListEmptyComponent={<Empty text="Schedule your first toolbox talk, 5-minute pre-start safety briefing." testID="toolbox-empty" />}
          renderItem={({ item: t }) => (
            <View style={s.card} testID={`toolbox-${t.item_id}`}>
              <View style={s.rowBetween}><ChatCircleText size={18} weight="duotone" color={colors.onSurface} /><Text style={[s.strong, s.flex]}>{t.topic}</Text></View>
              <Text style={s.sub}>{t.scheduled_at ? new Date(t.scheduled_at).toLocaleString("en-AU") : "—"} · {t.site || "—"}</Text>
              {t.status === "conducted"
                ? <View style={s.done} testID={`conducted-${t.item_id}`}><CheckCircle size={16} weight="fill" color={colors.success} /><Text style={s.doneText}>{t.pending ? "Saved on phone, waiting for signal" : `${t.attendees_count || 0} stamped`}</Text></View>
                : <Button variant="outline" title="Conduct" onPress={() => setActive(t)} testID={`conduct-${t.item_id}`} />}
            </View>
          )} />
      )}
    </Screen>
  );
}

const useStyles = makeStyles((c) => ({
  main: { padding: 16, gap: 12, paddingBottom: 48 },
  h2: { fontFamily: fonts.display, fontSize: 24, color: c.onSurface },
  sub: { fontFamily: fonts.sans, fontSize: 14, color: c.onSurfaceSecondary },
  strong: { fontFamily: fonts.sansBold, fontSize: 15, color: c.onSurface },
  link: { fontFamily: fonts.sansSemi, fontSize: 14, color: c.brand700, textDecorationLine: "underline" },
  rowBetween: { flexDirection: "row", alignItems: "center", justifyContent: "space-between", gap: 8 },
  box: { borderWidth: 1, borderColor: c.borderStrong, borderRadius: 10 },
  att: { flexDirection: "row", alignItems: "center", gap: 12, padding: 12, minHeight: 56, borderBottomWidth: 1, borderColor: c.border },
  flex: { flex: 1 },
  btns: { flexDirection: "row", gap: 8 },
  card: { borderWidth: 1, borderColor: c.border, borderRadius: 10, padding: 14, gap: 8 },
  done: { flexDirection: "row", alignItems: "center", gap: 6 },
  doneText: { fontFamily: fonts.sansBold, fontSize: 14, color: c.success },
}));
