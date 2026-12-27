import { Screen } from "@/src/components/screen";
import { WebScreen } from "@/src/components/web-screen";

// Every web screen (registers, CAPA, SWMS, governance, industry tools, settings)
// shown exactly as on the web app, with the same role-based menus and permissions.
export default function Dashboard() {
  return (
    <Screen testID="dashboard-screen">
      <WebScreen path="/dashboard" testID="dashboard-web" tab="index" home />
    </Screen>
  );
}
