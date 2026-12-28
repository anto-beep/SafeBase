import { Text, View } from "react-native";
import QRCode from "react-native-qrcode-svg";

import { useCached } from "@/src/cache";
import { fonts } from "@/src/fonts";
import { makeStyles } from "@/src/theme";

// The card a worker shows at a gate. Rendered from the copy saved on the phone, so it works with no signal.
export function PassportCard() {
  const s = useStyles();
  const { data: p, stale } = useCached<any>("/siteops/passport");
  if (!p) return null;
  return (
    <View style={s.card} testID="passport-card">
      <View style={s.top}>
        {p.qr_code ? <View style={s.qr} testID="passport-qr"><QRCode value={p.qr_code} size={112} /></View> : null}
        <View style={s.flex}><Text style={s.name}>{p.name}</Text><Text style={s.sub}>{[p.job_title, p.employer].filter(Boolean).join(" · ")}</Text>
          {stale && <Text style={s.stale}>Saved copy</Text>}</View>
      </View>
      {p.credentials.map((c: any) => (
        <View key={c.licence_id} style={s.cred} testID={`passport-cred-${c.licence_id}`}>
          <Text style={s.credName}>{String(c.type || "").replace(/_/g, " ")}{c.expiry_date ? ` · expires ${c.expiry_date}` : ""}</Text>
          <Text style={s.sub}>{c.provenance.label}</Text></View>))}
      {!p.credentials.length && <Text style={s.sub}>No credentials yet. Add one from My work.</Text>}
    </View>
  );
}

const useStyles = makeStyles((c) => ({
  card: { borderWidth: 2, borderColor: c.brand, borderRadius: 14, padding: 14, gap: 10 },
  top: { flexDirection: "row", gap: 12, alignItems: "center" },
  qr: { backgroundColor: "#ffffff", padding: 8, borderRadius: 8 },
  flex: { flex: 1 },
  name: { fontFamily: fonts.display, fontSize: 20, color: c.onSurface },
  sub: { fontFamily: fonts.sans, fontSize: 13, color: c.onSurfaceSecondary },
  stale: { fontFamily: fonts.sansSemi, fontSize: 12, color: c.warning },
  cred: { borderTopWidth: 1, borderColor: c.border, paddingTop: 8, gap: 2 },
  credName: { fontFamily: fonts.sansBold, fontSize: 14, color: c.onSurface },
}));
