import { useCallback, useEffect, useRef, useState } from "react";
import { ActivityIndicator, Linking, Modal, Pressable, RefreshControl, ScrollView, Text, View } from "react-native";
import { useRouter } from "expo-router";
import NetInfo from "@react-native-community/netinfo";
import QRCode from "react-native-qrcode-svg";
import {
  CaretDown, CaretRight, CaretUp, CheckCircle, Clock, IdentificationBadge, Megaphone, NavigationArrow, Package, PenNib, Phone, QrCode, ShieldCheck, Warning, X, XCircle,
} from "phosphor-react-native";

import { api, errText } from "@/src/api";
import { useAuth } from "@/src/auth";
import { useCached } from "@/src/cache";
import { ProjectCard } from "@/src/components/project-card";
import { Screen } from "@/src/components/screen";
import { SiteSheet } from "@/src/components/site-sheet";
import { toast } from "@/src/components/toast";
import { fonts } from "@/src/fonts";
import { newEventId, sendOrQueue } from "@/src/outbox";
import { useTabTop } from "@/src/tab-top";
import { makeStyles, useTheme } from "@/src/theme";
import { storage } from "@/src/utils/storage";

const ICON: Record<string, any> = { cleared: CheckCircle, cleared_with_conditions: ShieldCheck, on_hold: Clock, blocked: XCircle };

export function StateBadge({ state, label, testID, onDark }: { state: string; label: string; testID?: string; onDark?: boolean }) {
  const s = useStyles();
  const { colors } = useTheme();
  const tone = state === "cleared" ? colors.brand : state === "blocked" ? colors.error : colors.warning;
  const Icon = ICON[state] || XCircle;
  return (
    <View style={[s.badge, { borderColor: tone }, onDark && s.badgeOnDark]} testID={testID}>
      <Icon size={16} weight="fill" color={tone} /><Text style={[s.badgeText, { color: tone }]}>{label}</Text>
    </View>
  );
}

export async function fixItem(r: any, reload: () => void, router: any) {
  const a = r.action || {};
  try {
    if (a.type === "ack") await api("/siteops/ack", { method: "POST", body: { doc_type: a.doc_type, doc_id: a.doc_id } });
    else if (a.type === "notice") await api(`/siteops/notices/${a.notice_id}/read`, { method: "POST", body: { acknowledge: true } });
    else if (a.type === "declaration") await api("/siteops/declarations", { method: "POST", body: { outcome: "fit" } });
    else if (r.path === "/dashboard/passport" || r.path === "/dashboard/my-credentials") return router.push("/work/credentials");
    else if (r.path?.startsWith("/dashboard/swms-sign/")) return router.push(`/work/swms-sign/${r.path.split("/").pop()}` as any);
    else if (r.path?.startsWith("/dashboard/packs/")) return router.push(`/work/pack/${r.path.split("/").pop()}` as any);
    else if (r.path) return router.push({ pathname: "/work/web", params: { path: r.path, title: r.fix } });
    toast.success("Done");
    reload();
  } catch (e) { toast.error(errText((e as any)?.detail)); }
}

// The one sign-in used by Today and My Work, online or offline.
export async function signAt(site: { site_id: string; name: string }, direction: "in" | "out", label: string, cleared: boolean) {
  const net = await NetInfo.fetch();
  const r = await sendOrQueue("signin" as any, `${label} at ${site.name}`, "/siteops/signin",
    { site_id: site.site_id, method: "tap_today", direction, client_event_id: newEventId(), occurred_at: new Date().toISOString(),
      captured_offline: net.isConnected === false, snapshot_result: cleared ? "cleared" : "not_cleared" });
  toast.success(r === "queued" ? "Saved on this phone. It will sync when you have signal." : direction === "out" ? `Signed out of ${site.name}` : `Signed in at ${site.name}`);
}

export const PROJECT_KEY = "sb_project";

// Today: one calm flow. Status and sign-in, quick actions, what needs attention, then details folded away.
export function TodayScreen() {
  const s = useStyles();
  const { colors } = useTheme();
  const router = useRouter();
  const { user } = useAuth();
  const [pick, setPick] = useState<string | null>(null);
  useEffect(() => { storage.getItem(PROJECT_KEY, "").then((v: any) => setPick(v || "")); }, []);
  const { data: d, loading, stale, refresh } = useCached<any>(pick === null ? null : `/siteops/today${pick ? `?site_id=${pick}` : ""}`);
  const { data: creds, refresh: rCreds } = useCached<any>("/me/credentials");
  const { data: packs, refresh: rPacks } = useCached<any[]>("/packs/mine/list");
  const { data: swms, refresh: rSwms } = useCached<any[]>("/swms-sign/mine");
  const [busy, setBusy] = useState(false);
  const [sheet, setSheet] = useState(false);
  const [pass, setPass] = useState(false);
  const [more, setMore] = useState(false);
  const { data: passport } = useCached<any>("/siteops/passport");
  const scroll = useRef<any>(null);
  useTabTop("index", useCallback(() => scroll.current?.scrollTo({ y: 0, animated: false }), []));
  const all = () => { refresh(); rCreds(); rPacks(); rSwms(); };
  const choose = (sid: string) => { storage.setItem(PROJECT_KEY, sid); setPick(sid); setSheet(false); };
  const c = d?.context;
  const p = c?.project;
  const act = async () => {
    setBusy(true);
    try { await signAt(c, d.primary_action.key === "sign_out" ? "out" : "in", d.primary_action.label, d.clearance?.state === "cleared"); refresh(); }
    catch (e) { toast.error(errText((e as any)?.detail)); } finally { setBusy(false); }
  };
  if (!d && (loading || pick === null)) return <View style={s.center}><ActivityIndicator color={colors.brand} /></View>;

  const attention: { key: string; icon: any; title: string; sub?: string; tone: "warn" | "info"; onPress: () => void }[] = [];
  (d?.before_you_start || []).forEach((r: any, i: number) => attention.push({ key: `b${i}`, icon: Warning, title: r.label, sub: r.fix, tone: "warn", onPress: () => fixItem(r, all, router) }));
  (swms || []).filter((x) => !x.signed && !attention.some((a) => a.title.includes(x.title))).forEach((x) => attention.push({ key: `s${x.swms_id}`, icon: PenNib, title: x.changed ? `SWMS changed: ${x.title}` : `Sign SWMS: ${x.title}`, sub: `Version ${x.version}`, tone: "warn", onPress: () => router.push(`/work/swms-sign/${x.swms_id}` as any) }));
  (packs || []).filter((x) => !x.complete).forEach((x) => attention.push({ key: `p${x.pack_id}`, icon: Package, title: x.title, sub: `${x.done} of ${x.total} done${x.start_date ? ` · starts ${new Date(x.start_date).toLocaleDateString("en-AU", { day: "numeric", month: "short" })}` : ""}`, tone: "info", onPress: () => router.push(`/work/pack/${x.pack_id}` as any) }));
  const renew = (creds?.credentials || []).filter((x: any) => x.can_renew);
  if (renew.length) for (let k = attention.length - 1; k >= 0; k -= 1) if ((d?.before_you_start || [])[Number(attention[k].key.slice(1))]?.kind === "credential" && attention[k].key.startsWith("b")) attention.splice(k, 1);
  renew.forEach((x: any) => attention.push({ key: `c${x.licence_id}`, icon: IdentificationBadge, title: `${x.type} ${x.status === "expired" ? "has expired" : "expires soon"}`, sub: "Tap to renew: retake the photo", tone: x.status === "expired" ? "warn" : "info", onPress: () => router.push({ pathname: "/work/credential", params: { renew: x.licence_id, type: x.type } }) }));
  const first = (user?.name || "").split(" ")[0];
  const quick = [
    { k: "directions", label: "Directions", Icon: NavigationArrow, on: () => Linking.openURL(p?.navigate_url || `https://www.google.com/maps/search/?api=1&query=${encodeURIComponent(c?.address || "")}`), show: !!c },
    { k: "call", label: "Call Manager", Icon: Phone, on: () => Linking.openURL(`tel:${(p?.manager_phone || "").replace(/\s/g, "")}`), show: !!p?.manager_phone },
    { k: "pass", label: "Access Pass", Icon: QrCode, on: () => setPass(true), show: !!passport?.qr_code },
    { k: "report", label: "Report", Icon: Warning, on: () => router.navigate("/report" as any), show: true, danger: true },
  ].filter((q) => q.show);

  return (
    <>
      <ScrollView ref={scroll} contentContainerStyle={s.main} refreshControl={<RefreshControl refreshing={loading} onRefresh={all} />} testID="today-scroll">
        <View>
          <Text style={s.hello} testID="today-greeting">G'day{first ? `, ${first}` : ""}</Text>
          <Text style={s.date}>{new Date().toLocaleDateString("en-AU", { weekday: "long", day: "numeric", month: "long" })}{stale ? " · saved copy" : ""}</Text>
        </View>

        <View style={s.hero} testID="today-context">
          {c ? (
            <>
              <View style={s.heroTop}>
                <Text style={s.heroEyebrow}>{d.vocabulary?.workplace || "Site"} Today</Text>
                {(d.projects || []).length > 1 && <Pressable onPress={() => setSheet(true)} style={s.chip} testID="today-change"><Text style={s.chipText}>Change</Text><CaretDown size={14} color="#ffffff" /></Pressable>}
              </View>
              <Text style={s.heroTitle} numberOfLines={2} testID="today-context-title">{p?.project_name || c.name}</Text>
              {c.address ? <Text style={s.heroSub} numberOfLines={1}>{c.address}</Text> : null}
              <View style={s.heroRow}>
                <StateBadge state={d.clearance.state} label={d.clearance.label} testID="today-state" onDark />
                {d.signed_in && <Text style={s.heroSub}>Signed in {new Date(d.signed_in.occurred_at).toLocaleTimeString("en-AU", { hour: "numeric", minute: "2-digit" })}</Text>}
              </View>
              <Pressable onPress={act} disabled={busy} style={({ pressed }) => [s.primary, pressed && s.pressed]} testID="today-primary-action">
                {busy ? <ActivityIndicator color={colors.brand} /> : <Text style={s.primaryText}>{String(d.primary_action.label).replace(/\b\w/g, (m) => m.toUpperCase())}</Text>}</Pressable>
            </>
          ) : (
            <>
              <Text style={s.heroEyebrow}>Today</Text>
              <Text style={s.heroTitle} testID="today-nothing">No site scheduled today</Text>
              <Text style={s.heroSub}>{(d?.projects || []).length ? "Working somewhere? Pick the site to sign in." : "Your supervisor adds you to a site. Your credentials are below."}</Text>
              {(d?.projects || []).length > 0 && <Pressable onPress={() => setSheet(true)} style={s.primary} testID="today-choose-site"><Text style={s.primaryText}>Choose A Site</Text></Pressable>}
            </>
          )}
        </View>

        {quick.length > 0 && <View style={s.quick} testID="today-quick">{quick.map((q) => (
          <Pressable key={q.k} onPress={q.on} style={({ pressed }) => [s.quickItem, pressed && s.pressed]} testID={`today-quick-${q.k}`}>
            <View style={[s.quickIcon, q.danger && s.quickDanger]}><q.Icon size={22} color={q.danger ? colors.error : colors.brand} weight="duotone" /></View>
            <Text style={s.quickText} numberOfLines={1}>{q.label}</Text></Pressable>))}</View>}

        <View style={s.section} testID="today-attention">
          <View style={s.sectionHead}><Text style={s.h2}>Needs Your Attention</Text>{attention.length > 0 && <View style={s.count}><Text style={s.countText}>{attention.length}</Text></View>}</View>
          {attention.length ? attention.map((a) => (
            <Pressable key={a.key} onPress={a.onPress} style={({ pressed }) => [s.row, pressed && s.pressed]} testID={`attention-${a.key}`}>
              <View style={[s.rowIcon, a.tone === "warn" ? s.warnIcon : s.infoIcon]}><a.icon size={20} color={a.tone === "warn" ? colors.warning : colors.brand} weight="duotone" /></View>
              <View style={s.flex}><Text style={s.rowTitle} numberOfLines={2}>{a.title}</Text>{a.sub ? <Text style={s.sub} numberOfLines={1}>{a.sub}</Text> : null}</View>
              <CaretRight size={18} color={colors.onSurfaceSecondary} />
            </Pressable>)) : (
            <View style={[s.row, s.allClear]} testID="today-all-clear"><CheckCircle size={22} weight="fill" color={colors.brand} /><Text style={s.rowTitle}>You are all clear. Nothing needs doing.</Text></View>)}
        </View>

        {p && (
          <View style={s.section}>
            <Pressable onPress={() => setMore(!more)} style={s.fold} testID="today-project-toggle">
              <View style={s.flex}><Text style={s.h2}>Project Details</Text>
                <Text style={s.sub} numberOfLines={1}>{[p.client_name, p.start_date && `Starts ${new Date(p.start_date).toLocaleDateString("en-AU", { day: "numeric", month: "short" })}`, p.access_hours].filter(Boolean).join(" · ")}</Text></View>
              {more ? <CaretUp size={20} color={colors.onSurface} /> : <CaretDown size={20} color={colors.onSurface} />}
            </Pressable>
            {more && <ProjectCard p={p} compact />}
          </View>)}

        <Pressable onPress={() => router.push("/work/credentials" as any)} style={({ pressed }) => [s.row, pressed && s.pressed]} testID="today-credentials">
          <View style={[s.rowIcon, s.infoIcon]}><IdentificationBadge size={20} color={colors.brand} weight="duotone" /></View>
          <View style={s.flex}><Text style={s.rowTitle}>My Credentials</Text>
            <Text style={s.sub}>{creds ? `${creds.counts.total} on file${creds.counts.expired ? ` · ${creds.counts.expired} expired` : ""}${creds.counts.expiring ? ` · ${creds.counts.expiring} expiring` : ""}${creds.counts.pending ? ` · ${creds.counts.pending} waiting` : ""}` : "Loading…"}</Text></View>
          <CaretRight size={18} color={colors.onSurfaceSecondary} />
        </Pressable>

        {d?.notices?.length > 0 && (
          <View style={s.section} testID="today-notices"><View style={s.sectionHead}><Megaphone size={20} color={colors.onSurface} /><Text style={s.h2}>Notices</Text></View>
            {d.notices.map((n: any) => (
              <Pressable key={n.notice_id} style={[s.notice, !n.read && s.unread]} onPress={() => api(`/siteops/notices/${n.notice_id}/read`, { method: "POST", body: { acknowledge: n.requires_ack } }).then(refresh)} testID={`today-notice-${n.notice_id}`}>
                <Text style={s.rowTitle}>{n.read ? "" : "Unread · "}{n.title}</Text><Text style={s.sub}>{n.body}</Text></Pressable>))}</View>)}
      </ScrollView>

      <SiteSheet open={sheet} title="Choose Your Site" current={c?.site_id} onClose={() => setSheet(false)} onPick={(r) => choose(r.site_id)} />
      <Modal visible={pass} transparent animationType="fade" onRequestClose={() => setPass(false)}>
        <Pressable style={s.passBack} onPress={() => setPass(false)} testID="access-pass-modal">
          <View style={s.passCard}>
            <Pressable onPress={() => setPass(false)} style={s.passClose} testID="access-pass-close"><X size={22} color={colors.onSurface} /></Pressable>
            <Text style={s.h2}>Access Pass</Text>
            {passport?.qr_code ? <View style={s.qr}><QRCode value={passport.qr_code} size={200} /></View> : null}
            <Text style={s.rowTitle}>{passport?.name}</Text><Text style={s.sub}>{[passport?.job_title, passport?.employer].filter(Boolean).join(" · ")}</Text>
          </View>
        </Pressable>
      </Modal>
    </>
  );
}

export default function TodayRoute() {
  return <Screen testID="today-screen"><TodayScreen /></Screen>;
}

const useStyles = makeStyles((c) => ({
  main: { padding: 16, gap: 16, paddingBottom: 48 },
  center: { flex: 1, alignItems: "center", justifyContent: "center" },
  hello: { fontFamily: fonts.display, fontSize: 26, color: c.onSurface },
  date: { fontFamily: fonts.sans, fontSize: 14, color: c.onSurfaceSecondary, marginTop: 2 },
  hero: { backgroundColor: c.brand, borderRadius: 20, padding: 18, gap: 8 },
  heroTop: { flexDirection: "row", alignItems: "center", justifyContent: "space-between" },
  heroEyebrow: { fontFamily: fonts.sansSemi, fontSize: 13, color: "rgba(255,255,255,0.8)", textTransform: "uppercase", letterSpacing: 0.6 },
  heroTitle: { fontFamily: fonts.display, fontSize: 24, color: "#ffffff" },
  heroSub: { fontFamily: fonts.sans, fontSize: 14, color: "rgba(255,255,255,0.85)", flexShrink: 1 },
  heroRow: { flexDirection: "row", alignItems: "center", gap: 10, flexWrap: "wrap", marginTop: 2 },
  chip: { flexDirection: "row", alignItems: "center", gap: 4, minHeight: 36, paddingHorizontal: 12, borderRadius: 999, borderWidth: 1, borderColor: "rgba(255,255,255,0.45)", backgroundColor: "rgba(255,255,255,0.14)" },
  chipText: { fontFamily: fonts.sansBold, fontSize: 14, color: "#ffffff" },
  badge: { flexDirection: "row", alignItems: "center", gap: 6, alignSelf: "flex-start", borderWidth: 1.5, borderRadius: 999, paddingHorizontal: 10, minHeight: 30 },
  badgeOnDark: { backgroundColor: "#ffffff", borderColor: "#ffffff" },
  badgeText: { fontFamily: fonts.sansBold, fontSize: 14 },
  primary: { minHeight: 52, borderRadius: 12, backgroundColor: "#ffffff", alignItems: "center", justifyContent: "center", marginTop: 8 },
  primaryText: { fontFamily: fonts.sansBold, fontSize: 17, color: c.brand },
  pressed: { opacity: 0.85 },
  quick: { flexDirection: "row", gap: 8 },
  quickItem: { flex: 1, alignItems: "center", gap: 6, paddingVertical: 10, borderRadius: 14, borderWidth: 1, borderColor: c.border, backgroundColor: c.surface },
  quickIcon: { width: 40, height: 40, borderRadius: 12, backgroundColor: c.brandSecondary, alignItems: "center", justifyContent: "center" },
  quickDanger: { backgroundColor: c.errorTint },
  quickText: { fontFamily: fonts.sansSemi, fontSize: 12, color: c.onSurface },
  section: { gap: 8 },
  sectionHead: { flexDirection: "row", alignItems: "center", gap: 8 },
  h2: { fontFamily: fonts.display, fontSize: 19, color: c.onSurface },
  count: { minWidth: 24, height: 24, borderRadius: 12, backgroundColor: c.highlight, alignItems: "center", justifyContent: "center", paddingHorizontal: 6 },
  countText: { fontFamily: fonts.sansBold, fontSize: 13, color: "#1E1B4B" },
  row: { flexDirection: "row", alignItems: "center", gap: 12, minHeight: 64, borderRadius: 14, borderWidth: 1, borderColor: c.border, backgroundColor: c.surface, paddingHorizontal: 14, paddingVertical: 10 },
  allClear: { backgroundColor: c.brandSecondary, borderColor: c.brandSecondary },
  rowIcon: { width: 38, height: 38, borderRadius: 10, alignItems: "center", justifyContent: "center" },
  warnIcon: { backgroundColor: c.highlightTint },
  infoIcon: { backgroundColor: c.brandSecondary },
  flex: { flex: 1 },
  rowTitle: { fontFamily: fonts.sansBold, fontSize: 15, color: c.onSurface, flexShrink: 1 },
  sub: { fontFamily: fonts.sans, fontSize: 13, color: c.onSurfaceSecondary, flexShrink: 1 },
  fold: { flexDirection: "row", alignItems: "center", gap: 8, minHeight: 56, borderRadius: 14, borderWidth: 1, borderColor: c.border, backgroundColor: c.surface, paddingHorizontal: 14 },
  notice: { borderWidth: 1, borderColor: c.border, borderRadius: 12, padding: 12, gap: 4 },
  unread: { borderColor: c.highlight, backgroundColor: c.highlightTint },
  passBack: { flex: 1, backgroundColor: "rgba(15,23,42,0.55)", alignItems: "center", justifyContent: "center", padding: 24 },
  passCard: { backgroundColor: c.surface, borderRadius: 20, padding: 24, alignItems: "center", gap: 10, width: "100%", maxWidth: 360 },
  passClose: { position: "absolute", top: 8, right: 8, width: 44, height: 44, alignItems: "center", justifyContent: "center" },
  qr: { backgroundColor: "#ffffff", padding: 12, borderRadius: 12 },
}));
