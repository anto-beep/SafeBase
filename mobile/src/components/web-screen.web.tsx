// Web preview: native WebView is not available in a browser, so the same web screens
// load in a frame. The sign-in token is handed over in the URL hash (never sent to a server).
import { createElement } from "react";
import { View } from "react-native";

import { BACKEND_URL } from "@/src/api";
import { useAuth } from "@/src/auth";

export function WebScreen({ path, testID }: { path: string; testID: string }) {
  const { token } = useAuth();
  if (!token) return null;
  return (
    <View style={{ flex: 1 }} testID={testID}>
      {createElement("iframe", {
        key: token,
        src: `${BACKEND_URL}${path}#sb_app_token=${encodeURIComponent(token)}`,
        title: "SafeBase",
        "data-testid": `${testID}-frame`,
        style: { border: 0, width: "100%", height: "100%", flex: 1 },
      })}
    </View>
  );
}
