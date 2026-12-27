// Shows the real SafeBase web screens inside the phone app, signed in as the same user,
// so every screen, colour, font and permission matches the web app exactly.
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { BackHandler, Platform, Text, View } from "react-native";
import { WebView } from "react-native-webview";

// The WebView class types lag behind this React Native version; props are checked at runtime.
const NativeWebView = WebView as any;
import { WifiSlash } from "phosphor-react-native";

import { BACKEND_URL } from "@/src/api";
import { useAuth } from "@/src/auth";
import { makeLeaveAsker, setTabDirty, useLeaveGuard, useTabTop } from "@/src/tab-top";
import { Button } from "@/src/components/ui";
import { fonts } from "@/src/fonts";
import { makeStyles, useTheme } from "@/src/theme";

const bootScript = (token: string) => `
(function(){
  try {
    localStorage.setItem('sb_embedded', '1');
    if (!sessionStorage.getItem('sb_app_init')) {
      localStorage.setItem('st_token', ${JSON.stringify(token)});
      localStorage.removeItem('sb_act_as');
      sessionStorage.setItem('sb_app_init', '1');
    }
    setInterval(function(){
      if (!localStorage.getItem('st_token') && window.ReactNativeWebView) window.ReactNativeWebView.postMessage('sb_logout');
    }, 800);
  } catch (e) {}
})(); true;`;

const goJs = (p: string) => `window.__sbGo ? window.__sbGo(${JSON.stringify(p)}) : location.assign(${JSON.stringify(p)});`;

export function WebScreen({ path, testID, tab, home, leaveTab }: { path: string; testID: string; tab?: string; home?: boolean; leaveTab?: string }) {
  const s = useStyles();
  const { colors } = useTheme();
  const { token, logout } = useAuth();
  const ref = useRef<any>(null);
  const [canBack, setCanBack] = useState(false);
  const [failed, setFailed] = useState(false);
  const toTop = useCallback(() => ref.current?.injectJavaScript(
    `${home ? `if (location.pathname !== ${JSON.stringify(path)}) { ${goJs(path)} } else ` : ""}window.scrollTo({top:0,behavior:'instant'});true;`), [home, path]);
  useTabTop(tab, toTop);
  const leave = useMemo(() => makeLeaveAsker((id) => ref.current?.injectJavaScript(`window.postMessage({type:'sb_leave',id:${JSON.stringify(id)}},'*');true;`)), []);
  useLeaveGuard(leaveTab ?? tab, leave.ask);
  const onMsg = (data: string) => {
    if (data === "sb_logout") return logout();
    if (data === "sb_dirty:1" || data === "sb_dirty:0") return setTabDirty(leaveTab ?? tab, data === "sb_dirty:1");
    if (leave.reply(data) === "ok") { setTabDirty(leaveTab ?? tab, false); if (home) ref.current?.injectJavaScript(`if (location.pathname !== ${JSON.stringify(path)}) { ${goJs(path)} } true;`); }
  };

  useEffect(() => {
    if (Platform.OS !== "android") return;
    const sub = BackHandler.addEventListener("hardwareBackPress", () => {
      if (canBack) { ref.current?.goBack(); return true; }
      return false;
    });
    return () => sub.remove();
  }, [canBack]);

  if (!token) return null;
  if (failed) {
    return (
      <View style={s.center} testID={`${testID}-offline`}>
        <WifiSlash size={40} color={colors.warning} />
        <Text style={s.title}>No connection</Text>
        <Text style={s.sub}>This screen needs signal. Incident reports and check-ins still save on your phone.</Text>
        <Button title="Try again" onPress={() => { setFailed(false); ref.current?.reload(); }} testID={`${testID}-retry`} />
      </View>
    );
  }
  return (
    <NativeWebView
      key={token}
      ref={ref}
      testID={testID}
      source={{ uri: `${BACKEND_URL}${path}` }}
      injectedJavaScriptBeforeContentLoaded={bootScript(token)}
      onMessage={(e: { nativeEvent: { data: string } }) => onMsg(e.nativeEvent.data)}
      onNavigationStateChange={(n: { canGoBack: boolean }) => setCanBack(n.canGoBack)}
      onError={() => setFailed(true)}
      sharedCookiesEnabled
      allowsBackForwardNavigationGestures
      pullToRefreshEnabled
      setSupportMultipleWindows={false}
      startInLoadingState
      style={s.web}
    />
  );
}

const useStyles = makeStyles((c) => ({
  web: { flex: 1, backgroundColor: c.surface },
  center: { flex: 1, alignItems: "center", justifyContent: "center", gap: 12, padding: 32, backgroundColor: c.surface },
  title: { fontFamily: fonts.display, fontSize: 24, color: c.onSurface },
  sub: { fontFamily: fonts.sans, fontSize: 15, color: c.onSurfaceSecondary, textAlign: "center", marginBottom: 8 },
}));
