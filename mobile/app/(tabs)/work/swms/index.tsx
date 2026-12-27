import { FlatList, Pressable, Text, View } from "react-native";
import { useRouter } from "expo-router";
import { CaretRight, FileText } from "phosphor-react-native";

import { useCached } from "@/src/cache";
import { Screen } from "@/src/components/screen";
import { Empty, LoadState, StackHeader, StaleNote } from "@/src/components/stack";
import { fonts } from "@/src/fonts";
import { statusLabel } from "@/src/format";
import { makeStyles, useTheme } from "@/src/theme";


export default function SwmsList() {
  const s = useStyles();
  const { colors } = useTheme();
  const router = useRouter();
  const { data, error, loading, stale, refresh } = useCached<any[]>("/swms");
  return (
    <Screen testID="swms-list-screen">
      <StackHeader eyebrow="Site work" title="SWMS" />
      <StaleNote stale={stale} />
      {!data ? <LoadState loading={loading} error={error} onRetry={refresh} /> : (
        <FlatList data={data} keyExtractor={(x) => x.swms_id} contentContainerStyle={s.main} onRefresh={refresh} refreshing={loading}
          ListEmptyComponent={<Empty text="No SWMS issued yet." testID="swms-empty" />}
          renderItem={({ item }) => {
            const signed = (item.workers || []).filter((w: any) => w.signed).length;
            return (
              <Pressable style={({ pressed }) => [s.row, pressed && s.pressed]} onPress={() => router.push(`/work/swms/${item.swms_id}`)} testID={`swms-row-${item.swms_id}`}>
                <FileText size={20} weight="duotone" color={colors.onSurface} />
                <View style={s.flex}>
                  <Text style={s.title} numberOfLines={2}>{item.work_activity || item.activity || item.reference}</Text>
                  <Text style={s.sub}>{item.reference} · {statusLabel(item.status)} · {signed}/{(item.workers || []).length} signed</Text>
                </View>
                <CaretRight size={18} color={colors.onSurfaceSecondary} />
              </Pressable>
            );
          }} />
      )}
    </Screen>
  );
}

const useStyles = makeStyles((c) => ({
  main: { padding: 16, gap: 8, paddingBottom: 48 },
  row: { flexDirection: "row", alignItems: "center", gap: 12, borderWidth: 1, borderColor: c.border, borderRadius: 10, padding: 14, minHeight: 64 },
  pressed: { backgroundColor: c.surfaceTertiary },
  flex: { flex: 1 },
  title: { fontFamily: fonts.sansBold, fontSize: 15, color: c.onSurface },
  sub: { fontFamily: fonts.sans, fontSize: 14, color: c.onSurfaceSecondary, marginTop: 2 },
}));
