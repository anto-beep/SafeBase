import { useEffect } from "react";
import { StyleSheet, Text, View } from "react-native";
import Animated, { Easing, FadeIn, FadeInDown, useAnimatedStyle, useSharedValue, withDelay, withRepeat, withSequence, withSpring, withTiming } from "react-native-reanimated";
import Svg, { Path } from "react-native-svg";
import { ShieldCheck } from "phosphor-react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";

import { fonts } from "@/src/fonts";

const BRAND = "#4338ca";
const AMBER = "#fbbf24";

function Shield({ size = 64, check }: { size?: number; check?: boolean }) {
  return (
    <Svg width={size} height={size} viewBox="0 0 64 64">
      <Path d="M32 4l22 8v16c0 14-9.4 25.6-22 30C19.4 53.6 10 42 10 28V12z" fill="#fff" />
      <Path d={check ? "M22 32l7 7 14-15" : "M32 18v16M32 42v2"} stroke={BRAND} strokeWidth={5} strokeLinecap="round" strokeLinejoin="round" fill="none" />
    </Svg>
  );
}

function Ring({ delay }: { delay: number }) {
  const v = useSharedValue(0);
  useEffect(() => { v.value = withDelay(delay, withRepeat(withTiming(1, { duration: 2400, easing: Easing.out(Easing.quad) }), -1)); }, [delay, v]);
  const st = useAnimatedStyle(() => ({ opacity: 0.45 * (1 - v.value), transform: [{ scale: 0.8 + v.value * 1.3 }] }));
  return <Animated.View pointerEvents="none" style={[styles.ring, st]} />;
}

// The brand band at the top of sign-in: the shield settles in, safety rings pulse out, the name follows.
export function LoginHero() {
  const pop = useSharedValue(0.4);
  const tilt = useSharedValue(-12);
  useEffect(() => {
    pop.value = withSpring(1, { damping: 9, stiffness: 140 });
    tilt.value = withSequence(withTiming(-12, { duration: 0 }), withSpring(0, { damping: 6 }));
  }, [pop, tilt]);
  const shield = useAnimatedStyle(() => ({ transform: [{ scale: pop.value }, { rotate: `${tilt.value}deg` }] }));
  const insets = useSafeAreaInsets();
  return (
    <View style={[styles.band, { paddingTop: insets.top + 20 }]} testID="login-hero">
      <View style={styles.mark}>
        <Ring delay={0} />
        <Ring delay={800} />
        <Ring delay={1600} />
        <Animated.View style={[styles.logo, shield]} testID="login-brand-mark"><ShieldCheck size={42} weight="fill" color={BRAND} /></Animated.View>
      </View>
      <Animated.Text entering={FadeInDown.delay(250).duration(500)} style={styles.name}>SafeBase</Animated.Text>
      <Animated.View entering={FadeInDown.delay(420).duration(500)} style={styles.tagRow}>
        <View style={styles.dot} />
        <Text style={styles.tag}>Safety records your inspector can trust</Text>
      </Animated.View>
    </View>
  );
}

// Full-screen moment while signing in: the shield breathes, then shows a tick once the account opens.
export function SigningIn({ done }: { done: boolean }) {
  const breathe = useSharedValue(1);
  useEffect(() => { breathe.value = withRepeat(withSequence(withTiming(1.08, { duration: 600 }), withTiming(1, { duration: 600 })), -1); }, [breathe]);
  const st = useAnimatedStyle(() => ({ transform: [{ scale: breathe.value }] }));
  return (
    <Animated.View entering={FadeIn.duration(200)} style={styles.overlay} testID="login-signing-in">
      <View style={[styles.mark, styles.center]}>
        <Ring delay={0} />
        <Ring delay={700} />
        <Animated.View style={st}><Shield size={84} check={done} /></Animated.View>
      </View>
      <Text style={styles.overlayText}>{done ? "Welcome back" : "Signing you in"}</Text>
    </Animated.View>
  );
}

const styles = StyleSheet.create({
  band: { backgroundColor: BRAND, paddingTop: 36, paddingBottom: 40, paddingHorizontal: 32, borderBottomLeftRadius: 28, borderBottomRightRadius: 28, overflow: "hidden" },
  mark: { width: 120, height: 120, alignItems: "center", justifyContent: "center", alignSelf: "flex-start", marginLeft: -28 },
  logo: { width: 72, height: 72, borderRadius: 16, backgroundColor: "#fff", alignItems: "center", justifyContent: "center" },
  center: { alignSelf: "center", marginLeft: 0 },
  ring: { position: "absolute", width: 96, height: 96, borderRadius: 48, borderWidth: 2, borderColor: AMBER },
  name: { fontFamily: fonts.displayBold, fontSize: 40, lineHeight: 46, letterSpacing: -0.8, color: "#fff", marginTop: 4 },
  tagRow: { flexDirection: "row", alignItems: "center", gap: 8, marginTop: 6 },
  dot: { width: 8, height: 8, borderRadius: 4, backgroundColor: AMBER },
  tag: { fontFamily: fonts.sansSemi, fontSize: 15, color: "#e0e7ff" },
  overlay: { position: "absolute", top: 0, left: 0, right: 0, bottom: 0, backgroundColor: BRAND, alignItems: "center", justifyContent: "center", gap: 12 },
  overlayText: { fontFamily: fonts.displayBold, fontSize: 26, color: "#fff" },
});
