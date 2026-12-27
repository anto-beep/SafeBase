import { useState } from "react";
import { Pressable, ScrollView, Text, View } from "react-native";
import { useRouter } from "expo-router";
import { CaretDown, CaretRight, LockSimple } from "phosphor-react-native";

import { useCached } from "@/src/cache";
import { Screen } from "@/src/components/screen";
import { LoadState, StackHeader, StaleNote } from "@/src/components/stack";
import { fonts } from "@/src/fonts";
import { makeStyles, useTheme } from "@/src/theme";

// The same groups, colours and items as the web sidebar for this person's industry, role and plan.
const GROUP_COLOR: Record<string, string> = { today: "#4338ca", people: "#0369a1", industry: "#b45309", records: "#047857", risk: "#be123c", insight: "#7c3aed", settings: "#475569" };

export default function AllModules() {
  const s = useStyles();
  const { colors } = useTheme();
  const router = useRouter();
  const { data, error, loading, stale, refresh } = useCached<any>("/capabilities");
  const [open, setOpen] = useState<string | null>(null);
  return (
    <Screen testID="modules-screen">
      <StackHeader eyebrow={data?.industry_label} title="All modules" />
      <StaleNote stale={stale} />
      {!data ? <LoadState loading={loading} error={error} onRetry={refresh} /> : (
        <ScrollView contentContainerStyle={s.main}>
          {data.nav.map((g: any) => (
            <View key={g.key} testID={`modules-group-${g.key}`}>
              <Pressable onPress={() => setOpen(open === g.key ? null : g.key)} style={[s.group, open === g.key && s.groupOpen]} testID={`modules-group-toggle-${g.key}`}>
                <View style={[s.dot, { backgroundColor: GROUP_COLOR[g.key] || colors.brand }]} />
                <Text style={s.groupText}>{g.label}</Text>
                <Text style={s.count}>{g.items.length}</Text>
                {open === g.key ? <CaretDown size={16} color={colors.onSurface} /> : <CaretRight size={16} color={colors.onSurface} />}
              </Pressable>
              {open === g.key && g.items.map((it: any) => (
                <Pressable key={it.key} style={({ pressed }) => [s.item, pressed && s.pressed]} testID={`modules-item-${it.key}`}
                  onPress={() => router.push({ pathname: "/work/web", params: { path: it.path, title: it.label } })}>
                  <Text style={s.itemText}>{it.label}</Text>
                  {it.locked ? <View style={s.lock}><LockSimple size={12} color={colors.onSurface} /><Text style={s.lockText}>{it.locked}</Text></View> : null}
                  {it.badge > 0 && <Text style={s.badge}>{it.badge}</Text>}
                </Pressable>
              ))}
            </View>
          ))}
        </ScrollView>
      )}
    </Screen>
  );
}

const useStyles = makeStyles((c) => ({
  main: { padding: 16, gap: 8, paddingBottom: 48 },
  group: { minHeight: 52, flexDirection: "row", alignItems: "center", gap: 12, paddingHorizontal: 12, borderRadius: 10 },
  groupOpen: { backgroundColor: c.brandSecondary },
  dot: { width: 28, height: 28, borderRadius: 8 },
  groupText: { flex: 1, fontFamily: fonts.sansBold, fontSize: 15, color: c.onSurface, textTransform: "uppercase", letterSpacing: 0.3 },
  count: { fontFamily: fonts.mono, fontSize: 14, color: c.onSurfaceSecondary },
  item: { minHeight: 48, flexDirection: "row", alignItems: "center", gap: 8, paddingLeft: 52, paddingRight: 12, borderBottomWidth: 1, borderColor: c.border },
  pressed: { backgroundColor: c.surfaceTertiary },
  itemText: { flex: 1, fontFamily: fonts.sans, fontSize: 15, color: c.onSurface },
  lock: { flexDirection: "row", alignItems: "center", gap: 4, borderWidth: 1, borderColor: c.borderStrong, borderRadius: 4, paddingHorizontal: 6, height: 22 },
  lockText: { fontFamily: fonts.sansSemi, fontSize: 12, color: c.onSurface },
  badge: { fontFamily: fonts.mono, fontSize: 13, color: c.error, backgroundColor: c.errorTint, paddingHorizontal: 6, borderRadius: 4 },
}));
