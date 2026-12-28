import { useState } from "react";
import { Image } from "expo-image";
import { Linking, Pressable, ScrollView, Text, View } from "react-native";
import { useLocalSearchParams, useRouter } from "expo-router";
import * as ImagePicker from "expo-image-picker";
import { KeyboardAwareScrollView } from "react-native-keyboard-controller";
import { Camera } from "phosphor-react-native";

import { api, API, errText, getApiToken } from "@/src/api";
import { Screen } from "@/src/components/screen";
import { StackHeader } from "@/src/components/stack";
import { toast } from "@/src/components/toast";
import { Button, Field } from "@/src/components/ui";
import { fonts } from "@/src/fonts";
import { makeStyles, useTheme } from "@/src/theme";
import { uploadForm } from "@/src/utils/upload";

// Photograph a new licence with the phone camera and send it to the supervisor for approval.
export default function CredentialCapture() {
  const s = useStyles();
  const { colors } = useTheme();
  const router = useRouter();
  const [photo, setPhoto] = useState<ImagePicker.ImagePickerAsset | null>(null);
  const { renew, type } = useLocalSearchParams<{ renew?: string; type?: string }>();
  const [f, setF] = useState({ licence_type: type || "", licence_number: "", issuing_authority: "", expiry_date: "" });
  const [blocked, setBlocked] = useState(false);
  const [explain, setExplain] = useState(false);
  const [busy, setBusy] = useState(false);

  const open = async () => {
    const cur = await ImagePicker.getCameraPermissionsAsync();
    let perm = cur;
    if (!cur.granted) {
      if (!cur.canAskAgain) { setBlocked(true); return; }
      if (!explain) { setExplain(true); return; }
      perm = await ImagePicker.requestCameraPermissionsAsync();
    }
    if (!perm.granted) { setBlocked(!perm.canAskAgain); if (perm.canAskAgain) toast.error("Camera not allowed. You can choose a photo instead."); return; }
    const r = await ImagePicker.launchCameraAsync({ mediaTypes: ["images"], quality: 0.7 });
    if (!r.canceled) setPhoto(r.assets[0]);
  };
  const pick = async () => {
    const r = await ImagePicker.launchImageLibraryAsync({ mediaTypes: ["images"], quality: 0.7 });
    if (!r.canceled) setPhoto(r.assets[0]);
  };
  const submit = async () => {
    if (!photo) return;
    setBusy(true);
    try {
      const up: any = await uploadForm(`${API}/files`, { fields: { purpose: "credential" }, files: { file: { uri: photo.uri, name: photo.fileName || "licence.jpg", mimeType: photo.mimeType || "image/jpeg" } },
        headers: { Authorization: `Bearer ${getApiToken()}` } });
      const body = await up.json();
      if (!up.ok) throw { detail: body?.detail || "Upload failed. Try again." };
      await api("/credentials/submissions", { method: "POST", body: { ...f, file_id: body.file_id, renews_licence_id: renew || undefined } });
      toast.success("Sent to your supervisor for approval");
      router.back();
    } catch (e) { toast.error(errText((e as any)?.detail, "Upload failed. Try again.")); } finally { setBusy(false); }
  };
  const ok = photo && f.licence_type.trim() && /^\d{4}-\d{2}-\d{2}$/.test(f.expiry_date);
  return (
    <Screen testID="credential-capture-screen">
      <StackHeader title={renew ? `Renew ${type || "licence"}` : "Upload a licence"} />
      <KeyboardAwareScrollView contentContainerStyle={s.main} bottomOffset={24}>
        {photo ? <Image source={{ uri: photo.uri }} style={s.photo} contentFit="cover" testID="credential-photo" /> : (
          <View style={s.empty}>
            <Camera size={40} color={colors.brand} />
            <Text style={s.body}>{explain ? "SafeBase uses the camera only to photograph your card, so your supervisor can check it. Tap again to allow." : "Take a clear photo of the front of the card."}</Text>
          </View>)}
        {blocked ? (
          <View style={s.blocked} testID="camera-blocked"><Text style={s.body}>Camera access is off for SafeBase. Turn it on in Settings, or choose a photo you already have.</Text>
            <Button title="Open Settings" onPress={() => Linking.openSettings()} testID="camera-open-settings" /></View>
        ) : <Button title={photo ? "Retake photo" : explain ? "Allow camera" : "Take photo"} onPress={open} testID="credential-take-photo" icon={<Camera size={18} color={colors.onBrand} />} />}
        <Button variant="outline" title="Choose from photos" onPress={pick} testID="credential-choose-photo" />
        <Field label="Credential type" required value={f.licence_type} onChangeText={(v: string) => setF({ ...f, licence_type: v })} placeholder="e.g. White Card" testID="credential-type" />
        <Field label="Number" value={f.licence_number} onChangeText={(v: string) => setF({ ...f, licence_number: v })} testID="credential-number" />
        <Field label="Issued by" value={f.issuing_authority} onChangeText={(v: string) => setF({ ...f, issuing_authority: v })} testID="credential-issuer" />
        <Field label="Expiry date (YYYY-MM-DD)" required value={f.expiry_date} onChangeText={(v: string) => setF({ ...f, expiry_date: v })} placeholder="2028-06-30" testID="credential-expiry" />
        <Text style={s.note}>Uploaded is not verified. It counts once a supervisor has checked it.</Text>
        <Button title="Send for approval" onPress={submit} loading={busy} disabled={!ok} testID="credential-submit" />
      </KeyboardAwareScrollView>
    </Screen>
  );
}

const useStyles = makeStyles((c) => ({
  main: { padding: 16, gap: 12, paddingBottom: 48 },
  photo: { width: "100%", height: 220, borderRadius: 12, backgroundColor: c.surfaceTertiary },
  empty: { height: 180, borderRadius: 12, borderWidth: 1, borderStyle: "dashed", borderColor: c.borderStrong, alignItems: "center", justifyContent: "center", gap: 8, padding: 16 },
  body: { fontFamily: fonts.sans, fontSize: 15, color: c.onSurface, textAlign: "center" },
  blocked: { gap: 8, padding: 12, borderRadius: 10, backgroundColor: c.warningTint },
  note: { fontFamily: fonts.sans, fontSize: 13, color: c.onSurfaceSecondary },
}));
