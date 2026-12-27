import { type ReactNode, useState } from "react";
import { ActivityIndicator, Pressable, Text, TextInput, View, type TextInputProps, type ViewStyle } from "react-native";
import { Eye, EyeSlash, ShieldCheck, UserPlus } from "phosphor-react-native";

import { fonts } from "@/src/fonts";
import { makeStyles, useTheme } from "@/src/theme";

type BtnProps = { title: string; onPress: () => void; variant?: "primary" | "outline" | "ghost"; loading?: boolean; disabled?: boolean; icon?: ReactNode; testID?: string; style?: ViewStyle };

export function Button({ title, onPress, variant = "primary", loading, disabled, icon, testID, style }: BtnProps) {
  const s = useStyles();
  const { colors } = useTheme();
  const box = variant === "primary" ? s.btnPrimary : variant === "outline" ? s.btnOutline : s.btnGhost;
  const ink = variant === "primary" ? s.btnTextPrimary : s.btnText;
  return (
    <Pressable testID={testID} onPress={onPress} disabled={disabled || loading} accessibilityRole="button"
      style={({ pressed }) => [s.btn, box, pressed && s.pressed, (disabled || loading) && s.disabled, style]}>
      {loading ? <ActivityIndicator color={variant === "primary" ? colors.onBrandPrimary : colors.brand} /> : icon}
      <Text style={ink}>{title}</Text>
    </Pressable>
  );
}

export function ReqTag() {
  const s = useStyles();
  return <View style={s.reqTag}><Text style={s.reqTagText}>Required</Text></View>;
}

export function Label({ children, required }: { children: string; required?: boolean }) {
  const s = useStyles();
  return <View style={s.labelRow}><Text style={s.label}>{children}</Text>{required && <ReqTag />}</View>;
}

type FieldProps = TextInputProps & { label: string; required?: boolean; secureToggle?: boolean; addMyself?: () => void };

export function Field({ label, required, multiline, secureToggle, addMyself, ...rest }: FieldProps) {
  const s = useStyles();
  const { colors } = useTheme();
  const [show, setShow] = useState(false);
  const id = rest.testID || "field";
  return (
    <View style={s.field}>
      <View style={s.fieldHead}>
        <Label required={required}>{label}</Label>
        {addMyself && <Pressable onPress={addMyself} style={({ pressed }) => [s.myself, pressed && s.pressed]} testID={`${id}-add-myself`} accessibilityRole="button">
          <UserPlus size={16} weight="bold" color={colors.brand700} /><Text style={s.myselfText}>Add Myself</Text></Pressable>}
      </View>
      <View>
        <TextInput placeholderTextColor={colors.onSurfaceTertiary} multiline={multiline}
          style={[s.input, multiline && s.inputMulti, secureToggle && s.inputEye]} {...rest} secureTextEntry={secureToggle ? !show : rest.secureTextEntry} />
        {secureToggle && <Pressable onPress={() => setShow((v) => !v)} style={s.eye} hitSlop={8} testID={`${id}-toggle`}
          accessibilityRole="button" accessibilityLabel={show ? "Hide password" : "Show password"}>
          {show ? <EyeSlash size={22} color={colors.onSurfaceSecondary} /> : <Eye size={22} color={colors.onSurfaceSecondary} />}
        </Pressable>}
      </View>
    </View>
  );
}

export function Eyebrow({ children, tone = "muted" }: { children: string; tone?: "muted" | "warning" }) {
  const s = useStyles();
  return <Text style={[s.eyebrow, tone === "warning" && s.eyebrowWarning]}>{children}</Text>;
}

export function Logo({ big }: { big?: boolean }) {
  const s = useStyles();
  const { colors } = useTheme();
  return (
    <View style={s.logoRow} testID="brand-logo">
      <View style={[s.logoMark, big && s.logoMarkBig]}><ShieldCheck size={big ? 24 : 20} weight="fill" color={colors.onBrand} /></View>
      <Text style={[s.logoText, big && s.logoTextBig]}>SafeBase</Text>
    </View>
  );
}

export function Chip({ label, active, onPress, testID }: { label: string; active: boolean; onPress: () => void; testID?: string }) {
  const s = useStyles();
  return (
    <Pressable testID={testID} onPress={onPress} style={({ pressed }) => [s.chip, active && s.chipActive, pressed && s.pressed]}>
      <Text style={[s.chipText, active && s.chipTextActive]}>{label}</Text>
    </Pressable>
  );
}

const useStyles = makeStyles((c) => ({
  btn: { minHeight: 48, paddingHorizontal: 20, borderRadius: 10, flexDirection: "row", alignItems: "center", justifyContent: "center", gap: 8 },
  btnPrimary: { backgroundColor: c.brandPrimary },
  btnOutline: { backgroundColor: c.surface, borderWidth: 1, borderColor: c.borderStrong },
  btnGhost: { backgroundColor: "transparent" },
  btnTextPrimary: { color: c.onBrandPrimary, fontFamily: fonts.sansSemi, fontSize: 15 },
  btnText: { color: c.onSurface, fontFamily: fonts.sansSemi, fontSize: 15 },
  pressed: { opacity: 0.85, transform: [{ scale: 0.98 }] },
  disabled: { opacity: 0.55 },
  reqTag: { height: 20, paddingHorizontal: 6, marginLeft: 6, borderRadius: 4, backgroundColor: c.reqTagBg, borderWidth: 1, borderColor: c.reqTagBorder, justifyContent: "center" },
  reqTagText: { color: c.reqTagInk, fontFamily: fonts.sansBold, fontSize: 12 },
  labelRow: { flexDirection: "row", alignItems: "center" },
  label: { color: c.onSurface, fontFamily: fonts.sansSemi, fontSize: 14, lineHeight: 18 },
  field: { gap: 8 },
  fieldHead: { flexDirection: "row", alignItems: "center", justifyContent: "space-between", gap: 8 },
  myself: { minHeight: 36, paddingHorizontal: 12, borderRadius: 999, borderWidth: 1, borderColor: c.brand700, flexDirection: "row", alignItems: "center", gap: 6 },
  myselfText: { fontFamily: fonts.sansSemi, fontSize: 13, color: c.brand700 },
  inputEye: { paddingRight: 52 },
  eye: { position: "absolute", right: 4, top: 0, bottom: 0, width: 44, alignItems: "center", justifyContent: "center" },
  input: { minHeight: 48, borderWidth: 1, borderColor: c.borderStrong, borderRadius: 10, paddingHorizontal: 12, color: c.onSurface, fontFamily: fonts.sans, fontSize: 15, backgroundColor: c.surface },
  inputMulti: { minHeight: 96, paddingTop: 12, textAlignVertical: "top" },
  eyebrow: { color: c.onSurfaceSecondary, fontFamily: fonts.sansSemi, fontSize: 14, lineHeight: 18 },
  eyebrowWarning: { color: c.warning },
  logoRow: { flexDirection: "row", alignItems: "center", gap: 10 },
  logoMark: { width: 36, height: 36, borderRadius: 10, backgroundColor: c.brand, alignItems: "center", justifyContent: "center" },
  logoMarkBig: { width: 44, height: 44 },
  logoText: { fontFamily: fonts.display, fontSize: 20, color: c.onSurface },
  logoTextBig: { fontSize: 24 },
  chip: { minHeight: 40, paddingHorizontal: 14, borderRadius: 999, borderWidth: 1, borderColor: c.borderStrong, justifyContent: "center", backgroundColor: c.surface },
  chipActive: { backgroundColor: c.brandPrimary, borderColor: c.brandPrimary },
  chipText: { fontFamily: fonts.sansSemi, fontSize: 14, color: c.onSurface },
  chipTextActive: { color: c.onBrandPrimary },
}));
