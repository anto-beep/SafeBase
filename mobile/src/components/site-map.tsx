import { View } from "react-native";
import { WebView } from "react-native-webview";

// Live, pan-and-zoom map with a pin. OpenStreetMap needs no key on any phone.
export function SiteMap({ url, height = 220 }: { url: string; height?: number }) {
  return (
    <View style={{ height, borderRadius: 12, overflow: "hidden" }} testID="project-map">
      <WebView source={{ uri: url }} style={{ flex: 1 }} scrollEnabled={false} />
    </View>
  );
}
