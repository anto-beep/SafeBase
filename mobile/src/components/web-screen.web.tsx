// Web preview: native WebView is not available in a browser, so the same web screens
// load in a frame. The sign-in token is handed over in the URL hash (never sent to a server).
import { createElement, useCallback, useEffect, useMemo, useRef } from "react";
import { View } from "react-native";

import { BACKEND_URL } from "@/src/api";
import { useAuth } from "@/src/auth";
import { makeLeaveAsker, setTabDirty, useLeaveGuard, useTabTop } from "@/src/tab-top";

export function WebScreen({ path, testID, tab, home, leaveTab }: { path: string; testID: string; tab?: string; home?: boolean; leaveTab?: string }) {
  const { token } = useAuth();
  const frame = useRef<any>(null);
  const toTop = useCallback(() => frame.current?.contentWindow?.postMessage(home ? { type: "sb_home", path } : "sb_scroll_top", "*"), [home, path]);
  useTabTop(tab, toTop);
  const leave = useMemo(() => makeLeaveAsker((id) => frame.current?.contentWindow?.postMessage({ type: "sb_leave", id }, "*")), []);
  useLeaveGuard(leaveTab ?? tab, leave.ask);
  useEffect(() => {
    const on = (e: MessageEvent) => {
      if (e.source !== frame.current?.contentWindow) return;
      if (e.data === "sb_dirty:1" || e.data === "sb_dirty:0") { setTabDirty(leaveTab ?? tab, e.data === "sb_dirty:1"); return; }
      if (leave.reply(e.data) === "ok") { setTabDirty(leaveTab ?? tab, false); if (home) frame.current?.contentWindow?.postMessage({ type: "sb_home", path }, "*"); }
    };
    window.addEventListener("message", on);
    return () => window.removeEventListener("message", on);
  }, [leave, home, path, tab, leaveTab]);
  if (!token) return null;
  return (
    <View style={{ flex: 1 }} testID={testID}>
      {createElement("iframe", {
        key: token,
        ref: frame,
        src: `${BACKEND_URL}${path}#sb_app_token=${encodeURIComponent(token)}`,
        title: "SafeBase",
        "data-testid": `${testID}-frame`,
        style: { border: 0, width: "100%", height: "100%", flex: 1 },
      })}
    </View>
  );
}
