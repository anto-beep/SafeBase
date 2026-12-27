import { FlatList, Pressable, Text, View } from "react-native";
import { useRouter } from "expo-router";
import { CaretRight, Prohibit } from "phosphor-react-native";

import { useCached } from "@/src/cache";
import { Screen } from "@/src/components/screen";
import { Empty, LoadState, StackHeader, StaleNote } from "@/src/components/stack";
import { fonts } from "@/src/fonts";
import { auDate, svc } from "@/src/format";
import { makeStyles, useTheme } from "@/src/theme";


export default function AssetList() {
  const s = useStyles();
  const { colors } = useTheme();
  const router = useRouter();
  const { data, error, loading, stale, refresh } = useCached<any>("/assets");
  const assets = data?.assets || [];
  const locked = assets.filter((a: any) => a.locked).length;
  return (
    <Screen testID="assets-list-screen">
      <StackHeader eyebrow="Site work" title="Assets and Plant" />
      <StaleNote stale={stale} />
      {!data ? <LoadState loading={loading} error={error} onRetry={refresh} /> : (
        <FlatList data={assets} keyExtractor={(a) => a.asset_id} contentContainerStyle={s.main} onRefresh={refresh} refreshing={loading}
          ListHeaderComponent={
            <View style={s.stats}>
              {[["Assets", assets.length, s.statBrand], ["Do Not Operate", locked, s.statRed], ["Service Overdue", assets.filter((a: any) => a.service_overdue).length, s.statAmber], ["In Service", assets.length - locked, s.statGreen]].map(([l, v, st]: any) => (
                <View key={l} style={[s.stat, st]} testID={`asset-stat-${l}`}><Text style={s.statLabel}>{l}</Text><Text style={s.statValue}>{v}</Text></View>
              ))}
            </View>}
          ListEmptyComponent={<Empty text="No assets yet. Add your first piece of plant or vehicle on the Dashboard." testID="assets-empty" />}
          renderItem={({ item: a }) => (
            <Pressable style={({ pressed }) => [s.row, a.locked && s.rowLocked, pressed && s.pressed]} onPress={() => router.push(`/work/assets/${a.asset_id}`)} testID={`asset-row-${a.asset_id}`}>
              <View style={s.flex}>
                <Text style={s.title}>{a.name} <Text style={s.mono}>{a.asset_number}</Text></Text>
                <Text style={s.sub}>{a.asset_type} · {a.site} · Next service {auDate(a.next_service_date)}{svc(a)}</Text>
                {a.locked
                  ? <View style={s.dno} testID={`asset-dno-${a.asset_id}`}><Prohibit size={14} weight="bold" color={colors.onError} /><Text style={s.dnoText}>DO NOT OPERATE</Text></View>
                  : <View style={s.ok}><Text style={s.okText}>In Service</Text></View>}
              </View>
              <CaretRight size={18} color={colors.onSurfaceSecondary} />
            </Pressable>
          )} />
      )}
    </Screen>
  );
}

const useStyles = makeStyles((c) => ({
  main: { padding: 16, gap: 8, paddingBottom: 48 },
  stats: { flexDirection: "row", flexWrap: "wrap", gap: 8, marginBottom: 8 },
  stat: { width: "48%", borderWidth: 1, borderRadius: 12, padding: 12 },
  statBrand: { backgroundColor: c.brandSecondary, borderColor: c.brand200 },
  statRed: { backgroundColor: "#FEF2F2", borderColor: "#FECACA" },
  statAmber: { backgroundColor: "#FFFBEB", borderColor: "#FDE68A" },
  statGreen: { backgroundColor: "#ECFDF5", borderColor: "#A7F3D0" },
  statLabel: { fontFamily: fonts.sansSemi, fontSize: 13, color: c.onSurfaceSecondary },
  statValue: { fontFamily: fonts.display, fontSize: 28, color: c.onSurface, marginTop: 2 },
  row: { flexDirection: "row", alignItems: "center", gap: 12, borderWidth: 1, borderColor: c.border, borderRadius: 10, padding: 14 },
  rowLocked: { borderWidth: 2, borderColor: c.error },
  pressed: { backgroundColor: c.surfaceTertiary },
  flex: { flex: 1, gap: 4 },
  title: { fontFamily: fonts.sansBold, fontSize: 16, color: c.onSurface },
  mono: { fontFamily: fonts.mono, fontSize: 13, color: c.onSurfaceSecondary },
  sub: { fontFamily: fonts.sans, fontSize: 14, color: c.onSurfaceSecondary },
  dno: { alignSelf: "flex-start", flexDirection: "row", alignItems: "center", gap: 6, height: 28, paddingHorizontal: 10, borderRadius: 8, backgroundColor: "#B91C1C" },
  dnoText: { fontFamily: fonts.sansBold, fontSize: 13, color: c.onError },
  ok: { alignSelf: "flex-start", height: 28, paddingHorizontal: 10, borderRadius: 8, borderWidth: 1, borderColor: c.success, justifyContent: "center" },
  okText: { fontFamily: fonts.sansSemi, fontSize: 13, color: c.success },
}));
