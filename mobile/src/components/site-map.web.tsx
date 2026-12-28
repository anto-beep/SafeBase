import { createElement } from "react";
import { View } from "react-native";

export function SiteMap({ url, height = 220 }: { url: string; height?: number }) {
  return (
    <View style={{ height, borderRadius: 12, overflow: "hidden" }} testID="project-map">
      {createElement("iframe", { src: url, title: "Site map", style: { border: 0, width: "100%", height: "100%" } })}
    </View>
  );
}
