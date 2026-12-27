import { PersonField } from "@/src/components/person-field";
import { useState } from "react";
import * as ImagePicker from "expo-image-picker";
import { ensurePhotoPermission } from "@/src/permissions";
import { Image, Pressable, Text, View } from "react-native";
import { KeyboardAwareScrollView } from "react-native-keyboard-controller";
import { useLocalSearchParams } from "expo-router";
import { Camera, Image as ImageIcon, Prohibit } from "phosphor-react-native";

import { useCached } from "@/src/cache";
import { Screen } from "@/src/components/screen";
import { LoadState, StackHeader, StaleNote } from "@/src/components/stack";
import { toast } from "@/src/components/toast";
import { Button, Chip, Eyebrow, Field, Label } from "@/src/components/ui";
import { fonts } from "@/src/fonts";
import { auDate, auToIsoDate, svc } from "@/src/format";
import { newEventId, sendOrQueue } from "@/src/outbox";
import { makeStyles, useTheme } from "@/src/theme";

// Same checks and rules as the web Assets and Plant page.
const CHECKS = ["Guards and covers in place", "Controls and emergency stop work", "No leaks, damage or exposed wiring", "Tyres, brakes and lights (if fitted)", "Warning signs and labels readable"];
const SEVERITY = [["minor", "Minor, can still be used"], ["major", "Major, Do Not Operate"], ["critical", "Critical, Do Not Operate"]];
type Kind = "prestart" | "defect" | "clear" | null;

export default function AssetDetail() {
  const s = useStyles();
  const { colors } = useTheme();
  const { id } = useLocalSearchParams<{ id: string }>();
  const { data, error, loading, stale, refresh } = useCached<any>("/assets");
  const a = data?.assets?.find((x: any) => x.asset_id === id);
  const [kind, setKind] = useState<Kind>(null);
  const [items, setItems] = useState<Record<string, string>>({});
  const [photos, setPhotos] = useState<Record<string, string>>({});
  const addPhoto = async (check: string, src: "camera" | "library") => {
    if (!(await ensurePhotoPermission(src))) return;
    const opts: ImagePicker.ImagePickerOptions = { mediaTypes: ["images"], quality: 0.4, base64: true };
    const res = src === "camera" ? await ImagePicker.launchCameraAsync(opts) : await ImagePicker.launchImageLibraryAsync(opts);
    const asset = !res.canceled && res.assets?.[0];
    if (asset && asset.base64) setPhotos((p) => ({ ...p, [check]: `data:${asset.mimeType || "image/jpeg"};base64,${asset.base64}` }));
  };
  const [f, setF] = useState({ description: "", severity: "", name: "", repair: "", next_service_date: "" });
  const [busy, setBusy] = useState(false);

  const open = (k: Kind) => { setKind(k); setItems({}); setPhotos({}); setF({ description: "", severity: "", name: "", repair: "", next_service_date: "" }); };

  const save = async () => {
    let path = "", payload: any, title = "", okMsg = "";
    if (kind === "prestart") {
      const missing = CHECKS.filter((c) => !items[c]);
      if (missing.length) { toast.error("Answer every check as pass or fail"); return; }
      const failed = CHECKS.filter((c) => items[c] === "fail");
      if (a.locked && !failed.length) { toast.error("This asset is tagged Do Not Operate. A named person must clear the defect before it is used."); return; }
      path = `/assets/${id}/prestart`; payload = { items, photos: Object.fromEntries(Object.entries(photos).filter(([k]) => items[k] === "fail")) }; title = `Pre-start: ${a.name}`; okMsg = failed.length ? "Pre-start failed. The asset is now tagged Do Not Operate." : "Pre-start saved";
    } else if (kind === "defect") {
      const miss = [!f.description.trim() && "Defect description", !f.severity && "Severity"].filter(Boolean);
      if (miss.length) { toast.error(`Complete the required fields: ${miss.join(", ")}`); return; }
      path = `/assets/${id}/defects`; payload = { description: f.description.trim(), severity: f.severity }; title = `Defect: ${a.name}`; okMsg = "Defect recorded";
    } else {
      const iso = f.next_service_date ? auToIsoDate(f.next_service_date) : "";
      const miss = [f.repair.trim().length < 5 && "What was repaired or checked", f.name.trim().length < 2 && "Your full name", a.lock_kind === "service" && !iso && "Next service date"].filter(Boolean);
      if (miss.length) { toast.error(`Complete the required fields: ${miss.join(", ")}`); return; }
      if (f.next_service_date && !iso) { toast.error("Next service date must look like 14/12/2026"); return; }
      path = `/assets/${id}/clear`; payload = { name: f.name.trim(), repair: f.repair.trim(), next_service_date: iso || "" }; title = `Clear tag: ${a.name}`; okMsg = "Tag cleared. The asset is back in service.";
    }
    setBusy(true);
    try {
      const r = await sendOrQueue(kind === "clear" ? "defect" : (kind as any), title, path, { ...payload, client_event_id: newEventId() });
      toast.success(r === "sent" ? okMsg : "Saved on this phone. It sends when signal returns.");
      setKind(null);
      if (r === "sent") refresh();
    } catch (e) {
      toast.error(e instanceof Error ? e.message : "Not saved");
    } finally { setBusy(false); }
  };

  return (
    <Screen testID="asset-detail-screen">
      <StackHeader eyebrow="Assets and Plant" title={a ? a.name : "Asset"} />
      <StaleNote stale={stale} />
      {!a ? <LoadState loading={loading} error={error || (data ? "Asset not found" : null)} onRetry={refresh} /> : (
        <KeyboardAwareScrollView contentContainerStyle={s.main} bottomOffset={24} keyboardShouldPersistTaps="handled">
          {a.locked ? (
            <View style={s.dno} testID="asset-dno-banner">
              <View style={s.dnoHead}><Prohibit size={28} weight="bold" color={colors.onError} /><Text style={s.dnoTitle}>DO NOT OPERATE</Text></View>
              <Text style={s.dnoText}>Tagged {auDate(a.locked_at)}: {a.locked_reason}</Text>
              <Text style={s.dnoText}>Do not use this equipment until a named person clears the tag.</Text>
            </View>
          ) : <View style={s.ok} testID="asset-in-service"><Text style={s.okText}>In Service</Text></View>}

          <View style={s.card}>
            <Text style={s.mono}>{a.asset_number}</Text>
            <Text style={s.sub}>{a.asset_type} · {a.site}</Text>
            <Text style={[s.sub, a.service_days_left != null && a.service_days_left <= 14 && s.amber]} testID="asset-service">Next service {auDate(a.next_service_date)}{svc(a)}</Text>
          </View>

          <View style={s.actions}>
            <Button variant={kind === "prestart" ? "primary" : "outline"} title="Pre-start Check" onPress={() => open("prestart")} testID="asset-prestart" style={s.flex} />
            <Button variant="outline" title="Report Defect" onPress={() => open("defect")} testID="asset-defect" style={s.flex} />
          </View>
          {a.locked && <Button title="Clear Tag" onPress={() => open("clear")} testID="asset-clear" />}

          {kind && (
            <View style={s.form} testID={`asset-action-${kind}`}>
              {kind === "prestart" && CHECKS.map((c, i) => (
                <View key={c} style={s.check}>
                  <Text style={s.checkText}>{c}</Text>
                  <View style={s.pf}>
                    {["pass", "fail"].map((v) => (
                      <Pressable key={v} onPress={() => setItems({ ...items, [c]: v })} testID={`prestart-${i}-${v}`} accessibilityState={{ selected: items[c] === v }}
                        style={[s.pfBtn, items[c] === v && (v === "pass" ? s.pass : s.fail)]}>
                        <Text style={[s.pfText, items[c] === v && s.pfTextOn]}>{v === "pass" ? "Pass" : "Fail"}</Text>
                      </Pressable>
                    ))}
                  </View>
                  {items[c] === "fail" && (
                    <View style={s.photoRow} testID={`prestart-photo-${i}`}>
                      {photos[c] ? <Image source={{ uri: photos[c] }} style={s.thumb} accessibilityLabel={`Photo of ${c}`} /> : <Text style={s.photoHint}>Add a photo so the defect is clear before repair</Text>}
                      <Pressable onPress={() => addPhoto(c, "camera")} style={s.photoBtn} testID={`prestart-photo-camera-${i}`} accessibilityRole="button"><Camera size={18} color={colors.brand700} /><Text style={s.photoBtnText}>{photos[c] ? "Retake" : "Take Photo"}</Text></Pressable>
                      <Pressable onPress={() => addPhoto(c, "library")} style={s.photoBtn} testID={`prestart-photo-library-${i}`} accessibilityRole="button"><ImageIcon size={18} color={colors.brand700} /><Text style={s.photoBtnText}>Gallery</Text></Pressable>
                    </View>
                  )}
                </View>
              ))}
              {kind === "defect" && <>
                <Field label="Defect description" required multiline value={f.description} onChangeText={(v) => setF({ ...f, description: v })} testID="defect-description" />
                <View style={s.gap8}><Label required>Severity</Label>
                  <View style={s.chips}>{SEVERITY.map(([v, l]) => <Chip key={v} label={l} active={f.severity === v} onPress={() => setF({ ...f, severity: v })} testID={`defect-severity-${v}`} />)}</View>
                </View>
              </>}
              {kind === "clear" && <>
                <Field label="What was repaired or checked" required multiline value={f.repair} onChangeText={(v) => setF({ ...f, repair: v })} testID="clear-repair" />
                <PersonField label="Cleared by" required value={f.name} onChange={(v) => setF({ ...f, name: v })} testID="clear-name" />
                <Field label="Next service date" required={a.lock_kind === "service"} value={f.next_service_date} onChangeText={(v) => setF({ ...f, next_service_date: v })} placeholder="DD/MM/YYYY" testID="clear-next-service" />
              </>}
              <View style={s.actions}>
                <Button variant="outline" title="Cancel" onPress={() => setKind(null)} testID="asset-action-cancel" style={s.flex} />
                <Button title="Submit" onPress={save} loading={busy} testID={`asset-action-save-${kind}`} style={s.flex} />
              </View>
            </View>
          )}

          {(a.defects || []).length > 0 && (
            <View style={s.gap8}><Eyebrow>Recent defects</Eyebrow>
              {a.defects.slice(-3).reverse().map((x: any) => <Text key={x.defect_id} style={s.sub}>{auDate(x.reported_at)} · {x.severity} · {x.description} · {x.status === "cleared" ? `cleared by ${x.cleared_by}` : "open"}</Text>)}
            </View>
          )}
        </KeyboardAwareScrollView>
      )}
    </Screen>
  );
}

const useStyles = makeStyles((c) => ({
  main: { padding: 16, gap: 16, paddingBottom: 48 },
  flex: { flex: 1 },
  gap8: { gap: 8 },
  dno: { backgroundColor: "#B91C1C", borderRadius: 12, padding: 16, gap: 6 },
  dnoHead: { flexDirection: "row", alignItems: "center", gap: 10 },
  dnoTitle: { fontFamily: fonts.displayBold, fontSize: 24, color: c.onError },
  dnoText: { fontFamily: fonts.sansSemi, fontSize: 15, color: c.onError },
  ok: { alignSelf: "flex-start", height: 32, paddingHorizontal: 12, borderRadius: 8, borderWidth: 1, borderColor: c.success, justifyContent: "center" },
  okText: { fontFamily: fonts.sansSemi, fontSize: 14, color: c.success },
  card: { borderWidth: 1, borderColor: c.border, borderRadius: 10, padding: 12, gap: 4 },
  mono: { fontFamily: fonts.mono, fontSize: 14, color: c.onSurface },
  sub: { fontFamily: fonts.sans, fontSize: 14, color: c.onSurfaceSecondary },
  amber: { fontFamily: fonts.sansSemi, color: "#92400E" },
  actions: { flexDirection: "row", gap: 8 },
  form: { borderWidth: 2, borderColor: c.brand200, borderRadius: 12, padding: 16, gap: 12 },
  check: { gap: 8, borderBottomWidth: 1, borderColor: c.border, paddingBottom: 10 },
  checkText: { fontFamily: fonts.sansSemi, fontSize: 15, color: c.onSurface },
  pf: { flexDirection: "row", gap: 8 },
  pfBtn: { flex: 1, minHeight: 44, borderRadius: 10, borderWidth: 1, borderColor: c.borderStrong, alignItems: "center", justifyContent: "center" },
  pass: { backgroundColor: "#047857", borderColor: "#047857" },
  fail: { backgroundColor: "#B91C1C", borderColor: "#B91C1C" },
  photoRow: { flexDirection: "row", flexWrap: "wrap", alignItems: "center", gap: 8, marginTop: 8, width: "100%" },
  photoHint: { fontFamily: fonts.sans, fontSize: 13, color: c.onSurfaceSecondary, flexBasis: "100%" },
  thumb: { width: 56, height: 56, borderRadius: 8, backgroundColor: c.surfaceTertiary },
  photoBtn: { minHeight: 44, paddingHorizontal: 12, borderRadius: 999, borderWidth: 1, borderColor: c.brand700, flexDirection: "row", alignItems: "center", gap: 6 },
  photoBtnText: { fontFamily: fonts.sansSemi, fontSize: 13, color: c.brand700 },
  pfText: { fontFamily: fonts.sansSemi, fontSize: 15, color: c.onSurface },
  pfTextOn: { color: "#FFFFFF" },
  chips: { flexDirection: "row", flexWrap: "wrap", gap: 8 },
}));
