import { useCallback, useState } from "react";
import { View } from "react-native";
import { Image } from "expo-image";
import { useFocusEffect } from "expo-router";
import { ShieldCheck } from "phosphor-react-native";

import { api } from "@/src/api";
import { makeStyles, useTheme } from "@/src/theme";

// The SafeBase mark, with the business's own logo beside it when one has been uploaded.
export function BrandLogo() {
  const s = useStyles();
  const { colors } = useTheme();
  const [uri, setUri] = useState<string | null>(null);
  useFocusEffect(useCallback(() => { api<{ data_url: string | null }>("/branding/logo-data").then((r) => setUri(r.data_url)).catch(() => {}); }, []));
  return (
    <View style={s.row}>
      <View style={s.mark} testID="mobile-safebase-logo"><ShieldCheck size={18} weight="fill" color={colors.onBrandPrimary ?? "#fff"} /></View>
      {uri && <><View style={s.rule} /><Image source={{ uri }} style={s.logo} contentFit="contain" testID="mobile-company-logo" accessibilityLabel="Business logo" /></>}
    </View>
  );
}

const useStyles = makeStyles((c) => ({
  row: { flexDirection: "row", alignItems: "center", gap: 8 },
  mark: { width: 32, height: 32, borderRadius: 6, backgroundColor: c.brandPrimary, alignItems: "center", justifyContent: "center" },
  rule: { width: 1, height: 24, backgroundColor: c.border },
  logo: { width: 64, height: 32 },
}));
