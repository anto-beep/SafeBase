import { Modal, Pressable, ScrollView, Text, View } from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { CaretRight, MapPin, X } from "phosphor-react-native";

import { useCached } from "@/src/cache";
import { fonts } from "@/src/fonts";
import { makeStyles, useTheme } from "@/src/theme";

// One list of the worker's sites, used by Today's Change and My Work's Sign In To Site, so both behave the same.
export function SiteSheet({ open, title, onClose, onPick, current }: { open: boolean; title: string; onClose: () => void; onPick: (site: any) => void; current?: string }) {
  const s = useStyles();
  const { colors } = useTheme();
  const insets = useSafeAreaInsets();
  const { data, loading } = useCached<any>(open ? "/siteops/my-work" : null);
  const rows = data ? [...(data.groups.today || []).map((r: any) => ({ ...r, g: "Today" })), ...(data.groups.upcoming || []).map((r: any) => ({ ...r, g: "Upcoming" }))] : [];
  return (
    <Modal visible={open} transparent animationType="slide" onRequestClose={onClose}>
      <Pressable style={s.backdrop} onPress={onClose} testID="site-sheet-backdrop" />
      <View style={[s.sheet, { paddingBottom: insets.bottom + 16 }]} testID="site-sheet">
        <View style={s.grab} />
        <View style={s.head}><Text style={s.title}>{title}</Text>
          <Pressable onPress={onClose} style={s.close} testID="site-sheet-close"><X size={22} color={colors.onSurface} /></Pressable></View>
        <ScrollView style={{ maxHeight: 420 }} contentContainerStyle={{ gap: 8 }}>
          {!data && loading && <Text style={s.sub}>Loading your sites…</Text>}
          {data && !rows.length && <Text style={s.sub}>No sites yet. Your supervisor adds you to a site.</Text>}
          {rows.map((r) => (
            <Pressable key={r.site_id} onPress={() => onPick(r)} style={({ pressed }) => [s.row, r.site_id === current && s.current, pressed && s.pressed]} testID={`site-sheet-${r.site_id}`}>
              <MapPin size={22} color={colors.brand} weight="duotone" />
              <View style={s.flex}><Text style={s.name}>{r.name}</Text><Text style={s.sub} numberOfLines={1}>{r.g} · {r.state_label}{r.address ? ` · ${r.address}` : ""}</Text></View>
              <CaretRight size={18} color={colors.onSurfaceSecondary} />
            </Pressable>))}
        </ScrollView>
      </View>
    </Modal>
  );
}

const useStyles = makeStyles((c) => ({
  backdrop: { flex: 1, backgroundColor: "rgba(15,23,42,0.45)" },
  sheet: { backgroundColor: c.surface, borderTopLeftRadius: 20, borderTopRightRadius: 20, paddingHorizontal: 16, paddingTop: 8, gap: 12 },
  grab: { alignSelf: "center", width: 40, height: 4, borderRadius: 2, backgroundColor: c.border },
  head: { flexDirection: "row", alignItems: "center", justifyContent: "space-between" },
  title: { fontFamily: fonts.display, fontSize: 20, color: c.onSurface },
  close: { width: 44, height: 44, alignItems: "center", justifyContent: "center" },
  row: { flexDirection: "row", alignItems: "center", gap: 12, minHeight: 64, borderRadius: 12, borderWidth: 1, borderColor: c.border, paddingHorizontal: 14 },
  current: { borderColor: c.brand, backgroundColor: c.brandSecondary },
  pressed: { opacity: 0.8 },
  flex: { flex: 1 },
  name: { fontFamily: fonts.sansBold, fontSize: 16, color: c.onSurface },
  sub: { fontFamily: fonts.sans, fontSize: 13, color: c.onSurfaceSecondary },
}));
