import { useCallback, useEffect, useState } from "react";
import { ActivityIndicator, Linking, Pressable, RefreshControl, ScrollView, Text, View } from "react-native";
import { useRouter } from "expo-router";
import { ArrowLeft, ArrowSquareOut } from "phosphor-react-native";

import { api, errText } from "@/src/api";
import { Screen } from "@/src/components/screen";
import { Button, Eyebrow } from "@/src/components/ui";
import { fonts } from "@/src/fonts";
import { makeStyles, useTheme } from "@/src/theme";

const aud = (c?: number | null) => (c == null ? "" : `A$${(c / 100).toLocaleString("en-AU", { maximumFractionDigits: 2 })}`);
const day = (iso?: string | null) => (iso ? new Date(iso).toLocaleDateString("en-AU", { day: "numeric", month: "short", year: "numeric" }) : "Not set");
const cap = (s?: string) => (s ? s[0].toUpperCase() + s.slice(1) : "");

// Native quick check for site: plan, counts and invoices. Changes happen on the full billing page.
export default function Billing() {
  const s = useStyles();
  const { colors } = useTheme();
  const router = useRouter();
  const [data, setData] = useState<any>(null);
  const [inv, setInv] = useState<any[]>([]);
  const [err, setErr] = useState("");
  const [busy, setBusy] = useState(false);
  const load = useCallback(async () => {
    setBusy(true); setErr("");
    try {
      const [sum, list] = await Promise.all([api("/billing/summary"), api<any[]>("/billing/invoices").catch(() => [])]);
      setData(sum); setInv(list);
    } catch (e: any) { setErr(errText(e?.detail ?? e?.message)); } finally { setBusy(false); }
  }, []);
  useEffect(() => { load(); }, [load]);
  const st = data?.status;
  return (
    <Screen testID="me-billing-screen">
      <View style={s.head}>
        <Pressable onPress={() => router.back()} hitSlop={12} testID="me-billing-back" accessibilityLabel="Back"><ArrowLeft size={24} color={colors.onSurface} /></Pressable>
        <Text style={s.title}>Billing</Text>
      </View>
      <ScrollView contentContainerStyle={s.main} refreshControl={<RefreshControl refreshing={busy && !!data} onRefresh={load} />} testID="me-billing-scroll">
        {!data && !err && <ActivityIndicator color={colors.brand} testID="me-billing-loading" />}
        {!!err && <View style={s.warn} testID="me-billing-error"><Text style={s.warnText}>{err}</Text><Button variant="outline" title="Try Again" onPress={load} /></View>}
        {st && <>
          <View style={s.card} testID="me-billing-status">
            <Eyebrow>Plan</Eyebrow>
            <Text style={s.big}>{cap(st.tier)}, {cap(st.interval)}</Text>
            <Text style={s.sub}>{st.segment}</Text>
            <Text style={[s.state, st.restricted && s.bad]} testID="me-billing-state">{st.restricted ? "Restricted, read only" : st.cancel_at_period_end ? `Cancels ${day(st.next_billing_date)}` : cap(st.state)}</Text>
            <Text style={s.sub}>{st.has_subscription ? `Next billing date ${day(st.next_billing_date)}` : "No paid plan yet"}</Text>
            {st.dunning?.overdue && <Text style={s.bad} testID="me-billing-dunning">A payment failed. Open the full billing page to pay.</Text>}
          </View>
          <View style={s.card} testID="me-billing-capacity">
            <Eyebrow>Counts</Eyebrow>
            {Object.entries<any>(data.capacity).map(([k, d]) => (
              <View key={k} style={s.row} testID={`me-billing-dim-${k}`}>
                <Text style={s.rowLabel}>{cap(d.units)}</Text>
                <Text style={s.rowVal}>{d.active ?? "?"} active · {d.unlimited ? "unlimited" : `${d.covered} paid`} · {d.unlimited ? "" : `${d.next_renewal} at renewal`}</Text>
              </View>
            ))}
          </View>
          <View style={s.card} testID="me-billing-total">
            <Eyebrow>What you pay</Eyebrow>
            {data.financial.lines?.map((l: any) => <View key={l.label} style={s.row}><Text style={s.rowLabel}>{l.label}</Text><Text style={s.mono}>{aud(l.cents)}</Text></View>)}
            <View style={[s.row, s.total]}><Text style={s.rowLabel}>Total {st.interval === "annual" ? "a year" : "a month"}, plus GST</Text><Text style={s.mono} testID="me-billing-total-amount">{aud(data.financial.subtotal_cents)}</Text></View>
          </View>
          <View style={s.card} testID="me-billing-invoices">
            <Eyebrow>Invoices</Eyebrow>
            {inv.length === 0 ? <Text style={s.sub}>No invoices yet.</Text> : inv.map((i) => (
              <Pressable key={i.number || i.date} style={({ pressed }) => [s.row, pressed && s.pressed]} onPress={() => i.hosted_url && Linking.openURL(i.hosted_url)} testID={`me-invoice-${i.number}`}>
                <View style={{ flex: 1 }}><Text style={s.rowLabel}>{i.number || "Draft"}</Text><Text style={s.sub}>{day(i.date)} · {cap(i.status)}</Text></View>
                <Text style={s.mono}>{aud(i.amount_cents)}</Text>{i.hosted_url && <ArrowSquareOut size={18} color={colors.onSurfaceSecondary} />}
              </Pressable>
            ))}
          </View>
          <Button title="Open Full Billing" onPress={() => router.push({ pathname: "/me/web", params: { path: "/dashboard/settings?tab=billing", title: "Billing" } })} testID="me-billing-full" />
        </>}
      </ScrollView>
    </Screen>
  );
}

const useStyles = makeStyles((c) => ({
  head: { flexDirection: "row", alignItems: "center", gap: 12, paddingHorizontal: 16, paddingVertical: 12, borderBottomWidth: 1, borderColor: c.border },
  title: { fontFamily: fonts.display, fontSize: 22, color: c.onSurface },
  main: { padding: 16, gap: 16, paddingBottom: 48 },
  card: { borderWidth: 1, borderColor: c.border, borderRadius: 12, padding: 16, gap: 6, backgroundColor: c.surface },
  big: { fontFamily: fonts.display, fontSize: 24, color: c.onSurface },
  sub: { fontFamily: fonts.sans, fontSize: 14, color: c.onSurfaceSecondary },
  state: { fontFamily: fonts.sansBold, fontSize: 15, color: c.brand },
  bad: { fontFamily: fonts.sansBold, fontSize: 14, color: c.error },
  row: { flexDirection: "row", alignItems: "center", gap: 8, minHeight: 44, borderBottomWidth: 1, borderColor: c.border },
  rowLabel: { flex: 1, fontFamily: fonts.sansSemi, fontSize: 15, color: c.onSurface },
  rowVal: { fontFamily: fonts.sans, fontSize: 14, color: c.onSurface, flexShrink: 1, textAlign: "right" },
  mono: { fontFamily: fonts.mono, fontSize: 15, color: c.onSurface },
  total: { borderBottomWidth: 0 },
  pressed: { backgroundColor: c.surfaceTertiary },
  warn: { borderWidth: 1, borderColor: c.warning, backgroundColor: c.warningTint, borderRadius: 10, padding: 12, gap: 8 },
  warnText: { fontFamily: fonts.sansSemi, fontSize: 14, color: c.onSurface },
}));
