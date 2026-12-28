import { Text, View } from "react-native";

import { useCached } from "@/src/cache";
import { fonts } from "@/src/fonts";
import { makeStyles } from "@/src/theme";

// Past ready-to-start check-ins, kept for audits.
export function ReadyHistory() {
  const s = useStyles();
  const { data } = useCached<any>("/shift/ready/history");
  return (
    <View style={s.wrap} testID="ready-history">
      <Text style={s.h2}>Ready to Start History</Text>
      {!data?.rows?.length ? <Text style={s.sub} testID="ready-history-empty">No check-ins in the last 90 days.</Text> : data.rows.slice(0, 30).map((r: any) => (
        <View key={r.date} style={s.row} testID={`ready-history-${r.date}`}>
          <Text style={s.date}>{r.date}</Text>
          <Text style={s.sub}>{r.at ? new Date(r.at).toLocaleTimeString("en-AU", { hour: "numeric", minute: "2-digit" }) : ""} · {r.via === "sign_in" ? `Signed in${r.site ? ` at ${r.site}` : ""}` : "Ready check"}</Text>
        </View>))}
    </View>
  );
}

const useStyles = makeStyles((c) => ({
  wrap: { gap: 6, marginTop: 16 },
  h2: { fontFamily: fonts.display, fontSize: 18, color: c.onSurface },
  row: { borderTopWidth: 1, borderColor: c.border, paddingVertical: 8 },
  date: { fontFamily: fonts.mono, fontSize: 14, color: c.onSurface },
  sub: { fontFamily: fonts.sans, fontSize: 14, color: c.onSurfaceSecondary },
}));
