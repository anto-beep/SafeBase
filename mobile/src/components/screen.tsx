import { type ReactNode } from "react";
import { View } from "react-native";
import { SafeAreaView } from "react-native-safe-area-context";

import { OfflineBanner } from "@/src/components/offline-banner";
import { makeStyles } from "@/src/theme";

export function Screen({ children, testID }: { children: ReactNode; testID?: string }) {
  const s = useStyles();
  return (
    <SafeAreaView style={s.root} edges={["top"]} testID={testID}>
      <OfflineBanner />
      <View style={s.body}>{children}</View>
    </SafeAreaView>
  );
}

const useStyles = makeStyles((c) => ({
  root: { flex: 1, backgroundColor: c.surface },
  body: { flex: 1 },
}));
