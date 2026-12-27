import { useState } from "react";
import { Platform, Pressable, Text, View } from "react-native";
import { KeyboardAwareScrollView } from "react-native-keyboard-controller";
import { SafeAreaView } from "react-native-safe-area-context";
import * as WebBrowser from "expo-web-browser";
import { GoogleLogo, CaretDown, CaretUp } from "phosphor-react-native";

import { BACKEND_URL } from "@/src/api";
import { useAuth } from "@/src/auth";
import { toast } from "@/src/components/toast";
import { Button, Field } from "@/src/components/ui";
import Animated, { FadeIn, FadeInDown } from "react-native-reanimated";
import { LoginHero, SigningIn } from "@/src/components/login-hero";
import { fonts } from "@/src/fonts";
import { makeStyles, useTheme } from "@/src/theme";

const PASSWORD_RULES = ["At least 10 characters", "One uppercase letter", "One lowercase letter", "One number", "One symbol, such as ! or #"];

const openWeb = (path: string) => {
  if (Platform.OS === "web") window.open(`${BACKEND_URL}${path}`, "_blank");
  else WebBrowser.openBrowserAsync(`${BACKEND_URL}${path}`);
};

export default function Login() {
  const s = useStyles();
  const { colors } = useTheme();
  const { loginEmail, loginGoogle, pendingMfa, verifyMfa, cancelMfa } = useAuth();
  const [code, setCode] = useState("");
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [loading, setLoading] = useState(false);
  const [rulesOpen, setRulesOpen] = useState(true);
  const [done, setDone] = useState(false);

  const submit = async () => {
    if (!email.trim() || !password) { toast.error("Email and password are required"); return; }
    setLoading(true);
    try {
      await loginEmail(email, password);
      setDone(true);
    } catch (e) {
      toast.error(e instanceof Error && e.message ? e.message : "Login failed");
    } finally {
      setLoading(false);
    }
  };

  const submitCode = async () => {
    if (!code.trim()) { toast.error("Enter the 6-digit code"); return; }
    setLoading(true);
    try { await verifyMfa(code); toast.success("Logged in"); }
    catch (e) { toast.error(e instanceof Error && e.message ? e.message : "That code did not match"); }
    finally { setLoading(false); }
  };

  const google = async () => {
    try { await loginGoogle(); } catch { toast.error("Google sign-in did not finish. Please try again."); }
  };

  return (
    <SafeAreaView style={s.root} edges={["bottom", "left", "right"]} testID="login-screen">
      <KeyboardAwareScrollView contentContainerStyle={s.scroll} keyboardShouldPersistTaps="handled" bottomOffset={24}>
        <LoginHero />
        <View style={s.content}>
        <Animated.Text entering={FadeInDown.delay(500).duration(450)} style={s.h2}>Welcome Back</Animated.Text>
        <Animated.Text entering={FadeInDown.delay(580).duration(450)} style={s.lead}>Log in to your SafeBase account.</Animated.Text>
        <Animated.View entering={FadeInDown.delay(660).duration(500)}>

        {pendingMfa ? (
          <View style={s.form} testID="mfa-form">
            <View style={s.rules}>
              <Text style={s.rulesTitle}>Two-Step Sign-In</Text>
              <Text style={s.rulesItem}>Open your authenticator app and enter the 6-digit code for SafeBase. Lost your phone? Enter one of your backup codes.</Text>
            </View>
            <Field label="Code" required testID="mfa-code-input" value={code} onChangeText={setCode} keyboardType="number-pad"
              autoComplete="one-time-code" textContentType="oneTimeCode" onSubmitEditing={submitCode} returnKeyType="go" />
            <Button title={loading ? "Checking" : "Submit Code"} onPress={submitCode} loading={loading} testID="mfa-submit-btn" />
            <Pressable onPress={() => { cancelMfa(); setCode(""); }} testID="mfa-back" hitSlop={10}><Text style={s.link}>Use a different account</Text></Pressable>
          </View>
        ) : <>
        <Button variant="outline" title="Continue with Google" onPress={google} testID="google-login-btn"
          icon={<GoogleLogo size={18} weight="bold" color={colors.onSurface} />} />
        <View style={s.orRow}><View style={s.rule} /><Text style={s.or}>or</Text><View style={s.rule} /></View>

        <View style={s.form} testID="login-form">
          <Field label="Email" required testID="login-email-input" value={email} onChangeText={setEmail}
            keyboardType="email-address" autoCapitalize="none" autoComplete="username" textContentType="username" />
          <View style={s.gap8}>
            <Field label="Password" required testID="login-password-input" value={password} onChangeText={setPassword}
              secureToggle autoComplete="current-password" textContentType="password" onSubmitEditing={submit} returnKeyType="go" />
            <Pressable style={s.rules} onPress={() => setRulesOpen((v) => !v)} testID="login-password-rules">
              <View style={s.rulesHead}>
                <Text style={s.rulesTitle}>Password requirements</Text>
                {rulesOpen ? <CaretUp size={16} color={colors.onSurface} /> : <CaretDown size={16} color={colors.onSurface} />}
              </View>
              {rulesOpen && PASSWORD_RULES.map((r) => <Text key={r} style={s.rulesItem}>• {r}</Text>)}
            </Pressable>
            <View style={s.links}>
              <Pressable onPress={() => openWeb("/forgot-email")} testID="forgot-email-link" hitSlop={10}><Text style={s.link}>Forgot your email?</Text></Pressable>
              <Pressable onPress={() => openWeb("/forgot-password")} testID="forgot-password-link" hitSlop={10}><Text style={s.link}>Forgot your password?</Text></Pressable>
            </View>
          </View>
          <Button title={loading ? "Signing in" : "Sign In"} onPress={submit} loading={loading} testID="login-submit-btn" />
        </View>
        </>}
        </Animated.View>
        <Animated.Text entering={FadeIn.delay(900).duration(500)} style={s.foot}>Australian data. AWS Sydney. Privacy Act compliant.</Animated.Text>
        </View>
      </KeyboardAwareScrollView>
      {(loading || done) && <SigningIn done={done} />}
    </SafeAreaView>
  );
}

const useStyles = makeStyles((c) => ({
  root: { flex: 1, backgroundColor: c.surface },
  scroll: { flexGrow: 1 },
  content: { padding: 32, paddingTop: 28, flexGrow: 1 },
  h2: { fontFamily: fonts.displayBold, fontSize: 40, lineHeight: 46, letterSpacing: -0.8, color: c.onSurface, marginBottom: 8 },
  lead: { fontFamily: fonts.sans, fontSize: 16, color: c.onSurfaceSecondary, marginBottom: 32 },
  orRow: { flexDirection: "row", alignItems: "center", gap: 12, marginVertical: 24 },
  rule: { flex: 1, height: 1, backgroundColor: c.border },
  or: { fontFamily: fonts.sansSemi, fontSize: 14, color: c.onSurfaceSecondary },
  form: { gap: 16 },
  gap8: { gap: 8 },
  rules: { borderWidth: 1, borderColor: c.border, backgroundColor: c.surfaceTertiary, borderRadius: 10, paddingHorizontal: 12, paddingVertical: 10, gap: 4 },
  rulesHead: { flexDirection: "row", justifyContent: "space-between", alignItems: "center", minHeight: 24 },
  rulesTitle: { fontFamily: fonts.sansSemi, fontSize: 14, color: c.onSurface },
  rulesItem: { fontFamily: fonts.sans, fontSize: 14, color: c.onSurfaceSecondary },
  links: { flexDirection: "row", flexWrap: "wrap", justifyContent: "space-between", gap: 8, marginTop: 4 },
  link: { fontFamily: fonts.sansSemi, fontSize: 14, color: c.brand700 },
  foot: { fontFamily: fonts.sans, fontSize: 14, color: c.onSurfaceSecondary, marginTop: 24 },
}));
