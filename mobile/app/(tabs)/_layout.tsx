import { Tabs } from "expo-router";
import { HardHat, SquaresFour, Warning } from "phosphor-react-native";

import { fonts } from "@/src/fonts";
import { useTheme } from "@/src/theme";

export default function TabsLayout() {
  const { colors } = useTheme();
  return (
    <Tabs
      screenOptions={{
        headerShown: false,
        tabBarActiveTintColor: colors.brandPrimary,
        tabBarInactiveTintColor: colors.onSurfaceTertiary,
        tabBarStyle: { backgroundColor: colors.surface, borderTopColor: colors.border, minHeight: 60 },
        tabBarLabelStyle: { fontFamily: fonts.sansSemi, fontSize: 12 },
      }}
    >
      <Tabs.Screen name="index" options={{ title: "Dashboard", tabBarButtonTestID: "tab-dashboard", tabBarIcon: ({ color, focused }) => <SquaresFour size={24} color={color as string} weight={focused ? "fill" : "regular"} /> }} />
      <Tabs.Screen name="worker" options={{ title: "My SafeBase", tabBarButtonTestID: "tab-worker", tabBarIcon: ({ color, focused }) => <HardHat size={24} color={color as string} weight={focused ? "fill" : "regular"} /> }} />
      <Tabs.Screen name="report" options={{ title: "Log incident", tabBarButtonTestID: "tab-report", tabBarIcon: ({ color, focused }) => <Warning size={24} color={color as string} weight={focused ? "fill" : "regular"} /> }} />
    </Tabs>
  );
}
