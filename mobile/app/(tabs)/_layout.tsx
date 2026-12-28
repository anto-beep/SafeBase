import { router, Tabs } from "expo-router";
import { askLeave, emitTabTop, isTabDirty } from "@/src/tab-top";
import { HardHat, SquaresFour, UserCircle, Warning } from "phosphor-react-native";

import { fonts } from "@/src/fonts";
import { useTheme } from "@/src/theme";
import { useNavKeys } from "@/src/cache";

// One clean bar: Dashboard (every web screen), My work (native field tools), Report, Me.
export default function TabsLayout() {
  const { colors } = useTheme();
  const { caps } = useNavKeys();
  // Labels come from the server shell payload; the cached copy keeps them offline.
  const label = (id: string, fallback: string) => caps?.shell?.tabs?.find((t: any) => t.id === id)?.label || fallback;
  const icon = (Icon: any) => ({ color, focused }: { color: any; focused: boolean }) => <Icon size={24} color={color as string} weight={focused ? "fill" : "regular"} />;
  return (
    <Tabs
      screenListeners={({ navigation, route }) => ({
        tabPress: (e) => {
          const st = navigation.getState();
          const current = st.routes[st.index]?.name;
          const go = () => {
            const nested: any = navigation.getState().routes.find((r: any) => r.key === route.key)?.state;
            if (nested?.index > 0) router.dismissTo(`/${route.name}` as any);
            else if (current !== route.name) navigation.navigate(route.name);
            emitTabTop(route.name);
          };
          if (current && isTabDirty(current)) {
            e.preventDefault();
            askLeave(current).then((ok) => ok && go());
            return;
          }
          const nested: any = st.routes.find((r: any) => r.key === route.key)?.state;
          if (nested?.index > 0) { e.preventDefault(); router.dismissTo(`/${route.name}` as any); }
          emitTabTop(route.name);
        },
      })}
      screenOptions={{
        headerShown: false,
        tabBarActiveTintColor: colors.brandPrimary,
        tabBarInactiveTintColor: colors.onSurfaceTertiary,
        tabBarStyle: { backgroundColor: colors.surface, borderTopColor: colors.border, minHeight: 60 },
        tabBarLabelStyle: { fontFamily: fonts.sansSemi, fontSize: 12 },
      }}
    >
      <Tabs.Screen name="index" options={{ title: label("today", "Dashboard"), tabBarButtonTestID: "tab-dashboard", tabBarIcon: icon(SquaresFour) }} />
      <Tabs.Screen name="work" options={{ title: label("my_work", "My work"), tabBarButtonTestID: "tab-work", tabBarIcon: icon(HardHat) }} />
      <Tabs.Screen name="report" options={{ title: "Report", tabBarButtonTestID: "tab-report", tabBarIcon: icon(Warning) }} />
      <Tabs.Screen name="me" options={{ title: "Me", tabBarButtonTestID: "tab-me", tabBarIcon: icon(UserCircle) }} />
    </Tabs>
  );
}
