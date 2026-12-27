import { useLocalSearchParams } from "expo-router";

import { Screen } from "@/src/components/screen";
import { StackHeader } from "@/src/components/stack";
import { WebScreen } from "@/src/components/web-screen";

// Any web screen by path, used by the All modules list so every category and item opens exactly as on web.
export default function WebModule() {
  const { path, title } = useLocalSearchParams<{ path: string; title: string }>();
  return (
    <Screen testID="web-module-screen">
      <StackHeader title={title || "SafeBase"} />
      <WebScreen path={path || "/dashboard"} testID="web-module" leaveTab="work" />
    </Screen>
  );
}
