import { useState } from "react";
import { FlatList, Modal, Pressable, Text, View } from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { CaretDown, Check, X } from "phosphor-react-native";

import { fonts } from "@/src/fonts";
import { makeStyles, useTheme } from "@/src/theme";
import { Label } from "@/src/components/ui";

// A dropdown that opens a full list, works offline because the options ship with the app.
export function SelectField({ label, required, value, options, onChange, testID, placeholder = "Choose" }: { label: string; required?: boolean; value: string; options: string[]; onChange: (v: string) => void; testID: string; placeholder?: string }) {
  const s = useStyles();
  const { colors } = useTheme();
  const insets = useSafeAreaInsets();
  const [open, setOpen] = useState(false);
  return (
    <View style={s.field}>
      <Label required={required}>{label}</Label>
      <Pressable onPress={() => setOpen(true)} style={({ pressed }) => [s.trigger, pressed && s.pressed]} testID={testID} accessibilityRole="button" accessibilityLabel={`${label}: ${value || placeholder}`}>
        <Text style={[s.triggerText, !value && s.placeholder]} numberOfLines={1}>{value || placeholder}</Text>
        <CaretDown size={16} color={colors.onSurfaceSecondary} />
      </Pressable>
      <Modal visible={open} animationType="slide" onRequestClose={() => setOpen(false)}>
        <View style={[s.sheet, { paddingTop: insets.top + 8, paddingBottom: insets.bottom }]}>
          <View style={s.head}>
            <Text style={s.title}>{label}</Text>
            <Pressable onPress={() => setOpen(false)} hitSlop={10} testID={`${testID}-close`} accessibilityLabel="Close"><X size={24} color={colors.onSurface} /></Pressable>
          </View>
          <FlatList data={options} keyExtractor={(o) => o} renderItem={({ item }) => (
            <Pressable onPress={() => { onChange(item); setOpen(false); }} style={({ pressed }) => [s.row, pressed && s.pressed]} testID={`${testID}-opt-${item.replace(/[^a-z0-9]+/gi, "-").toLowerCase()}`}>
              <Text style={s.rowText}>{item}</Text>
              {item === value && <Check size={18} weight="bold" color={colors.brand700} />}
            </Pressable>
          )} />
        </View>
      </Modal>
    </View>
  );
}

const useStyles = makeStyles((c) => ({
  field: { gap: 6 },
  pressed: { opacity: 0.7 },
  trigger: { minHeight: 48, borderWidth: 1, borderColor: c.borderStrong, borderRadius: 10, paddingHorizontal: 12, backgroundColor: c.surface, flexDirection: "row", alignItems: "center", gap: 8 },
  triggerText: { flex: 1, fontFamily: fonts.sans, fontSize: 15, color: c.onSurface },
  placeholder: { color: c.onSurfaceTertiary },
  sheet: { flex: 1, backgroundColor: c.surface, paddingHorizontal: 16, gap: 8 },
  head: { flexDirection: "row", alignItems: "center", justifyContent: "space-between", minHeight: 44 },
  title: { fontFamily: fonts.display, fontSize: 20, color: c.onSurface },
  row: { minHeight: 52, borderBottomWidth: 1, borderBottomColor: c.border, flexDirection: "row", alignItems: "center", justifyContent: "space-between" },
  rowText: { fontFamily: fonts.sans, fontSize: 16, color: c.onSurface, flex: 1 },
}));
