import { useState } from "react";
import { Linking, Pressable, Text, View } from "react-native";
import QRCode from "react-native-qrcode-svg";
import { Buildings, NavigationArrow, Phone } from "phosphor-react-native";

import { useCached } from "@/src/cache";
import { SiteMap } from "@/src/components/site-map";
import { fonts } from "@/src/fonts";
import { makeStyles } from "@/src/theme";

function Row({ label, value, testID }: { label: string; value?: string | null; testID: string }) {
  const s = useStyles();
  if (!value) return null;
  return <View style={s.row} testID={testID}><Text style={s.label}>{label}</Text><Text style={s.value}>{value}</Text></View>;
}

// Map, client, address, manager, access pass, and a Change switcher for workers on several projects.
export function ProjectCard({ p, projects = [], current, onChange, compact }: { p: any; projects?: any[]; current?: string; onChange?: (id: string) => void; compact?: boolean }) {
  const s = useStyles();
  const [pick, setPick] = useState(false);
  const { data: pass } = useCached<any>("/siteops/passport");
  if (!p) return null;
  return (
    <View style={s.card} testID="project-card">
      {!compact && <View style={s.head}>
        <View style={s.headLeft}><Buildings size={22} color="#ffffff" /><Text style={s.headText}>Project Details</Text></View>
        {projects.length > 1 && <Pressable style={s.change} onPress={() => setPick(!pick)} testID="project-change"><Text style={s.changeText}>Change</Text></Pressable>}
      </View>}
      {pick && projects.map((x) => (
        <Pressable key={x.site_id} style={s.pickRow} onPress={() => { setPick(false); onChange?.(x.site_id); }} testID={`project-pick-${x.site_id}`}>
          <Text style={[s.value, x.site_id === current && s.bold]}>{x.name}{x.group === "upcoming" ? " · upcoming" : ""}</Text></Pressable>))}
      <View style={s.body}>
        {!compact && pass?.qr_code ? (
          <View style={s.pass} testID="project-access-pass"><View style={s.qr}><QRCode value={pass.qr_code} size={72} /></View><Text style={s.passText}>Access Pass</Text></View>) : null}
        <Row label="Project Name" value={p.project_name} testID="project-name" />
        <Row label="Client Name" value={[p.client_name, p.client_abn && `(ABN ${p.client_abn})`].filter(Boolean).join(" ")} testID="project-client" />
        <Row label="Address" value={p.address} testID="project-address" />
        {p.manager_name ? (
          <View style={s.row} testID="project-manager"><Text style={s.label}>Manager</Text>
            <View style={s.flex}><Text style={s.value}>{p.manager_name}</Text>
              {p.manager_phone ? <Pressable style={s.call} onPress={() => Linking.openURL(`tel:${p.manager_phone.replace(/\s/g, "")}`)} testID="project-manager-call"><Phone size={16} /><Text style={s.callText}>{p.manager_phone}</Text></Pressable> : null}</View></View>) : null}
        <Row label="Starts" value={p.start_date && new Date(p.start_date).toLocaleDateString("en-AU", { weekday: "short", day: "numeric", month: "short" })} testID="project-start" />
        <Row label="Site Hours" value={p.access_hours} testID="project-hours" />
        <Row label="Parking" value={p.parking} testID="project-parking" />
        <Row label="PPE" value={(p.ppe || []).join(", ")} testID="project-ppe" />
        {p.map_url ? <SiteMap url={p.map_url} /> : <Text style={s.label}>Map appears once the address is set.</Text>}
        <Pressable style={s.dir} onPress={() => Linking.openURL(p.navigate_url)} testID="project-directions"><NavigationArrow size={20} color="#ffffff" /><Text style={s.dirText}>Directions</Text></Pressable>
      </View>
    </View>
  );
}

const useStyles = makeStyles((c) => ({
  card: { borderWidth: 1, borderColor: c.border, borderRadius: 12, overflow: "hidden" },
  head: { backgroundColor: "#1e1b4b", paddingHorizontal: 14, minHeight: 52, flexDirection: "row", alignItems: "center", justifyContent: "space-between" },
  headLeft: { flexDirection: "row", alignItems: "center", gap: 8 },
  headText: { fontFamily: fonts.display, fontSize: 18, color: "#ffffff" },
  change: { backgroundColor: "rgba(255,255,255,0.16)", borderWidth: 1, borderColor: "rgba(255,255,255,0.4)", borderRadius: 8, minHeight: 40, paddingHorizontal: 14, justifyContent: "center" },
  changeText: { fontFamily: fonts.sansBold, fontSize: 15, color: "#ffffff" },
  pickRow: { minHeight: 48, justifyContent: "center", paddingHorizontal: 14, borderBottomWidth: 1, borderColor: c.border },
  body: { padding: 14, gap: 2 },
  row: { flexDirection: "row", gap: 12, paddingVertical: 8, borderBottomWidth: 1, borderColor: c.border },
  label: { width: 104, fontFamily: fonts.sansSemi, fontSize: 14, color: c.onSurfaceSecondary },
  value: { flex: 1, fontFamily: fonts.sans, fontSize: 15, color: c.onSurface },
  bold: { fontFamily: fonts.sansBold },
  flex: { flex: 1, gap: 6 },
  call: { flexDirection: "row", alignItems: "center", gap: 6, alignSelf: "flex-start", minHeight: 44, paddingHorizontal: 12, borderRadius: 8, borderWidth: 1, borderColor: c.borderStrong },
  callText: { fontFamily: fonts.sansBold, fontSize: 14, color: c.onSurface },
  pass: { flexDirection: "row", alignItems: "center", gap: 12, backgroundColor: "#312e81", borderRadius: 12, padding: 10, marginBottom: 8, alignSelf: "flex-start" },
  qr: { backgroundColor: "#ffffff", padding: 4, borderRadius: 6 },
  passText: { fontFamily: fonts.sansBold, fontSize: 16, color: "#ffffff" },
  dir: { marginTop: 10, minHeight: 48, borderRadius: 10, backgroundColor: c.brand, flexDirection: "row", alignItems: "center", justifyContent: "center", gap: 8 },
  dirText: { fontFamily: fonts.sansBold, fontSize: 16, color: "#ffffff" },
}));
