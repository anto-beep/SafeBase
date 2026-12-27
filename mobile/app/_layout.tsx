import { useEffect } from "react";
import { ActivityIndicator, LogBox, StyleSheet, View } from "react-native";
import { QueryClientProvider } from "@tanstack/react-query";
import { useFonts } from "expo-font";
import { Stack, useRouter, useSegments } from "expo-router";
import { StatusBar } from "expo-status-bar";
import { GestureHandlerRootView } from "react-native-gesture-handler";
import { KeyboardProvider } from "react-native-keyboard-controller";
import { SafeAreaProvider } from "react-native-safe-area-context";

import { AuthProvider, useAuth } from "@/src/auth";
import { ErrorBoundary } from "@/src/components/error-boundary";
import { Toaster } from "@/src/components/toast";
import { fontAssets } from "@/src/fonts";
import { queryClient } from "@/src/query-client";

LogBox.ignoreAllLogs(true);

function Gate() {
  const { user } = useAuth();
  const segments = useSegments();
  const router = useRouter();
  const onLogin = segments[0] === "login";
  const onMfa = segments[0] === "mfa-setup";
  const needsMfa = !!user?.mfa_setup_required;

  useEffect(() => {
    if (user === undefined) return;
    if (!user && !onLogin) router.replace("/login");
    else if (user && needsMfa && !onMfa) router.replace("/mfa-setup");
    else if (user && !needsMfa && (onLogin || onMfa)) router.replace("/");
  }, [user, onLogin, onMfa, needsMfa, router]);

  if (user === undefined) {
    return <View style={styles.splash} testID="app-loading"><ActivityIndicator color="#4338CA" size="large" /></View>;
  }
  return <Stack screenOptions={{ headerShown: false }} />;
}

export default function RootLayout() {
  const [loaded] = useFonts(fontAssets);
  return (
    <GestureHandlerRootView style={styles.root}>
      <SafeAreaProvider>
        <ErrorBoundary>
          <QueryClientProvider client={queryClient}>
            <KeyboardProvider>
              <StatusBar style="dark" />
              {loaded ? <AuthProvider><Gate /><Toaster /></AuthProvider> : <View style={styles.splash} />}
            </KeyboardProvider>
          </QueryClientProvider>
        </ErrorBoundary>
      </SafeAreaProvider>
    </GestureHandlerRootView>
  );
}

const styles = StyleSheet.create({
  root: { flex: 1 },
  splash: { flex: 1, alignItems: "center", justifyContent: "center", backgroundColor: "#FFFFFF" },
});
