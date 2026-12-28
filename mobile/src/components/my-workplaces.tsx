import { Pressable, Text, View } from "react-native";
import { useRouter } from "expo-router";

import { useCached } from "@/src/cache";
import { StateBadge } from "@/src/components/today";
import { fonts } from "@/src/fonts";
import { makeStyles } from "@/src/theme";

// Assignments grouped Today, Upcoming, Recent, saved on the phone for offline use.
export function MyWorkplaces() {
  const s = useStyles();
  const router = useRouter();
  const { data } = useCached<any>("/siteops/my-work");
  if (!data) return null;
  const groups = ["today", "upcoming", "recent"].filter((g) => data.groups[g]?.length);
  return (
    <View style={s.wrap} testID="my-workplaces">
      <Text style={s.h2}>My {String(data.vocabulary?.workplaces || "workplaces").toLowerCase()}</Text>
      {!groups.length && <Text style={s.sub}>No assignments yet. Your supervisor adds you to a workplace.</Text>}
      {groups.map((g) => (
        <View key={g} style={s.group}><Text style={s.label}>{g[0].toUpperCase() + g.slice(1)}</Text>
          {data.groups[g].map((r: any) => (
            <Pressable key={`${r.site_id}-${r.assignment_id}`} style={({ pressed }) => [s.row, pressed && s.pressed]} onPress={() => router.push(`/work/site/${r.site_id}` as any)} testID={`workplace-row-${r.site_id}`}>
              <Text style={s.name}>{r.name}</Text><Text style={s.sub}>{[r.client, r.address].filter(Boolean).join(" · ")}</Text>
              {r.status === "pending" ? <Text style={s.label}>Waiting for approval</Text> : <StateBadge state={r.state} label={r.state_label} />}
            </Pressable>))}
        </View>))}
    </View>
  );
}

const useStyles = makeStyles((c) => ({
  wrap: { gap: 8 },
  group: { gap: 8 },
  h2: { fontFamily: fonts.display, fontSize: 20, color: c.onSurface },
  label: { fontFamily: fonts.sansSemi, fontSize: 14, color: c.onSurfaceSecondary },
  name: { fontFamily: fonts.sansBold, fontSize: 16, color: c.onSurface },
  sub: { fontFamily: fonts.sans, fontSize: 14, color: c.onSurfaceSecondary },
  row: { borderWidth: 1, borderColor: c.border, borderRadius: 12, padding: 14, gap: 6, minHeight: 64 },
  pressed: { backgroundColor: c.surfaceTertiary },
}));
