import { useRef, useState } from "react";
import { PanResponder, Pressable, Text, View } from "react-native";
import Svg, { Path } from "react-native-svg";

import { fonts } from "@/src/fonts";
import { makeStyles } from "@/src/theme";

// Finger signature as SVG paths, the same format the web records.
export function SignaturePad({ onChange }: { onChange: (v: any) => void }) {
  const s = useStyles();
  const [paths, setPaths] = useState<string[]>([]);
  const ref = useRef<string[]>([]);
  const width = useRef(320);
  const push = (p: string[]) => { ref.current = p; setPaths(p); onChange(p.length ? { paths: p, width: Math.round(width.current), height: 160 } : null); };
  const pan = useRef(PanResponder.create({
    onStartShouldSetPanResponder: () => true,
    onMoveShouldSetPanResponder: () => true,
    onPanResponderGrant: (e) => push([...ref.current, `M${Math.round(e.nativeEvent.locationX)} ${Math.round(e.nativeEvent.locationY)}`]),
    onPanResponderMove: (e) => { const p = [...ref.current]; p[p.length - 1] += ` L${Math.round(e.nativeEvent.locationX)} ${Math.round(e.nativeEvent.locationY)}`; push(p); },
  })).current;
  return (
    <View>
      <View style={s.pad} onLayout={(e) => { width.current = e.nativeEvent.layout.width; }} {...pan.panHandlers} testID="swms-sign-pad">
        <Svg width="100%" height="160" pointerEvents="none">{paths.map((d, i) => <Path key={i} d={d} stroke="#111827" strokeWidth={2.5} fill="none" strokeLinecap="round" strokeLinejoin="round" />)}</Svg>
        {!paths.length && <Text style={s.hint} pointerEvents="none">Sign here with your finger</Text>}
      </View>
      <Pressable style={s.clear} onPress={() => push([])} testID="swms-sign-pad-clear"><Text style={s.clearText}>Clear Signature</Text></Pressable>
    </View>
  );
}

const useStyles = makeStyles((c) => ({
  pad: { height: 160, borderRadius: 10, borderWidth: 2, borderStyle: "dashed", borderColor: c.borderStrong, backgroundColor: "#ffffff", overflow: "hidden" },
  hint: { position: "absolute", top: 68, left: 0, right: 0, textAlign: "center", fontFamily: fonts.sans, fontSize: 15, color: "#9ca3af" },
  clear: { alignSelf: "flex-start", marginTop: 8, minHeight: 44, paddingHorizontal: 12, borderRadius: 8, borderWidth: 1, borderColor: c.borderStrong, justifyContent: "center" },
  clearText: { fontFamily: fonts.sansSemi, fontSize: 14, color: c.onSurface },
}));
