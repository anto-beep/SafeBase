import { useState } from "react";
import { Pressable, Text, View } from "react-native";
import { useLocalSearchParams } from "expo-router";
import { KeyboardAwareScrollView } from "react-native-keyboard-controller";
import { CheckCircle, CheckSquare, Square } from "phosphor-react-native";

import { api, errText } from "@/src/api";
import { useCached } from "@/src/cache";
import { Screen } from "@/src/components/screen";
import { LoadState, StackHeader } from "@/src/components/stack";
import { SignaturePad } from "@/src/components/signature-pad";
import { toast } from "@/src/components/toast";
import { Button, Field } from "@/src/components/ui";
import { fonts } from "@/src/fonts";
import { makeStyles } from "@/src/theme";

// Read the change, type full name, tick, draw. Signs the current version only.
export default function SwmsSign() {
  const s = useStyles();
  const { id } = useLocalSearchParams<{ id: string }>();
  const { data: d, loading, error, refresh } = useCached<any>(`/swms-sign/${id}`);
  const [name, setName] = useState("");
  const [ok, setOk] = useState(false);
  const [sig, setSig] = useState<any>(null);
  const [busy, setBusy] = useState(false);
  const [scroll, setScroll] = useState(true);
  const submit = async () => {
    setBusy(true);
    try { await api(`/swms-sign/${id}`, { method: "POST", body: { typed_name: name, confirm: ok, signature_svg: sig, client: "phone" } }); toast.success("Signed. Your supervisor can see it now"); refresh(); }
    catch (e) { toast.error(errText((e as any)?.detail)); } finally { setBusy(false); }
  };
  return (
    <Screen testID="swms-sign-screen">
      <StackHeader eyebrow={d ? `${d.reference || "SWMS"} · Version ${d.version}` : undefined} title={d?.title || "Sign SWMS"} />
      {!d ? <LoadState loading={loading} error={error} onRetry={refresh} /> : (
        <KeyboardAwareScrollView contentContainerStyle={s.main} bottomOffset={24} keyboardShouldPersistTaps="handled" scrollEnabled={scroll}>
          {d.change && <View style={s.change} testID="swms-sign-change"><Text style={s.bold}> What Changed In Version {d.change.version}</Text><Text style={s.body}>{d.change.summary}</Text>
            {d.change.grace_until && <Text style={s.sub}>Sign before {new Date(d.change.grace_until).toLocaleString("en-AU")}</Text>}</View>}
          <View style={s.card} testID="swms-sign-content"><Text style={s.h2}>The Work And Its Controls</Text>
            {d.rows.map((r: any, i: number) => (
              <View key={i} style={s.step}><Text style={s.bold}>{i + 1}. {r.step}</Text>
                {r.hazards ? <Text style={s.body}>Hazards: {Array.isArray(r.hazards) ? r.hazards.join(", ") : r.hazards}</Text> : null}
                {r.controls ? <Text style={s.body}>Controls: {Array.isArray(r.controls) ? r.controls.join(", ") : r.controls}</Text> : null}</View>))}
            {d.ppe?.length ? <Text style={s.body}>PPE: {d.ppe.join(", ")}</Text> : null}</View>
          {d.signed ? (
            <View style={s.done} testID="swms-sign-done"><CheckCircle size={26} weight="fill" color="#4338ca" /><Text style={s.bold}>You signed version {d.version} on {new Date(d.signed_at).toLocaleString("en-AU")}</Text></View>) : (
            <View style={s.card} testID="swms-sign-form"><Text style={s.h2}>Sign Electronically</Text>
              <Field label="Type your full name" value={name} onChangeText={setName} placeholder={d.expected_name} autoCapitalize="words" testID="swms-sign-name" />
              <Pressable style={s.tick} onPress={() => setOk(!ok)} testID="swms-sign-confirm">{ok ? <CheckSquare size={28} weight="fill" color="#4338ca" /> : <Square size={28} />}<Text style={[s.body, s.flex]}>{d.statement}</Text></Pressable>
              <View onTouchStart={() => setScroll(false)} onTouchEnd={() => setScroll(true)}><SignaturePad onChange={setSig} /></View>
              <Button title={`Sign Version ${d.version}`} onPress={submit} loading={busy} disabled={!ok || !sig || name.trim().length < 3} testID="swms-sign-submit" />
            </View>)}
        </KeyboardAwareScrollView>)}
    </Screen>
  );
}

const useStyles = makeStyles((c) => ({
  main: { padding: 16, gap: 12, paddingBottom: 48 },
  card: { borderWidth: 1, borderColor: c.border, borderRadius: 12, padding: 14, gap: 10 },
  change: { backgroundColor: c.warningTint, borderColor: "#fbbf24", borderWidth: 2, borderRadius: 12, padding: 14, gap: 4 },
  done: { flexDirection: "row", alignItems: "center", gap: 10, backgroundColor: "#eef2ff", borderRadius: 12, padding: 14 },
  step: { borderBottomWidth: 1, borderColor: c.border, paddingBottom: 8, gap: 2 },
  tick: { flexDirection: "row", gap: 10, alignItems: "flex-start", minHeight: 48 },
  flex: { flex: 1 },
  h2: { fontFamily: fonts.display, fontSize: 18, color: c.onSurface },
  bold: { fontFamily: fonts.sansBold, fontSize: 15, color: c.onSurface, flexShrink: 1 },
  body: { fontFamily: fonts.sans, fontSize: 15, color: c.onSurface },
  sub: { fontFamily: fonts.sans, fontSize: 14, color: c.onSurfaceSecondary },
}));
