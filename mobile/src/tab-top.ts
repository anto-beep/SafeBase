// Tapping a bottom tab always shows that screen from the top.
import { useEffect } from "react";
import { DeviceEventEmitter } from "react-native";

const EVENT = "sb-tab-top";
export const emitTabTop = (tab: string) => DeviceEventEmitter.emit(EVENT, tab);

export function useTabTop(tab: string | undefined, toTop: () => void) {
  useEffect(() => {
    if (!tab) return;
    const sub = DeviceEventEmitter.addListener(EVENT, (t: string) => { if (t === tab) setTimeout(toTop, 0); });
    return () => sub.remove();
  }, [tab, toTop]);
}
