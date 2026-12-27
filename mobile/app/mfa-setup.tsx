import { useState } from "react";
import { Linking, Pressable, Text, View } from "react-native";
import { KeyboardAwareScrollView } from "react-native-keyboard-controller";
import { SafeAreaView } from "react-native-safe-area-context";
import * as Clipboard from "expo-clipboard";
import { ShieldCheck } from "phosphor-react-native";

import { api } from "@/src/api";
import { useAuth } from "@/src/auth";
import { toast } from "@/src/components/toast";
import { Button, Field } from "@/src/components/ui";
import { fonts } from "@/src/fonts";
import { makeStyles, useTheme } from "@/src/theme";

// Owners and admins must turn on two-step sign-in before using SafeBase (same rule as the web app).
export default function MfaSetup() {
  const s = useStyles();
  const { colors } = useTheme();
  const { user, refreshUser, logout } = useAuth();
  const [setup, setSetup] = useState<{ secret: string; otpauth_url: string } | null>(null);
  const [code, setCode] = useState("");
  const [codes, setCodes] = useState<string[] | null>(null);
  const [busy, setBusy] = useState(false);

  const start = async () => {
    setBusy(true);
    try { setSetup(await api("/auth/mfa/setup", { method: "POST" })); } catch (e) { toast.error(e instanceof Error ? e.message : "Could not start"); } finally { setBusy(false); }
  };
  const enable = async () => {
    if (!code.trim()) { toast.error("Enter the 6-digit code"); return; }
    setBusy(true);
    try { const r = await api<{ backup_codes: string[] }>("/auth/mfa/enable", { method: "POST", body: { code: code.trim() } }); setCodes(r.backup_codes); toast.success("Two-step sign-in is on"); }
    catch (e) { toast.error(e instanceof Error ? e.message : "That code did not match"); } finally { setBusy(false); }
  };
  const copy = async (t: string) => { await Clipboard.setStringAsync(t); toast.success("Copied"); };

  return (
    <SafeAreaView style={s.root} testID="mfa-setup-screen">
      <KeyboardAwareScrollView contentContainerStyle={s.content} keyboardShouldPersistTaps="handled" bottomOffset={24}>
        <View style={s.mark}><ShieldCheck size={28} weight="fill" color={colors.brand} /></View>
        <Text style={s.h1}>Two-Step Sign-In</Text>
        <Text style={s.warn}>Owners and admins must turn this on before using SafeBase. It keeps your business safe even if your password leaks.</Text>
        {codes ? (
          <View style={s.gap} testID="mfa-backup-codes">
            <Text style={s.body}>Save these 8 backup codes somewhere safe. Each works once if you lose your phone. They will not be shown again.</Text>
            <View style={s.codes}>{codes.map((c) => <Text key={c} style={s.code}>{c}</Text>)}</View>
            <Button variant="outline" title="Copy Codes" onPress={() => copy(codes.join("\n"))} testID="mfa-copy-codes" />
            <Button title="I Have Saved My Codes, Continue" onPress={refreshUser} testID="mfa-done" />
          </View>
        ) : !setup ? (
          <View style={s.gap}>
            <Text style={s.body}>You need an authenticator app, such as Google Authenticator, Microsoft Authenticator or 1Password.</Text>
            <Button title="Set Up Two-Step Sign-In" onPress={start} loading={busy} testID="mfa-start" />
          </View>
        ) : (
          <View style={s.gap}>
            <Text style={s.body}><Text style={s.bold}>1.</Text> Add SafeBase to your authenticator app.</Text>
            <Button variant="outline" title="Open Authenticator App" onPress={() => Linking.openURL(setup.otpauth_url).catch(() => toast.error("No authenticator app found. Enter the key below instead."))} testID="mfa-open-app" />
            <Pressable onPress={() => copy(setup.secret)} style={s.keyBox} testID="mfa-secret">
              <Text style={s.small}>Or enter this key (tap to copy)</Text>
              <Text style={s.key} selectable>{setup.secret}</Text>
            </Pressable>
            <Text style={s.body}><Text style={s.bold}>2.</Text> Enter the 6-digit code it shows.</Text>
            <Field label="Code" required value={code} onChangeText={setCode} keyboardType="number-pad" textContentType="oneTimeCode" testID="mfa-enable-code" />
            <Button title="Submit and Turn On" onPress={enable} loading={busy} testID="mfa-enable-submit" />
          </View>
        )}
        <Pressable onPress={logout} hitSlop={10} testID="mfa-logout"><Text style={s.link}>Sign out ({user?.email})</Text></Pressable>
      </KeyboardAwareScrollView>
    </SafeAreaView>
  );
}

const useStyles = makeStyles((c) => ({
  root: { flex: 1, backgroundColor: c.surface },
  content: { padding: 24, paddingTop: 32, gap: 16, flexGrow: 1 },
  mark: { width: 52, height: 52, borderRadius: 14, backgroundColor: c.surfaceTertiary, alignItems: "center", justifyContent: "center" },
  h1: { fontFamily: fonts.displayBold, fontSize: 32, color: c.onSurface },
  warn: { fontFamily: fonts.sansSemi, fontSize: 15, color: c.warning, lineHeight: 22 },
  body: { fontFamily: fonts.sans, fontSize: 15, color: c.onSurface, lineHeight: 22 },
  bold: { fontFamily: fonts.sansBold },
  gap: { gap: 14 },
  codes: { flexDirection: "row", flexWrap: "wrap", gap: 8 },
  code: { width: "47%", textAlign: "center", paddingVertical: 10, borderRadius: 8, borderWidth: 1, borderColor: c.border, backgroundColor: c.surfaceTertiary, fontFamily: fonts.mono, fontSize: 16, color: c.onSurface },
  keyBox: { borderWidth: 1, borderColor: c.border, borderRadius: 10, padding: 12, gap: 4, backgroundColor: c.surfaceTertiary },
  small: { fontFamily: fonts.sans, fontSize: 13, color: c.onSurfaceSecondary },
  key: { fontFamily: fonts.mono, fontSize: 16, color: c.onSurface },
  link: { fontFamily: fonts.sansSemi, fontSize: 14, color: c.brand700, marginTop: 8 },
}));
