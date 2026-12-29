import { useState } from "react";
import { Pressable, RefreshControl, ScrollView, Text, View } from "react-native";
import { Certificate, ChalkboardTeacher } from "phosphor-react-native";

import { useCached } from "@/src/cache";
import { Screen } from "@/src/components/screen";
import { LoadState, StackHeader, StaleNote } from "@/src/components/stack";
import { fonts } from "@/src/fonts";
import { makeStyles } from "@/src/theme";

const FILTERS: [string, string][] = [["", "All"], ["induction", "Inductions"], ["toolbox", "Toolbox Talks"]];
const fmt = (v?: string) => (v ? new Date(v).toLocaleDateString("en-AU", { day: "numeric", month: "short", year: "numeric" }) : "-");

// Induction completions and toolbox talk attendance: the team for managers, your own for everyone else.
export default function TrainingRecords() {
  const s = useStyles();
  const [kind, setKind] = useState("");
  const { data: d, loading, error, stale, refresh } = useCached<any>(`/training-records${kind ? `?kind=${kind}` : ""}`);
  const team = d?.scope === "team";
  return (
    <Screen testID="training-records-screen">
      <StackHeader title={team ? "Training Records" : "My Training"} />
      <ScrollView horizontal showsHorizontalScrollIndicator={false} style={s.chipRow} contentContainerStyle={s.chips}>
        {FILTERS.map(([k, l]) => (
          <Pressable key={l} onPress={() => setKind(k)} style={[s.chip, kind === k && s.chipOn]} testID={`training-filter-${k || "all"}`}>
            <Text style={[s.chipText, kind === k && s.chipTextOn]}>{l}</Text>
          </Pressable>
        ))}
      </ScrollView>
      {!d ? <LoadState loading={loading} error={error} onRetry={refresh} /> : (
        <ScrollView contentContainerStyle={s.main} refreshControl={<RefreshControl refreshing={loading} onRefresh={refresh} />}>
          <StaleNote stale={stale} />
          <Text style={s.sub} testID="training-summary">{d.counts.induction} Inductions · {d.counts.toolbox} Toolbox Talks{team ? ` · ${d.counts.people} People` : ""}</Text>
          {d.rows.map((r: any) => {
            const Icon = r.kind === "induction" ? Certificate : ChalkboardTeacher;
            return (
              <View key={`${r.kind}-${r.id}`} style={s.card} testID={`training-row-${r.id}`}>
                <View style={s.row}><Icon size={26} color="#4338ca" /><View style={s.flex}>
                  <Text style={s.name}>{r.title || "Training"}</Text>
                  {team && <Text style={s.body}>{r.person || "-"}</Text>}
                </View></View>
                <Text style={s.sub}>{r.source} · Completed {fmt(r.at)}{r.expires_at ? ` · Valid Until ${fmt(r.expires_at)}` : ""}</Text>
                {r.certificate_id ? <Text style={s.mono}>Certificate {r.certificate_id}</Text> : null}
              </View>);
          })}
          {!d.rows.length && <Text style={s.body} testID="training-empty">No training recorded yet. Completed inductions and toolbox talks will appear here.</Text>}
        </ScrollView>)}
    </Screen>
  );
}

const useStyles = makeStyles((c) => ({
  chipRow: { flexGrow: 0, minHeight: 56 },
  chips: { gap: 8, paddingHorizontal: 16, alignItems: "center" },
  chip: { flexShrink: 0, height: 36, paddingHorizontal: 14, borderRadius: 999, borderWidth: 1, borderColor: c.border, justifyContent: "center" },
  chipOn: { backgroundColor: c.brand, borderColor: c.brand },
  chipText: { fontFamily: fonts.sansSemi, fontSize: 14, color: c.onSurface },
  chipTextOn: { color: "#ffffff" },
  main: { padding: 16, gap: 12, paddingBottom: 48 },
  card: { borderWidth: 1, borderColor: c.border, borderRadius: 12, padding: 14, gap: 6 },
  row: { flexDirection: "row", alignItems: "center", gap: 10 },
  flex: { flex: 1 },
  name: { fontFamily: fonts.sansBold, fontSize: 17, color: c.onSurface },
  body: { fontFamily: fonts.sans, fontSize: 15, color: c.onSurface },
  sub: { fontFamily: fonts.sans, fontSize: 14, color: c.onSurfaceSecondary },
  mono: { fontFamily: fonts.sans, fontSize: 13, color: c.onSurfaceSecondary, letterSpacing: 0.3 },
}));
