import { useCallback, useEffect, useState } from "react";
import { Image, Pressable, Text, View } from "react-native";
import { KeyboardAwareScrollView } from "react-native-keyboard-controller";
import * as ImagePicker from "expo-image-picker";
import { Camera, ImageSquare, Trash, X } from "phosphor-react-native";

import { useNetInfo } from "@react-native-community/netinfo";
import { api } from "@/src/api";
import { WebScreen } from "@/src/components/web-screen";
import { Screen } from "@/src/components/screen";
import { toast } from "@/src/components/toast";
import { Button, Chip, Eyebrow, Field, Label } from "@/src/components/ui";
import { SelectField } from "@/src/components/select-field";
import { BODY_LOCATIONS, MECHANISMS, STATES } from "@/src/field-options";
import { fonts } from "@/src/fonts";
import { newEventId, sendOrQueue, useOutbox } from "@/src/outbox";
import { ensurePhotoPermission } from "@/src/permissions";
import { makeStyles, useTheme } from "@/src/theme";
import { storage } from "@/src/utils/storage";

// Same options and wording as the web Log incident form.
const SEV = [
  { v: "near_miss", l: "Near miss" }, { v: "minor", l: "Minor" }, { v: "moderate", l: "Moderate" },
  { v: "serious", l: "Serious" }, { v: "critical", l: "Critical" },
];
const TYPES = ["injury", "near_miss", "property_damage", "environmental"];
const SITES_KEY = "sb_cache_sites";
const REPORT_PATH = "/dashboard/incidents/new";

const pad = (n: number) => String(n).padStart(2, "0");
const nowAu = () => { const d = new Date(); return `${pad(d.getDate())}/${pad(d.getMonth() + 1)}/${d.getFullYear()} ${pad(d.getHours())}:${pad(d.getMinutes())}`; };
// DD/MM/YYYY HH:mm -> YYYY-MM-DDTHH:mm (the value the web form sends)
const toIso = (v: string) => {
  const m = v.trim().match(/^(\d{1,2})\/(\d{1,2})\/(\d{4})\s+(\d{1,2}):(\d{2})$/);
  if (!m) return null;
  const [, d, mo, y, h, mi] = m.map(Number);
  if (mo < 1 || mo > 12 || d < 1 || d > 31 || h > 23 || mi > 59) return null;
  return `${y}-${pad(mo)}-${pad(d)}T${pad(h)}:${pad(mi)}`;
};

const blank = () => ({ title: "", description: "", severity: "near_miss", incident_type: "near_miss", location: "", site: "", site_id: "", occurred_at: nowAu(), corrective_actions: "", state: "", mechanism: "", body_location: "" });

// Report opens the same new-incident form as Incidents on the web. With no signal, the phone form saves it until signal returns.
export default function ReportTab() {
  const net = useNetInfo();
  if (net.isConnected === false || net.isInternetReachable === false) return <OfflineIncident />;
  return (
    <Screen testID="report-screen">
      <WebScreen path={REPORT_PATH} testID="report-web" tab="report" home />
    </Screen>
  );
}

function OfflineIncident() {
  const s = useStyles();
  const { colors } = useTheme();
  const { items, remove, flush } = useOutbox();
  const [form, setForm] = useState(blank());
  const [photos, setPhotos] = useState<string[]>([]);
  const [sites, setSites] = useState<{ site_id: string; name: string }[]>([]);
  const [fill, setFill] = useState<{ fields: any; gaps: any[] }>({ fields: {}, gaps: [] });
  const [saving, setSaving] = useState(false);
  const set = (k: string, v: string) => setForm((f) => ({ ...f, [k]: v }));

  const autofill = useCallback((site_id?: string) => {
    api(`/autofill?form=incident${site_id ? `&site_id=${encodeURIComponent(site_id)}` : ""}`).then((r: any) => {
      setFill(r);
      const f = r.fields || {};
      setForm((cur) => ({ ...cur, site_id: f.site_id?.value || site_id || "", site: f.site_name?.value || cur.site, location: cur.location || f.location?.value || "" }));
    }).catch(() => {});
  }, []);

  useEffect(() => {
    api("/sites").then((r) => { setSites(r); storage.setItem(SITES_KEY, JSON.stringify(r)); })
      .catch(async () => { const c = await storage.getItem(SITES_KEY, null); if (c) setSites(JSON.parse(String(c))); });
    autofill();
  }, [autofill]);

  const addPhoto = async (kind: "camera" | "library") => {
    if (!(await ensurePhotoPermission(kind))) return;
    const opts: ImagePicker.ImagePickerOptions = { mediaTypes: ["images"], quality: 0.4, base64: true, allowsMultipleSelection: kind === "library" };
    const res = kind === "camera" ? await ImagePicker.launchCameraAsync(opts) : await ImagePicker.launchImageLibraryAsync(opts);
    if (res.canceled) return;
    const urls = res.assets.filter((a) => a.base64).map((a) => `data:${a.mimeType || "image/jpeg"};base64,${a.base64}`);
    setPhotos((p) => [...p, ...urls]);
  };

  const submit = async () => {
    if (!form.title.trim()) { toast.error("Title is required"); return; }
    if (!form.description.trim()) { toast.error("Description is required"); return; }
    if (!form.state) { toast.error("Choose the state or territory"); return; }
    if (form.incident_type === "injury" && (!form.mechanism || !form.body_location)) { toast.error("Choose the mechanism of injury and body location"); return; }
    const occurred = toIso(form.occurred_at);
    if (!occurred) { toast.error("When occurred must be a date and time like 14/12/2026 09:30"); return; }
    setSaving(true);
    try {
      const payload = { ...form, site_id: form.site_id || undefined, occurred_at: occurred, photos, client_event_id: newEventId() };
      const r = await sendOrQueue("incident", form.title.trim(), "/incidents", payload);
      toast.success(r === "sent" ? "Incident logged" : "Saved on this phone. It sends when signal returns.");
      setForm(blank()); setPhotos([]);
    } catch (e) {
      toast.error(e instanceof Error ? e.message : "Failed");
    } finally { setSaving(false); }
  };

  const queued = items.filter((i) => i.kind === "incident" || i.error);

  return (
    <Screen testID="log-incident-screen">
      <KeyboardAwareScrollView contentContainerStyle={s.main} keyboardShouldPersistTaps="handled" bottomOffset={24}>
        <View style={s.head}>
          <Eyebrow>Incidents & near-miss</Eyebrow>
          <Text style={s.h1}>Log incident</Text>
          <Text style={s.lead}>You are offline. Save the incident on this phone and it sends to Incidents when signal returns.</Text>
        </View>

        {queued.length > 0 && (
          <View style={s.queue} testID="outbox-list">
            <Eyebrow tone="warning">Saved on this phone</Eyebrow>
            {queued.map((q) => (
              <View key={q.id} style={s.queueRow} testID={`outbox-item-${q.id}`}>
                <View style={s.flex}>
                  <Text style={s.queueTitle} numberOfLines={1}>{q.title}</Text>
                  <Text style={[s.queueSub, q.error && s.errText]}>{q.error ? `Not accepted: ${q.error}` : `Waiting for signal · ${new Date(q.created_at).toLocaleString("en-AU")}`}</Text>
                </View>
                {q.error && <Pressable onPress={() => remove(q.id)} style={s.iconBtn} testID={`outbox-remove-${q.id}`} accessibilityLabel="Discard"><Trash size={18} color={colors.error} /></Pressable>}
              </View>
            ))}
            <Button variant="outline" title="Send now" onPress={flush} testID="outbox-send-now" />
          </View>
        )}

        <Field label="Title" required value={form.title} onChangeText={(v) => set("title", v)} placeholder="Short summary" testID="inc-title" />
        <View style={s.gap8}><Label>Severity</Label>
          <View style={s.chips}>{SEV.map((x) => <Chip key={x.v} label={x.l} active={form.severity === x.v} onPress={() => set("severity", x.v)} testID={`inc-sev-${x.v}`} />)}</View>
        </View>
        <View style={s.gap8}><Label>Type</Label>
          <View style={s.chips}>{TYPES.map((t) => <Chip key={t} label={t.replace(/_/g, " ")} active={form.incident_type === t} onPress={() => set("incident_type", t)} testID={`inc-type-${t}`} />)}</View>
        </View>
        <View style={s.gap8}><Label>Site</Label>
          <View style={s.chips}>
            <Chip label="No site" active={!form.site_id} onPress={() => setForm((f) => ({ ...f, site_id: "", site: "", location: "" }))} testID="inc-site-none" />
            {sites.map((x) => <Chip key={x.site_id} label={x.name} active={form.site_id === x.site_id} testID={`inc-site-${x.site_id}`}
              onPress={() => { setForm((f) => ({ ...f, site_id: x.site_id, site: x.name, location: "" })); autofill(x.site_id); }} />)}
          </View>
          {fill.fields?.site_id && <Text style={s.src} testID="autofill-src-site_id">Filled {fill.fields.site_id.source}. You can change it.</Text>}
        </View>
        <SelectField label="State or territory" required value={form.state} options={STATES} onChange={(v) => set("state", v)} testID="inc-state" />
        {form.incident_type === "injury" && <>
          <SelectField label="Mechanism of injury" required value={form.mechanism} options={MECHANISMS} onChange={(v) => set("mechanism", v)} testID="inc-mechanism" />
          <SelectField label="Body location" required value={form.body_location} options={BODY_LOCATIONS} onChange={(v) => set("body_location", v)} testID="inc-body-location" />
        </>}
        <Field label="Location" value={form.location} onChangeText={(v) => set("location", v)} testID="inc-loc" />
        <Field label="When occurred" required value={form.occurred_at} onChangeText={(v) => set("occurred_at", v)} placeholder="DD/MM/YYYY HH:mm" testID="inc-date" keyboardType="numbers-and-punctuation" />

        {(fill.fields?.reported_by || fill.gaps?.length > 0) && (
          <View style={s.panel} testID="autofill-panel">
            {fill.fields?.reported_by && <Text style={s.panelText}>Reported by {fill.fields.reported_by.value} ({fill.fields.reported_by.source}).{fill.fields.site_manager ? ` Site manager ${fill.fields.site_manager.value}.` : ""}</Text>}
            {fill.gaps?.map((g: any) => <Text key={g.field} style={[s.panelText, s.warnText]} testID={`autofill-gap-${g.field}`}>{g.message}. Fix it once and every form fills it.</Text>)}
            <Text style={s.panelText}>Signatures, witness accounts, risk ratings and approvals are never filled for you.</Text>
          </View>
        )}

        <Field label="Description" required multiline value={form.description} onChangeText={(v) => set("description", v)} testID="inc-desc" />
        <Field label="Corrective action" multiline value={form.corrective_actions} onChangeText={(v) => set("corrective_actions", v)} testID="inc-action" />

        <View style={s.gap8}>
          <Label>Photos</Label>
          <View style={s.photoBtns}>
            <Pressable style={s.photoBtn} onPress={() => addPhoto("camera")} testID="inc-photo-camera"><Camera size={20} color={colors.onSurface} /><Text style={s.photoBtnText}>Take photo</Text></Pressable>
            <Pressable style={s.photoBtn} onPress={() => addPhoto("library")} testID="inc-photo-library"><ImageSquare size={20} color={colors.onSurface} /><Text style={s.photoBtnText}>Add photos</Text></Pressable>
          </View>
          {photos.length > 0 && (
            <View style={s.grid} testID="inc-photo-grid">
              {photos.map((p, i) => (
                <View key={i} style={s.thumbWrap}>
                  <Image source={{ uri: p }} style={s.thumb} />
                  <Pressable style={s.thumbX} onPress={() => setPhotos((ps) => ps.filter((_, j) => j !== i))} testID={`inc-photo-remove-${i}`} hitSlop={8}><X size={14} color={colors.onSurfaceInverse} weight="bold" /></Pressable>
                </View>
              ))}
            </View>
          )}
        </View>

        <Button title="Submit Incident" onPress={submit} loading={saving} testID="inc-submit" />
      </KeyboardAwareScrollView>
    </Screen>
  );
}

const useStyles = makeStyles((c) => ({
  main: { padding: 16, paddingBottom: 48, gap: 16 },
  head: { paddingBottom: 16, borderBottomWidth: 1, borderColor: c.border, gap: 4 },
  h1: { fontFamily: fonts.display, fontSize: 32, lineHeight: 38, color: c.onSurface, letterSpacing: -0.6 },
  lead: { fontFamily: fonts.sans, fontSize: 15, color: c.onSurfaceSecondary },
  gap8: { gap: 8 },
  flex: { flex: 1 },
  chips: { flexDirection: "row", flexWrap: "wrap", gap: 8 },
  src: { fontFamily: fonts.sans, fontSize: 14, color: c.muted },
  panel: { backgroundColor: c.surfaceTertiary, borderRadius: 10, paddingHorizontal: 12, paddingVertical: 10, gap: 4 },
  panelText: { fontFamily: fonts.sans, fontSize: 14, color: c.onSurfaceSecondary },
  warnText: { color: c.warning },
  photoBtns: { flexDirection: "row", gap: 8 },
  photoBtn: { flex: 1, minHeight: 48, flexDirection: "row", alignItems: "center", gap: 8, borderWidth: 1, borderColor: c.borderStrong, paddingHorizontal: 12 },
  photoBtnText: { fontFamily: fonts.sansSemi, fontSize: 15, color: c.onSurface },
  grid: { flexDirection: "row", flexWrap: "wrap", gap: 8 },
  thumbWrap: { width: "23%", aspectRatio: 1 },
  thumb: { width: "100%", height: "100%", borderWidth: 1, borderColor: c.border },
  thumbX: { position: "absolute", top: 4, right: 4, width: 24, height: 24, borderRadius: 12, backgroundColor: c.surfaceInverse, alignItems: "center", justifyContent: "center" },
  queue: { borderWidth: 1, borderColor: c.warning, backgroundColor: c.warningTint, padding: 12, gap: 8, borderRadius: 10 },
  queueRow: { flexDirection: "row", alignItems: "center", gap: 8, borderBottomWidth: 1, borderColor: c.border, paddingBottom: 8 },
  queueTitle: { fontFamily: fonts.sansBold, fontSize: 14, color: c.onSurface },
  queueSub: { fontFamily: fonts.sans, fontSize: 14, color: c.onSurfaceSecondary },
  errText: { color: c.error },
  iconBtn: { width: 44, height: 44, alignItems: "center", justifyContent: "center" },
}));
