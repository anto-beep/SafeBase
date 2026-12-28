import { useCallback, useRef, useState } from "react";
import { ActivityIndicator, Linking, Pressable, RefreshControl, ScrollView, Text, View } from "react-native";
import { useRouter } from "expo-router";
import NetInfo from "@react-native-community/netinfo";
import { CheckCircle, Clock, MapPin, Megaphone, ShieldCheck, Warning, XCircle } from "phosphor-react-native";

import { api, errText } from "@/src/api";
import { useCached } from "@/src/cache";
import { Screen } from "@/src/components/screen";
import { toast } from "@/src/components/toast";
import { fonts } from "@/src/fonts";
import { newEventId, sendOrQueue } from "@/src/outbox";
import { makeStyles, useTheme } from "@/src/theme";
import { useTabTop } from "@/src/tab-top";

const ICON: Record<string, any> = { cleared: CheckCircle, cleared_with_conditions: ShieldCheck, on_hold: Clock, blocked: XCircle };

export function StateBadge({ state, label, testID }: { state: string; label: string; testID?: string }) {
  const s = useStyles();
  const { colors } = useTheme();
  const tone = state === "cleared" ? colors.success : state === "blocked" ? colors.error : colors.warning;
  const Icon = ICON[state] || XCircle;
  return <View style={[s.badge, { borderColor: tone }]} testID={testID}><Icon size={18} weight="fill" color={tone} /><Text style={[s.badgeText, { color: tone }]}>{label}</Text></View>;
}

export async function fixItem(r: any, reload: () => void, router: any) {
  const a = r.action || {};
  try {
    if (a.type === "ack") await api("/siteops/ack", { method: "POST", body: { doc_type: a.doc_type, doc_id: a.doc_id } });
    else if (a.type === "notice") await api(`/siteops/notices/${a.notice_id}/read`, { method: "POST", body: { acknowledge: true } });
    else if (a.type === "declaration") await api("/siteops/declarations", { method: "POST", body: { outcome: "fit" } });
    else if (r.path === "/dashboard/passport") return router.push("/work/credential");
    else if (r.path) return router.push({ pathname: "/work/web", params: { path: r.path, title: r.fix } });
    toast.success("Done");
    reload();
  } catch (e) { toast.error(errText((e as any)?.detail)); }
}

// Today: context card, one primary action, blocking items only, report, credentials needing attention, notices.
export function TodayScreen() {
  const s = useStyles();
  const { colors } = useTheme();
  const router = useRouter();
  const { data: d, loading, stale, refresh } = useCached<any>("/siteops/today");
  const [busy, setBusy] = useState(false);
  const scroll = useRef<any>(null);
  useTabTop("index", useCallback(() => scroll.current?.scrollTo({ y: 0, animated: false }), []));
  const c = d?.context;
  const act = async () => {
    setBusy(true);
    const net = await NetInfo.fetch();
    const out = d.primary_action.key === "sign_out";
    try {
      const r = await sendOrQueue("signin" as any, `${d.primary_action.label} at ${c.name}`, "/siteops/signin",
        { site_id: c.site_id, method: "tap_today", direction: out ? "out" : "in", client_event_id: newEventId(), occurred_at: new Date().toISOString(),
          captured_offline: net.isConnected === false, snapshot_result: d.clearance?.state === "cleared" ? "cleared" : "not_cleared" });
      toast.success(r === "queued" ? "Saved on this phone. It will sync when you have signal." : out ? "Signed out" : "Signed in");
      refresh();
    } catch (e) { toast.error(errText((e as any)?.detail)); } finally { setBusy(false); }
  };
  if (!d && loading) return <View style={s.center}><ActivityIndicator color={colors.brand} /></View>;
  return (
    <ScrollView ref={scroll} contentContainerStyle={s.main} refreshControl={<RefreshControl refreshing={loading} onRefresh={refresh} />} testID="today-scroll">
      {stale && <Text style={s.stale} testID="today-stale">Showing what was saved on this phone.</Text>}
      <View style={s.card} testID="today-context">
        {c ? (
          <>
            <Text style={s.eyebrow}>{d.vocabulary?.workplace} today</Text>
            <Text style={s.title} testID="today-context-title">{[c.name, c.activity, c.zone].filter(Boolean).join(", ")}</Text>
            <View style={s.row}><MapPin size={16} color={colors.onSurfaceSecondary} /><Text style={s.sub}>{c.address}</Text></View>
            <StateBadge state={d.clearance.state} label={d.clearance.label} testID="today-state" />
            {d.clearance.state !== "cleared" && d.clearance.reasons[0] && <Text style={s.reason} testID="today-reason">{d.clearance.reasons[0].label}</Text>}
            {d.signed_in && <Text style={s.sub}>Signed in at {new Date(d.signed_in.occurred_at).toLocaleTimeString("en-AU", { hour: "numeric", minute: "2-digit" })}</Text>}
            <Pressable onPress={act} disabled={busy} style={({ pressed }) => [s.primary, pressed && s.pressed]} testID="today-primary-action">
              {busy ? <ActivityIndicator color={colors.onBrand} /> : <Text style={s.primaryText}>{d.primary_action.label}</Text>}</Pressable>
            <View style={s.row}>
              <Pressable style={s.ghost} onPress={() => Linking.openURL(`https://www.google.com/maps/search/?api=1&query=${encodeURIComponent(c.address || c.name)}`)} testID="today-navigate"><Text style={s.ghostText}>Navigate</Text></Pressable>
              <Pressable style={s.ghost} onPress={() => router.push(`/work/site/${c.site_id}` as any)} testID="today-details"><Text style={s.ghostText}>Contacts and details</Text></Pressable>
            </View>
          </>
        ) : <Text style={s.body} testID="today-nothing">{d?.nothing_scheduled || "Nothing is scheduled for you today."}</Text>}
      </View>
      {d?.before_you_start?.length > 0 && (
        <View style={[s.card, s.warn]} testID="before-you-start">
          <Text style={s.h2}>Before you start</Text>
          {d.before_you_start.map((r: any, i: number) => (
            <View key={i} style={s.item}><Text style={s.itemText}>{r.label}</Text>
              {(r.action || r.path) && <Pressable style={s.fix} onPress={() => fixItem(r, refresh, router)} testID={`bys-fix-${i}`}><Text style={s.fixText}>{r.fix}</Text></Pressable>}</View>))}
        </View>)}
      <Pressable style={({ pressed }) => [s.report, pressed && s.pressed]} onPress={() => router.navigate("/report" as any)} testID="today-report">
        <Warning size={26} weight="fill" color={colors.error} /><Text style={s.reportText}>Report incident, hazard or near miss</Text></Pressable>
      {d?.credentials?.length > 0 && (
        <View style={s.card} testID="today-credentials"><Text style={s.h2}>My credentials</Text>
          {d.credentials.map((x: any) => <Text key={x.licence_id} style={s.body}>{String(x.licence_type || "").replace(/_/g, " ")}: {x.provenance.status === "pending" ? "waiting for approval" : x.provenance.days_until_expiry < 0 ? "expired" : `${x.provenance.days_until_expiry} days left`}</Text>)}
          <Pressable style={s.fix} onPress={() => router.push("/work/credential")} testID="today-add-credential"><Text style={s.fixText}>Add a licence or ticket</Text></Pressable></View>)}
      {d?.notices?.length > 0 && (
        <View style={s.card} testID="today-notices"><View style={s.row}><Megaphone size={20} color={colors.onSurface} /><Text style={s.h2}>Notices</Text></View>
          {d.notices.map((n: any) => (
            <Pressable key={n.notice_id} style={[s.notice, !n.read && s.unread]} onPress={() => api(`/siteops/notices/${n.notice_id}/read`, { method: "POST", body: { acknowledge: n.requires_ack } }).then(refresh)} testID={`today-notice-${n.notice_id}`}>
              <Text style={s.itemText}>{n.read ? "" : "Unread · "}{n.title}</Text><Text style={s.sub}>{n.body}</Text></Pressable>))}</View>)}
    </ScrollView>
  );
}

export default function TodayRoute() {
  return <Screen testID="today-screen"><TodayScreen /></Screen>;
}

const useStyles = makeStyles((c) => ({
  main: { padding: 16, gap: 16, paddingBottom: 48 },
  center: { flex: 1, alignItems: "center", justifyContent: "center" },
  stale: { fontFamily: fonts.sansSemi, fontSize: 13, color: c.warning },
  card: { borderWidth: 1, borderColor: c.border, backgroundColor: c.surface, borderRadius: 12, padding: 16, gap: 8 },
  warn: { borderColor: c.warning, backgroundColor: c.warningTint, borderWidth: 2 },
  eyebrow: { fontFamily: fonts.sansSemi, fontSize: 14, color: c.onSurfaceSecondary },
  title: { fontFamily: fonts.display, fontSize: 24, color: c.onSurface },
  h2: { fontFamily: fonts.display, fontSize: 19, color: c.onSurface },
  sub: { fontFamily: fonts.sans, fontSize: 14, color: c.onSurfaceSecondary, flexShrink: 1 },
  body: { fontFamily: fonts.sans, fontSize: 16, color: c.onSurface },
  reason: { fontFamily: fonts.sansBold, fontSize: 16, color: c.onSurface },
  row: { flexDirection: "row", alignItems: "center", gap: 8, flexWrap: "wrap" },
  badge: { flexDirection: "row", alignItems: "center", gap: 6, alignSelf: "flex-start", borderWidth: 1.5, borderRadius: 999, paddingHorizontal: 12, minHeight: 34 },
  badgeText: { fontFamily: fonts.sansBold, fontSize: 15 },
  primary: { minHeight: 80, borderRadius: 12, backgroundColor: c.brand, alignItems: "center", justifyContent: "center", marginTop: 8 },
  primaryText: { fontFamily: fonts.sansBold, fontSize: 20, color: c.onBrand },
  pressed: { opacity: 0.85 },
  ghost: { minHeight: 48, paddingHorizontal: 14, borderRadius: 10, borderWidth: 1, borderColor: c.borderStrong, justifyContent: "center" },
  ghostText: { fontFamily: fonts.sansSemi, fontSize: 15, color: c.onSurface },
  item: { backgroundColor: c.surface, borderRadius: 10, padding: 12, gap: 8 },
  itemText: { fontFamily: fonts.sansBold, fontSize: 15, color: c.onSurface },
  fix: { minHeight: 48, borderRadius: 10, backgroundColor: c.brand, alignItems: "center", justifyContent: "center", paddingHorizontal: 14 },
  fixText: { fontFamily: fonts.sansBold, fontSize: 15, color: c.onBrand },
  report: { minHeight: 80, borderRadius: 12, borderWidth: 2, borderColor: c.error, flexDirection: "row", gap: 10, alignItems: "center", justifyContent: "center", paddingHorizontal: 12 },
  reportText: { fontFamily: fonts.sansBold, fontSize: 17, color: c.error, flexShrink: 1 },
  notice: { borderWidth: 1, borderColor: c.border, borderRadius: 10, padding: 12, gap: 4 },
  unread: { borderColor: c.brand, backgroundColor: c.highlightTint },
}));
