import { type ReactNode } from "react";
import { ActivityIndicator, Pressable, Text, View } from "react-native";
import { useRouter } from "expo-router";
import { CaretLeft, CloudSlash } from "phosphor-react-native";

import { Button, Eyebrow } from "@/src/components/ui";
import { fonts } from "@/src/fonts";
import { makeStyles, useTheme } from "@/src/theme";

export function StackHeader({ eyebrow, title, right }: { eyebrow?: string; title: string; right?: ReactNode }) {
  const s = useStyles();
  const { colors } = useTheme();
  const router = useRouter();
  return (
    <View style={s.head}>
      <Pressable onPress={() => router.back()} style={s.back} testID="stack-back" accessibilityLabel="Back"><CaretLeft size={22} color={colors.onSurface} /></Pressable>
      <View style={s.flex}>
        {eyebrow && <Eyebrow>{eyebrow}</Eyebrow>}
        <Text style={s.title} numberOfLines={2} testID="stack-title">{title}</Text>
      </View>
      {right}
    </View>
  );
}

export function StaleNote({ stale }: { stale: boolean }) {
  const s = useStyles();
  const { colors } = useTheme();
  if (!stale) return null;
  return <View style={s.stale} testID="stale-note"><CloudSlash size={16} color={colors.warning} /><Text style={s.staleText}>Showing the copy saved on this phone.</Text></View>;
}

export function LoadState({ loading, error, onRetry }: { loading: boolean; error: string | null; onRetry: () => void }) {
  const s = useStyles();
  const { colors } = useTheme();
  if (error) return <View style={s.center} testID="load-error"><Text style={s.err}>{error}</Text><Button title="Try again" onPress={onRetry} testID="load-retry" /></View>;
  if (loading) return <View style={s.center}><ActivityIndicator color={colors.brand} /></View>;
  return null;
}

export function Empty({ text, testID }: { text: string; testID?: string }) {
  const s = useStyles();
  return <View style={s.empty} testID={testID}><Text style={s.emptyText}>{text}</Text></View>;
}

const useStyles = makeStyles((c) => ({
  head: { flexDirection: "row", alignItems: "center", gap: 4, paddingHorizontal: 8, paddingVertical: 8, borderBottomWidth: 1, borderColor: c.border },
  back: { width: 44, height: 44, alignItems: "center", justifyContent: "center" },
  flex: { flex: 1 },
  title: { fontFamily: fonts.display, fontSize: 22, lineHeight: 28, color: c.onSurface },
  stale: { flexDirection: "row", gap: 8, alignItems: "center", paddingHorizontal: 16, paddingVertical: 8, backgroundColor: c.warningTint },
  staleText: { fontFamily: fonts.sans, fontSize: 14, color: c.warning },
  center: { padding: 32, alignItems: "center", gap: 12 },
  err: { fontFamily: fonts.sans, fontSize: 15, color: c.onSurfaceSecondary, textAlign: "center" },
  empty: { borderWidth: 1, borderColor: c.border, borderStyle: "dashed", padding: 16, borderRadius: 10, backgroundColor: c.surfaceTertiary },
  emptyText: { fontFamily: fonts.sans, fontSize: 14, color: c.onSurfaceSecondary },
}));
