import { useEffect, useState } from "react";
import { Pressable, Text, View } from "react-native";
import { KeyboardAwareScrollView } from "react-native-keyboard-controller";
import { ReadyHistory } from "@/src/components/ready-history";
import { useRouter } from "expo-router";
import { ArrowLeft } from "phosphor-react-native";

import { api, errText } from "@/src/api";
import { useAuth } from "@/src/auth";
import { Screen } from "@/src/components/screen";
import { Button, Eyebrow, Field } from "@/src/components/ui";
import { fonts } from "@/src/fonts";
import { makeStyles, useTheme } from "@/src/theme";

const RULES: [string, (p: string) => boolean][] = [
  ["12 or more characters", (p) => p.length >= 12], ["an uppercase letter", (p) => /[A-Z]/.test(p)], ["a lowercase letter", (p) => /[a-z]/.test(p)],
  ["a number", (p) => /\d/.test(p)], ["a symbol", (p) => /[^A-Za-z0-9]/.test(p)],
];

function Notice({ text, ok, testID }: { text: string; ok?: boolean; testID: string }) {
  const s = useStyles();
  return text ? <Text style={[s.notice, ok ? s.ok : s.bad]} testID={testID} accessibilityLiveRegion="polite">{text}</Text> : null;
}

// Native My details and password for every user, so it works on site without opening the web settings.
export default function Profile() {
  const s = useStyles();
  const { colors } = useTheme();
  const router = useRouter();
  const { user, refreshUser } = useAuth();
  const [f, setF] = useState({ name: "", phone: "", job_title: "" });
  const [pw, setPw] = useState({ current: "", next: "", confirm: "" });
  const [msg, setMsg] = useState({ d: "", dOk: false, p: "", pOk: false });
  const [busy, setBusy] = useState("");
  useEffect(() => { setF({ name: user?.name || "", phone: (user as any)?.phone || "", job_title: (user as any)?.job_title || "" }); }, [user]);
  const google = (user as any)?.auth_provider === "google";
  const failing = RULES.filter(([, t]) => !t(pw.next)).map(([l]) => l);
  const saveDetails = async () => {
    setBusy("d");
    try { await api("/auth/me/profile", { method: "PATCH", body: f }); await refreshUser(); setMsg((m) => ({ ...m, d: "Your details are saved", dOk: true })); }
    catch (e: any) { setMsg((m) => ({ ...m, d: errText(e?.detail ?? e?.message), dOk: false })); } finally { setBusy(""); }
  };
  const savePw = async () => {
    if (pw.next !== pw.confirm) return setMsg((m) => ({ ...m, p: "The new passwords do not match", pOk: false }));
    setBusy("p");
    try { await api("/auth/change-password", { method: "POST", body: { current_password: pw.current, new_password: pw.next } }); setPw({ current: "", next: "", confirm: "" }); setMsg((m) => ({ ...m, p: "Password changed", pOk: true })); }
    catch (e: any) { setMsg((m) => ({ ...m, p: errText(e?.detail ?? e?.message), pOk: false })); } finally { setBusy(""); }
  };
  return (
    <Screen testID="me-profile-screen">
      <View style={s.head}>
        <Pressable onPress={() => router.back()} hitSlop={12} testID="me-profile-back" accessibilityLabel="Back"><ArrowLeft size={24} color={colors.onSurface} /></Pressable>
        <Text style={s.title}>My details</Text>
      </View>
      <KeyboardAwareScrollView contentContainerStyle={s.main} bottomOffset={24} keyboardShouldPersistTaps="handled">
        <View style={s.card}>
          <Eyebrow>Details</Eyebrow>
          <Field label="Full name" required value={f.name} onChangeText={(v) => setF({ ...f, name: v })} testID="me-profile-name" />
          <Field label="Email" value={user?.email || ""} editable={false} testID="me-profile-email" />
          <Field label="Mobile" value={f.phone} onChangeText={(v) => setF({ ...f, phone: v })} keyboardType="phone-pad" testID="me-profile-phone" />
          <Field label="Job title" value={f.job_title} onChangeText={(v) => setF({ ...f, job_title: v })} testID="me-profile-job" />
          <Text style={s.hint}>Your email is your sign-in. Ask your manager to change it.</Text>
          <Notice text={msg.d} ok={msg.dOk} testID="me-profile-details-msg" />
          <Button title="Save Details" onPress={saveDetails} loading={busy === "d"} disabled={!f.name.trim()} testID="me-profile-save" />
        </View>
        <View style={s.card}>
          <Eyebrow>Password</Eyebrow>
          {google ? <Text style={s.hint} testID="me-profile-google">You sign in with Google, so your password is managed by Google.</Text> : <>
            <Field label="Current password" secureToggle value={pw.current} onChangeText={(v) => setPw({ ...pw, current: v })} autoComplete="current-password" testID="me-pw-current" />
            <Field label="New password" secureToggle value={pw.next} onChangeText={(v) => setPw({ ...pw, next: v })} autoComplete="new-password" testID="me-pw-new" />
            <Field label="Confirm new password" secureToggle value={pw.confirm} onChangeText={(v) => setPw({ ...pw, confirm: v })} autoComplete="new-password" testID="me-pw-confirm" />
            {!!pw.next && failing.length > 0 && <Text style={[s.notice, s.bad]} testID="me-pw-rules">Needs {failing.join(", ")}</Text>}
            <Notice text={msg.p} ok={msg.pOk} testID="me-pw-msg" />
            <Button title="Change Password" onPress={savePw} loading={busy === "p"} disabled={!pw.current || failing.length > 0 || !pw.confirm} testID="me-pw-save" />
          </>}
        </View>
        <ReadyHistory />
      </KeyboardAwareScrollView>
    </Screen>
  );
}

const useStyles = makeStyles((c) => ({
  head: { flexDirection: "row", alignItems: "center", gap: 12, paddingHorizontal: 16, paddingVertical: 12, borderBottomWidth: 1, borderColor: c.border },
  title: { fontFamily: fonts.display, fontSize: 22, color: c.onSurface },
  main: { padding: 16, gap: 16, paddingBottom: 48 },
  card: { borderWidth: 1, borderColor: c.border, borderRadius: 12, padding: 16, gap: 12, backgroundColor: c.surface },
  hint: { fontFamily: fonts.sans, fontSize: 14, color: c.onSurfaceSecondary },
  notice: { fontFamily: fonts.sansSemi, fontSize: 14 },
  ok: { color: c.brand },
  bad: { color: c.error },
}));
