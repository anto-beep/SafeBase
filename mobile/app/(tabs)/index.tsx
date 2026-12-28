import { Screen } from "@/src/components/screen";
import { WebScreen } from "@/src/components/web-screen";
import { TodayScreen } from "@/src/components/today";
import { useNavKeys } from "@/src/cache";

// Workers open on the native Today screen. Everyone else gets every web screen with the same role-based menus.
export default function Dashboard() {
  const { caps } = useNavKeys();
  if (caps?.is_worker) return <Screen testID="today-screen"><TodayScreen /></Screen>;
  return (
    <Screen testID="dashboard-screen">
      <WebScreen path="/dashboard" testID="dashboard-web" tab="index" home />
    </Screen>
  );
}
