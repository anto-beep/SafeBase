import { useEffect, useState } from "react";
import { FlatList, Modal, Pressable, Text, TextInput, View } from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { CaretDown, MagnifyingGlass, User, UserPlus, X } from "phosphor-react-native";

import { api } from "@/src/api";
import { useAuth } from "@/src/auth";
import { fonts } from "@/src/fonts";
import { makeStyles, useTheme } from "@/src/theme";
import { storage } from "@/src/utils/storage";
import { Label } from "@/src/components/ui";

type Person = { user_id?: string | null; worker_id?: string | null; display_name: string; email?: string; role?: string; source_type?: string };
const CACHE = "sb_cache_people";

// Same as the web person field: pick someone in the business, add yourself, or type a name not listed.
export function PersonField({ label, required, value, onChange, testID }: { label: string; required?: boolean; value: string; onChange: (v: string) => void; testID: string }) {
  const s = useStyles();
  const { colors } = useTheme();
  const { user } = useAuth();
  const insets = useSafeAreaInsets();
  const [open, setOpen] = useState(false);
  const [q, setQ] = useState("");
  const [people, setPeople] = useState<Person[]>([]);

  useEffect(() => {
    if (!open) return;
    storage.getItem(CACHE, null).then((c) => c && setPeople(JSON.parse(String(c))));
    api<Person[]>("/users/picker?include_me=false&limit=100").then((r) => { setPeople(r); storage.setItem(CACHE, JSON.stringify(r)); }).catch(() => {});
  }, [open]);

  const me = user?.name || user?.email || "";
  const shown = people.filter((p) => !q.trim() || `${p.display_name} ${p.email} ${p.role}`.toLowerCase().includes(q.trim().toLowerCase()));
  const pick = (name: string) => { onChange(name); setOpen(false); setQ(""); };

  return (
    <View style={s.field}>
      <View style={s.head}>
        <Label required={required}>{label}</Label>
        {!!me && <Pressable onPress={() => onChange(me)} style={({ pressed }) => [s.myself, pressed && s.pressed]} testID={`${testID}-add-myself`} accessibilityRole="button">
          <UserPlus size={16} weight="bold" color={colors.brand700} /><Text style={s.myselfText}>Add Myself</Text></Pressable>}
      </View>
      <Pressable onPress={() => setOpen(true)} style={({ pressed }) => [s.trigger, pressed && s.pressed]} testID={testID} accessibilityRole="button" accessibilityLabel={`${label}: ${value || "choose a person"}`}>
        <User size={18} color={colors.onSurfaceSecondary} />
        <Text style={[s.triggerText, !value && s.placeholder]} numberOfLines={1}>{value || "Choose a person"}</Text>
        <CaretDown size={16} color={colors.onSurfaceSecondary} />
      </Pressable>
      <Modal visible={open} animationType="slide" onRequestClose={() => setOpen(false)}>
        <View style={[s.sheet, { paddingTop: insets.top + 8, paddingBottom: insets.bottom }]}>
          <View style={s.sheetHead}>
            <Text style={s.sheetTitle}>{label}</Text>
            <Pressable onPress={() => setOpen(false)} hitSlop={10} testID={`${testID}-close`} accessibilityLabel="Close"><X size={24} color={colors.onSurface} /></Pressable>
          </View>
          <View style={s.search}>
            <MagnifyingGlass size={18} color={colors.onSurfaceSecondary} />
            <TextInput value={q} onChangeText={setQ} placeholder="Search by name, email or role" placeholderTextColor={colors.onSurfaceTertiary} style={s.searchInput} autoFocus testID={`${testID}-search`} />
          </View>
          {!!q.trim() && <Pressable onPress={() => pick(q.trim())} style={s.manual} testID={`${testID}-manual`}><Text style={s.manualText}>Use "{q.trim()}" (not in the list)</Text></Pressable>}
          <FlatList data={shown} keyExtractor={(p, i) => `${p.user_id || p.worker_id || i}`} keyboardShouldPersistTaps="handled"
            ListEmptyComponent={<Text style={s.empty}>No people found. Type a name above to add someone not listed.</Text>}
            renderItem={({ item }) => (
              <Pressable onPress={() => pick(item.display_name)} style={({ pressed }) => [s.row, pressed && s.pressed]} testID={`${testID}-row-${item.user_id || item.worker_id}`}>
                <Text style={s.rowName}>{item.display_name}</Text>
                <Text style={s.rowMeta} numberOfLines={1}>{[item.role, item.email].filter(Boolean).join(" · ")}</Text>
              </Pressable>
            )} />
        </View>
      </Modal>
    </View>
  );
}

const useStyles = makeStyles((c) => ({
  field: { gap: 6 },
  head: { flexDirection: "row", alignItems: "center", justifyContent: "space-between", gap: 8 },
  myself: { minHeight: 36, paddingHorizontal: 12, borderRadius: 999, borderWidth: 1, borderColor: c.brand700, flexDirection: "row", alignItems: "center", gap: 6 },
  myselfText: { fontFamily: fonts.sansSemi, fontSize: 13, color: c.brand700 },
  pressed: { opacity: 0.7 },
  trigger: { minHeight: 48, borderWidth: 1, borderColor: c.borderStrong, borderRadius: 10, paddingHorizontal: 12, backgroundColor: c.surface, flexDirection: "row", alignItems: "center", gap: 8 },
  triggerText: { flex: 1, fontFamily: fonts.sans, fontSize: 15, color: c.onSurface },
  placeholder: { color: c.onSurfaceTertiary },
  sheet: { flex: 1, backgroundColor: c.surface, paddingHorizontal: 16, gap: 12 },
  sheetHead: { flexDirection: "row", alignItems: "center", justifyContent: "space-between", minHeight: 44 },
  sheetTitle: { fontFamily: fonts.display, fontSize: 20, color: c.onSurface },
  search: { minHeight: 48, borderWidth: 1, borderColor: c.borderStrong, borderRadius: 10, paddingHorizontal: 12, flexDirection: "row", alignItems: "center", gap: 8, backgroundColor: c.surface },
  searchInput: { flex: 1, fontFamily: fonts.sans, fontSize: 15, color: c.onSurface, minHeight: 44 },
  manual: { minHeight: 48, borderRadius: 10, backgroundColor: c.surfaceSecondary, paddingHorizontal: 12, justifyContent: "center" },
  manualText: { fontFamily: fonts.sansSemi, fontSize: 15, color: c.brand700 },
  row: { minHeight: 56, paddingVertical: 10, borderBottomWidth: 1, borderBottomColor: c.border, justifyContent: "center" },
  rowName: { fontFamily: fonts.sansSemi, fontSize: 16, color: c.onSurface },
  rowMeta: { fontFamily: fonts.sans, fontSize: 13, color: c.onSurfaceSecondary },
  empty: { fontFamily: fonts.sans, fontSize: 15, color: c.onSurfaceSecondary, paddingVertical: 24 },
}));
