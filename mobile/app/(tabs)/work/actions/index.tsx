import { useState } from "react";
import { Alert, FlatList, Platform, Pressable, Text, View } from "react-native";
import { KeyboardAwareScrollView } from "react-native-keyboard-controller";
import { CaretRight } from "phosphor-react-native";

import { api } from "@/src/api";
import { useCached } from "@/src/cache";
import { Screen } from "@/src/components/screen";
import { Empty, LoadState, StackHeader, StaleNote } from "@/src/components/stack";
import { toast } from "@/src/components/toast";
import { Button, Chip, Field, Label } from "@/src/components/ui";
import { fonts } from "@/src/fonts";
import { auDate, auToIsoDate, statusLabel } from "@/src/format";
import { newEventId, sendOrQueue } from "@/src/outbox";
import { makeStyles } from "@/src/theme";

const PRIORITY = ["low", "medium", "high", "critical"];
const FILTERS = [["open", "Open"], ["overdue", "Overdue"], ["closed", "Closed"], ["all", "All"]];
const isOpen = (c: any) => c.status !== "closed" && c.status !== "archived";
const isOverdue = (c: any) => isOpen(c) && c.due_date && new Date(c.due_date) < new Date();
const toAu = (iso?: string) => (iso ? auDate(iso.slice(0, 10)) : "");

function Edit({ item, onDone, onCancel }: { item: any; onDone: (patch: any, queued: boolean) => void; onCancel: () => void }) {
  const s = useStyles();
  const [f, setF] = useState({ description: item.description || "", priority: item.priority || "medium", status: item.status || "open", due: toAu(item.due_date), label: item.linked_entity_label || "" });
  const [notes, setNotes] = useState("");
  const [busy, setBusy] = useState(false);

  const save = async () => {
    const missing = [!f.description.trim() && "Description", !f.due.trim() && "Due date", !f.label.trim() && "Linked entity label"].filter(Boolean);
    if (missing.length) { toast.error(`Complete the required fields: ${missing.join(", ")}`); return; }
    const due = auToIsoDate(f.due);
    if (!due) { toast.error("Due date must look like 14/12/2026"); return; }
    setBusy(true);
    try {
      const body = { description: f.description.trim(), priority: f.priority, status: f.status, due_date: due, linked_entity_label: f.label.trim() };
      const r = await sendOrQueue("capa_update", `Action: ${body.description.slice(0, 40)}`, `/capa/${item.capa_id}`, { ...body, client_event_id: newEventId() }, "PATCH");
      toast.success(r === "sent" ? "Action updated" : "Saved on this phone. It sends when signal returns.");
      onDone(body, r === "queued");
    } catch (e) { toast.error(e instanceof Error ? e.message : "Not saved"); } finally { setBusy(false); }
  };

  const close = async () => {
    setBusy(true);
    try {
      const r = await sendOrQueue("capa_close", `Close action: ${item.description.slice(0, 40)}`, `/capa/${item.capa_id}/close`, { closure_notes: notes, client_event_id: newEventId() });
      toast.success(r === "sent" ? "CAPA closed" : "Saved on this phone. It sends when signal returns.");
      onDone({ status: "closed", closure_notes: notes }, r === "queued");
    } catch (e) { toast.error(e instanceof Error ? e.message : "Could not close CAPA"); } finally { setBusy(false); }
  };

  const remove = () => {
    const go = () => api(`/capa/${item.capa_id}`, { method: "DELETE" }).then(() => { toast.success("Action deleted"); onDone({ status: "archived" }, false); }).catch((e) => toast.error(e.message || "Not deleted"));
    if (Platform.OS === "web") { if (window.confirm("Delete this action?")) go(); return; }
    Alert.alert("Delete this action?", "It is removed from the register.", [{ text: "Cancel", style: "cancel" }, { text: "Delete", style: "destructive", onPress: go }]);
  };

  return (
    <KeyboardAwareScrollView contentContainerStyle={s.main} bottomOffset={24} keyboardShouldPersistTaps="handled" testID="capa-edit-form">
      <Text style={s.h2}>Edit Action</Text>
      <Field label="Description" required multiline value={f.description} onChangeText={(v) => setF({ ...f, description: v })} testID="capa-edit-desc" />
      <View style={s.gap8}><Label>Priority</Label><View style={s.chips}>{PRIORITY.map((p) => <Chip key={p} label={statusLabel(p)} active={f.priority === p} onPress={() => setF({ ...f, priority: p })} testID={`capa-priority-${p}`} />)}</View></View>
      <View style={s.gap8}><Label>Status</Label><View style={s.chips}>{["open", "in_progress"].map((p) => <Chip key={p} label={statusLabel(p)} active={f.status === p} onPress={() => setF({ ...f, status: p })} testID={`capa-status-${p}`} />)}</View></View>
      <Field label="Due date" required value={f.due} onChangeText={(v) => setF({ ...f, due: v })} placeholder="DD/MM/YYYY" testID="capa-edit-due" />
      <Field label="Linked entity label" required value={f.label} onChangeText={(v) => setF({ ...f, label: v })} placeholder="e.g. 'Risk #12, Working at heights'" testID="capa-edit-label" />
      <View style={s.btns}>
        <Button variant="outline" title="Cancel" onPress={onCancel} style={s.flex} testID="capa-edit-cancel" />
        <Button title="Save Changes" onPress={save} loading={busy} style={s.flex} testID="capa-edit-save" />
      </View>
      {isOpen(item) && (
        <View style={s.closeBox}>
          <Text style={s.h3}>Close CAPA</Text>
          <Field label="Closure notes" multiline value={notes} onChangeText={setNotes} placeholder="Evidence / how it was resolved" testID="capa-close-notes" />
          <Button title="Submit Close Out" onPress={close} loading={busy} testID="capa-close-submit" style={s.green} />
        </View>
      )}
      <Button variant="ghost" title="Delete action" onPress={remove} testID="capa-delete" />
    </KeyboardAwareScrollView>
  );
}

export default function Actions() {
  const s = useStyles();
  const { data, error, loading, stale, refresh, setData } = useCached<any[]>("/capa");
  const [filter, setFilter] = useState("open");
  const [active, setActive] = useState<any>(null);
  const rows = (data || []).filter((c) => c.status !== "archived" && (filter === "all" || (filter === "open" ? isOpen(c) : filter === "overdue" ? isOverdue(c) : c.status === "closed")));
  return (
    <Screen testID="capa-screen">
      <StackHeader eyebrow="Risk management" title="Actions" />
      <StaleNote stale={stale} />
      {active ? (
        <Edit item={active} onCancel={() => setActive(null)} onDone={(patch, queued) => {
          setData((data || []).map((c) => (c.capa_id === active.capa_id ? { ...c, ...patch, pending: queued } : c)));
          setActive(null);
          if (!queued) refresh();
        }} />
      ) : !data ? <LoadState loading={loading} error={error} onRetry={refresh} /> : (
        <FlatList data={rows} keyExtractor={(c) => c.capa_id} contentContainerStyle={s.main} onRefresh={refresh} refreshing={loading}
          ListHeaderComponent={<View style={s.chips}>{FILTERS.map(([v, l]) => <Chip key={v} label={l} active={filter === v} onPress={() => setFilter(v)} testID={`capa-filter-${v}`} />)}</View>}
          ListEmptyComponent={<Empty text="No actions here." testID="capa-empty" />}
          renderItem={({ item: c }) => (
            <Pressable style={({ pressed }) => [s.row, isOverdue(c) && s.overdue, pressed && s.pressed]} onPress={() => setActive(c)} testID={`capa-row-${c.capa_id}`}>
              <View style={s.flex}>
                <Text style={s.title} numberOfLines={2}>{c.description || c.title}</Text>
                <Text style={s.sub}>{statusLabel(c.status)} · {c.priority} · Due {c.due_date ? auDate(c.due_date.slice(0, 10)) : "—"}{c.pending ? " · waiting for signal" : ""}</Text>
                {c.linked_entity_label ? <Text style={s.sub} numberOfLines={1}>{c.linked_entity_label}</Text> : null}
              </View>
              <CaretRight size={18} color="#2C3748" />
            </Pressable>
          )} />
      )}
    </Screen>
  );
}

const useStyles = makeStyles((c) => ({
  main: { padding: 16, gap: 12, paddingBottom: 48 },
  h2: { fontFamily: fonts.display, fontSize: 24, color: c.onSurface },
  h3: { fontFamily: fonts.display, fontSize: 20, color: c.onSurface },
  gap8: { gap: 8 },
  chips: { flexDirection: "row", flexWrap: "wrap", gap: 8 },
  btns: { flexDirection: "row", gap: 8 },
  flex: { flex: 1 },
  row: { flexDirection: "row", alignItems: "center", gap: 12, borderWidth: 1, borderColor: c.border, borderRadius: 10, padding: 14 },
  overdue: { borderColor: c.error, backgroundColor: c.errorTint },
  pressed: { backgroundColor: c.surfaceTertiary },
  title: { fontFamily: fonts.sansBold, fontSize: 15, color: c.onSurface },
  sub: { fontFamily: fonts.sans, fontSize: 14, color: c.onSurfaceSecondary, marginTop: 2 },
  closeBox: { borderWidth: 1, borderColor: c.success, borderRadius: 12, padding: 16, gap: 12, backgroundColor: c.successTint },
  green: { backgroundColor: "#059669" },
}));
