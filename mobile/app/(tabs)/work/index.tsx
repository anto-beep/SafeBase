import { useCallback, useEffect, useRef, useState, type ReactNode } from "react";
import { ActivityIndicator, Modal, Pressable, RefreshControl, ScrollView, Text, View } from "react-native";
import { KeyboardAvoidingView } from "react-native-keyboard-controller";
import { Platform } from "react-native";
import { useRouter } from "expo-router";
import { ChatCircleText, Check, ClipboardText, FileText, GraduationCap, IdentificationBadge, ListChecks, MapPin, SignOut, SquaresFour, Wrench } from "phosphor-react-native";

import { api, errText, NetworkError } from "@/src/api";
import { useAuth } from "@/src/auth";
import { Screen } from "@/src/components/screen";
import { BrandLogo } from "@/src/components/brand-logo";
import { toast } from "@/src/components/toast";
import { Button, Eyebrow, Field } from "@/src/components/ui";
import { useCached, useNavKeys } from "@/src/cache";
import { MyWorkplaces } from "@/src/components/my-workplaces";
import { SiteSheet } from "@/src/components/site-sheet";
import { PROJECT_KEY, signAt } from "@/src/components/today";
import { fonts } from "@/src/fonts";
import { newEventId, sendOrQueue } from "@/src/outbox";
import { makeStyles, useTheme } from "@/src/theme";
import { useTabTop } from "@/src/tab-top";
import { storage } from "@/src/utils/storage";

const CACHE_KEY = "sb_cache_worker";
const auDate = (v?: string) => (v ? new Date(v).toLocaleDateString("en-AU") : "—");
const auDateTime = (v?: string) => (v ? new Date(v).toLocaleString("en-AU") : "TBC");

function Section({ title, children }: { title: string; children: ReactNode }) {
  const s = useStyles();
  return <View style={s.section}><Eyebrow tone="warning">{title}</Eyebrow>{children}</View>;
}

function Row({ icon, title, sub, tone, testID }: { icon: ReactNode; title: string; sub: string; tone?: "danger" | "warning"; testID?: string }) {
  const s = useStyles();
  return (
    <View style={[s.row, tone === "danger" && s.rowDanger, tone === "warning" && s.rowWarning]} testID={testID}>
      <View style={s.rowHead}>{icon}<Text style={s.rowTitle} numberOfLines={1}>{title}</Text></View>
      <Text style={s.rowSub}>{sub}</Text>
    </View>
  );
}

// Native field tools, shown only when this person's industry, role and plan include them (same rules as the web menu).
const TOOLS = [
  { key: "swms", label: "SWMS", sub: "Read and sign", path: "/work/swms", Icon: FileText },
  { key: "assets", label: "Pre-start", sub: "Assets and Do Not Operate", path: "/work/assets", Icon: Wrench },
  { key: "toolbox", label: "Toolbox talks", sub: "Record attendance", path: "/work/toolbox", Icon: ChatCircleText },
  { key: "inspections", feature: "inspection_checklists", label: "Inspection", sub: "Fill in on site", path: "/work/inspections/new", Icon: ClipboardText },
  { key: "actions", label: "Actions", sub: "Update and close", path: "/work/actions", Icon: ListChecks },
  { key: "my_work", id: "my_credentials", label: "My Credentials", sub: "Every licence and ticket, renew in one tap", path: "/work/credentials", Icon: IdentificationBadge },
  { key: "my_work", id: "upload_licence", label: "Upload Licence", sub: "Photograph it for approval", path: "/work/credential", Icon: IdentificationBadge },
];

function Tools() {
  const s = useStyles();
  const { colors } = useTheme();
  const router = useRouter();
  const { caps, keys } = useNavKeys();
  const feats = new Set<string>(caps?.enabled_features || []);
  const shown = TOOLS.filter((t) => keys.has(t.key) || (t.feature && feats.has(t.feature)));
  return (
    <Section title="My work">
      <View style={s.tiles}>
        {shown.map(({ key, id, label, sub, path, Icon }: any) => (
          <Pressable key={id || key} style={({ pressed }) => [s.tile, pressed && s.pressed]} onPress={() => router.push(path as any)} testID={`work-tile-${id || key}`}>
            <Icon size={24} weight="duotone" color={colors.brand} />
            <Text style={s.tileTitle}>{label}</Text>
            <Text style={s.tileSub}>{sub}</Text>
          </Pressable>
        ))}
        <Pressable style={({ pressed }) => [s.tile, s.tileAll, pressed && s.pressed]} onPress={() => router.push("/work/modules")} testID="work-tile-all">
          <SquaresFour size={24} weight="duotone" color={colors.brand} />
          <Text style={s.tileTitle}>All modules</Text>
          <Text style={s.tileSub}>Every category, as on web</Text>
        </Pressable>
      </View>
    </Section>
  );
}

export default function MobileWorker() {
  const s = useStyles();
  const { colors } = useTheme();
  const { logout } = useAuth();
  const [data, setData] = useState<any>(null);
  const [history, setHistory] = useState<any[]>([]);
  const [refreshing, setRefreshing] = useState(false);
  const [checkinOpen, setCheckinOpen] = useState(false);
  const [saving, setSaving] = useState(false);
  const router = useRouter();
  const scroll = useRef<any>(null);
  useTabTop("work", useCallback(() => scroll.current?.scrollTo({ y: 0, animated: false }), []));

  const load = useCallback(async () => {
    try {
      const [sum, h] = await Promise.all([api("/worker/my-summary"), api("/worker/checkins")]);
      setData(sum); setHistory(h);
      storage.setItem(CACHE_KEY, JSON.stringify({ sum, h }));
    } catch (e) {
      const cached = await storage.getItem(CACHE_KEY, null);
      if (cached) { const c = JSON.parse(String(cached)); setData(c.sum); setHistory(c.h); }
      else setData({ error: e instanceof NetworkError ? "offline" : "error" });
    }
  }, []);

  useEffect(() => { load(); }, [load]);

  const { data: today, refresh: rToday } = useCached<any>("/siteops/today");
  const signed = today?.signed_in;
  const signIn = async (r: any) => {
    setCheckinOpen(false); setSaving(true);
    try { await signAt({ site_id: r.site_id, name: r.name }, "in", today?.vocabulary?.sign_in || "Sign in", r.state === "cleared"); storage.setItem(PROJECT_KEY, r.site_id); rToday(); load(); }
    catch (e) { toast.error(errText((e as any)?.detail)); } finally { setSaving(false); }
  };
  const signOut = async () => {
    setSaving(true);
    try { await signAt({ site_id: signed.site_id, name: signed.site_name || "site" }, "out", "Sign out", true); rToday(); load(); }
    catch (e) { toast.error(errText((e as any)?.detail)); } finally { setSaving(false); }
  };

  if (!data) return <Screen><View style={s.center}><ActivityIndicator color={colors.brand} /><Text style={s.rowSub}>Loading…</Text></View></Screen>;
  if (data.error) {
    return (
      <Screen>
        <View style={s.center} testID="worker-error">
          <Text style={s.modalTitle}>{data.error === "offline" ? "No connection" : "Could not load"}</Text>
          <Text style={s.rowSub}>Pull down or tap below to try again.</Text>
          <Button title="Try again" onPress={() => { setData(null); load(); }} testID="worker-retry" />
        </View>
      </Screen>
    );
  }

  return (
    <Screen testID="mobile-worker-page">
      <View style={s.header}>
        <View style={s.headLeft}>
          <BrandLogo />
          <View>
            <Eyebrow tone="warning">My SafeBase</Eyebrow>
            <Text style={s.name} testID="mobile-worker-name">{data.name}</Text>
          </View>
        </View>
        <Pressable onPress={logout} style={s.iconBtn} testID="mobile-worker-logout" accessibilityLabel="Log out"><SignOut size={20} color={colors.onSurface} /></Pressable>
      </View>

      <ScrollView ref={scroll} contentContainerStyle={s.main} refreshControl={<RefreshControl refreshing={refreshing} onRefresh={async () => { setRefreshing(true); await load(); setRefreshing(false); }} />}>
        <Pressable onPress={() => (signed ? signOut() : setCheckinOpen(true))} disabled={saving} testID="mobile-checkin-btn" style={({ pressed }) => [s.checkin, pressed && s.pressed]}>
          <MapPin size={24} weight="fill" color="#ffffff" />
          <View style={{ flex: 1 }}>
            <Text style={s.checkinTitle}>{signed ? `Sign Out Of ${signed.site_name || "Site"}` : today?.vocabulary?.sign_in ? today.vocabulary.sign_in.replace(/\b\w/g, (m: string) => m.toUpperCase()) : "Sign In To Site"}</Text>
            <Text style={s.checkinSub}>{signed ? `Signed in at ${new Date(signed.occurred_at).toLocaleTimeString("en-AU", { hour: "numeric", minute: "2-digit" })}` : "Choose from your sites"}</Text>
          </View>
          {saving ? <ActivityIndicator color="#ffffff" /> : null}
        </Pressable>
        <SiteSheet open={checkinOpen} title="Sign In To Which Site?" onClose={() => setCheckinOpen(false)} onPick={signIn} />

        <MyWorkplaces />
        <Tools />

        <Section title="My licences">
          {data.licences_total === 0 ? (
            <View style={s.empty}><Text style={s.rowSub}>No licences on file. Ask your supervisor to add them.</Text></View>
          ) : data.licences_expiring_soon.length === 0 ? (
            <View style={[s.empty, s.okBox]}><Check weight="bold" size={16} color={colors.success} /><Text style={s.okText}>All {data.licences_total} licences valid.</Text></View>
          ) : data.licences_expiring_soon.map((lic: any, i: number) => (
            <Row key={i} testID={`licence-${i}`} tone={lic.days_to_expiry < 0 ? "danger" : "warning"} icon={<IdentificationBadge weight="duotone" size={16} color={colors.onSurface} />}
              title={lic.licence_type || "Licence"} sub={`${lic.days_to_expiry < 0 ? `Expired ${Math.abs(lic.days_to_expiry)}d ago` : `Expires in ${lic.days_to_expiry}d`} · ${lic.expiry_date}`} />
          ))}
        </Section>

        <Section title="Upcoming toolbox talks">
          {data.upcoming_toolbox.length === 0 ? <View style={s.empty}><Text style={s.rowSub}>Nothing scheduled.</Text></View>
            : data.upcoming_toolbox.map((t: any, i: number) => (
              <Row key={i} icon={<ChatCircleText weight="duotone" size={16} color={colors.onSurface} />} title={t.topic || t.title || "Talk"} sub={`${auDateTime(t.scheduled_at)} · ${t.site || "—"}`} />
            ))}
        </Section>

        <Section title="Recent SWMS">
          {data.recent_swms.length === 0 ? <View style={s.empty}><Text style={s.rowSub}>No SWMS issued yet.</Text></View>
            : data.recent_swms.slice(0, 3).map((d: any) => (
              <Row key={d.document_id} icon={<FileText weight="duotone" size={16} color={colors.onSurface} />} title={d.title} sub={`${d.trade} · ${auDate(d.created_at)}`} />
            ))}
        </Section>

        <Section title="My training">
          {data.my_courses.length === 0 ? (
            <Pressable onPress={() => router.push({ pathname: "/work/web", params: { path: "/dashboard/academy", title: "Academy" } })} style={s.academy} testID="browse-academy-link"><Text style={s.academyText}>Browse academy →</Text></Pressable>
          ) : data.my_courses.map((c: any) => (
            <Row key={c.enrolment_id} icon={<GraduationCap weight="duotone" size={16} color={colors.onSurface} />} title={c.course_title} sub={`${c.progress_pct}% · ${c.status}`} />
          ))}
        </Section>

        {history.length > 0 && (
          <Section title="Recent check-ins">
            {history.slice(0, 5).map((h) => (
              <View key={h.checkin_id} style={s.row} testID={`checkin-${h.checkin_id}`}>
                <Text style={s.rowSub}><Text style={s.strong}>{h.site}</Text>, {new Date(h.timestamp).toLocaleString("en-AU")}</Text>
              </View>
            ))}
          </Section>
        )}
      </ScrollView>

    </Screen>
  );
}

const useStyles = makeStyles((c) => ({
  center: { flex: 1, alignItems: "center", justifyContent: "center", gap: 12, padding: 32 },
  header: { flexDirection: "row", alignItems: "center", justifyContent: "space-between", paddingHorizontal: 16, paddingVertical: 12, borderBottomWidth: 1, borderColor: c.border, backgroundColor: c.surface },
  headLeft: { flexDirection: "row", alignItems: "center", gap: 8 },
  hat: { width: 36, height: 36, backgroundColor: c.highlightTint, alignItems: "center", justifyContent: "center" },
  name: { fontFamily: fonts.display, fontSize: 15, color: c.onSurface },
  iconBtn: { width: 44, height: 44, alignItems: "center", justifyContent: "center", borderRadius: 10 },
  main: { paddingHorizontal: 16, paddingTop: 24, paddingBottom: 48, gap: 32 },
  checkin: { backgroundColor: c.brand, borderRadius: 16, minHeight: 64, paddingHorizontal: 16, paddingVertical: 12, flexDirection: "row", alignItems: "center", gap: 12 },
  pressed: { opacity: 0.9, transform: [{ scale: 0.99 }] },
  checkinTitle: { fontFamily: fonts.sansBold, fontSize: 17, color: "#ffffff" },
  checkinSub: { fontFamily: fonts.sans, fontSize: 13, color: "rgba(255,255,255,0.85)" },
  section: { gap: 8 },
  empty: { borderWidth: 1, borderColor: c.border, padding: 12, flexDirection: "row", alignItems: "center", gap: 8 },
  okBox: { borderColor: "rgba(16,185,129,0.3)" },
  okText: { fontFamily: fonts.sans, fontSize: 14, color: c.success },
  row: { borderWidth: 1, borderColor: c.border, padding: 12 },
  rowDanger: { borderColor: "#EF4444", backgroundColor: c.errorTint },
  rowWarning: { borderColor: "rgba(138,58,6,0.5)", backgroundColor: c.warningTint },
  rowHead: { flexDirection: "row", alignItems: "center", gap: 8 },
  rowTitle: { fontFamily: fonts.sansBold, fontSize: 14, color: c.onSurface, flex: 1 },
  rowSub: { fontFamily: fonts.sans, fontSize: 14, color: c.onSurfaceSecondary, marginTop: 4 },
  strong: { fontFamily: fonts.sansBold, color: c.onSurface },
  academy: { borderWidth: 1, borderColor: "rgba(138,58,6,0.5)", padding: 12, alignItems: "center" },
  academyText: { fontFamily: fonts.sansSemi, fontSize: 14, color: c.warning },
  tiles: { flexDirection: "row", flexWrap: "wrap", gap: 8 },
  tile: { width: "48.5%", minHeight: 104, borderWidth: 1, borderColor: c.border, borderRadius: 12, padding: 14, gap: 4, backgroundColor: c.surface },
  tileAll: { backgroundColor: c.brandSecondary, borderColor: c.brand200 },
  tileTitle: { fontFamily: fonts.sansBold, fontSize: 15, color: c.onSurface, marginTop: 4 },
  tileSub: { fontFamily: fonts.sans, fontSize: 13, color: c.onSurfaceSecondary },
  overlay: { flex: 1, backgroundColor: "rgba(22,32,43,0.45)", justifyContent: "center", padding: 24 },
  modal: { backgroundColor: c.surface, borderRadius: 10, borderWidth: 1, borderColor: c.borderStrong, padding: 24, gap: 12 },
  modalTitle: { fontFamily: fonts.display, fontSize: 24, color: c.onSurface },
  modalBtns: { flexDirection: "row", justifyContent: "flex-end", gap: 8, paddingTop: 8 },
}));
