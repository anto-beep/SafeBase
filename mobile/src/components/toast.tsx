// Small sonner-style toast so phone confirmations read the same as the web app's.
import { useEffect, useRef, useState } from "react";
import { Animated, Text } from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";

import { fonts } from "@/src/fonts";
import { makeStyles } from "@/src/theme";

type Toast = { msg: string; tone: "success" | "error" | "info" };
let push: ((t: Toast) => void) | null = null;

export const toast = {
  success: (msg: string) => push?.({ msg, tone: "success" }),
  error: (msg: string) => push?.({ msg, tone: "error" }),
  info: (msg: string) => push?.({ msg, tone: "info" }),
};

export function Toaster() {
  const s = useStyles();
  const insets = useSafeAreaInsets();
  const [t, setT] = useState<Toast | null>(null);
  const op = useRef(new Animated.Value(0)).current;
  useEffect(() => {
    push = (next) => {
      setT(next);
      op.setValue(0);
      Animated.sequence([
        Animated.timing(op, { toValue: 1, duration: 140, useNativeDriver: true }),
        Animated.delay(3000),
        Animated.timing(op, { toValue: 0, duration: 200, useNativeDriver: true }),
      ]).start(() => setT(null));
    };
    return () => { push = null; };
  }, [op]);
  if (!t) return null;
  const edge = t.tone === "success" ? s.success : t.tone === "error" ? s.error : s.info;
  return (
    <Animated.View pointerEvents="none" style={[s.wrap, edge, { top: insets.top + 12, opacity: op }]} testID="toast">
      <Text style={s.text}>{t.msg}</Text>
    </Animated.View>
  );
}

const useStyles = makeStyles((c) => ({
  wrap: { position: "absolute", left: 16, right: 16, zIndex: 100, backgroundColor: c.surface, borderRadius: 10, borderWidth: 1, borderColor: c.border, borderLeftWidth: 4, paddingHorizontal: 16, paddingVertical: 14, shadowColor: "#16202b", shadowOpacity: 0.1, shadowRadius: 14, shadowOffset: { width: 0, height: 8 }, elevation: 6 },
  success: { borderLeftColor: c.success },
  error: { borderLeftColor: c.error },
  info: { borderLeftColor: c.info },
  text: { color: c.onSurface, fontFamily: fonts.sansSemi, fontSize: 15 },
}));
