// Shows queued offline items and sends them when signal returns.
import { Pressable, Text, View } from "react-native";
import { CloudSlash, CloudArrowUp } from "phosphor-react-native";

import { fonts } from "@/src/fonts";
import { useOutbox } from "@/src/outbox";
import { makeStyles, useTheme } from "@/src/theme";

export function OfflineBanner() {
  const s = useStyles();
  const { colors } = useTheme();
  const { items, online, flush } = useOutbox();
  if (online && items.length === 0) return null;
  const failed = items.filter((i) => i.error).length;
  return (
    <View style={[s.wrap, !online && s.offline]} testID="offline-banner">
      {online ? <CloudArrowUp size={20} color={colors.info} /> : <CloudSlash size={20} color={colors.warning} />}
      <View style={s.body}>
        <Text style={s.title} testID="offline-banner-title">{online ? `${items.length} waiting to send` : "No connection"}</Text>
        <Text style={s.sub}>
          {online
            ? failed ? `${failed} could not be sent. Open Log incident to review.` : "Sending saved reports now."
            : items.length ? `${items.length} saved on this phone. They send when signal returns.` : "Reports you log are saved on this phone and sent later."}
        </Text>
      </View>
      {online && items.length > 0 && (
        <Pressable onPress={flush} style={s.btn} testID="offline-send-now"><Text style={s.btnText}>Send now</Text></Pressable>
      )}
    </View>
  );
}

const useStyles = makeStyles((c) => ({
  wrap: { flexDirection: "row", alignItems: "center", gap: 10, paddingHorizontal: 16, paddingVertical: 10, backgroundColor: c.infoTint, borderBottomWidth: 1, borderColor: c.border },
  offline: { backgroundColor: c.warningTint },
  body: { flex: 1 },
  title: { fontFamily: fonts.sansBold, fontSize: 14, color: c.onSurface },
  sub: { fontFamily: fonts.sans, fontSize: 14, color: c.onSurfaceSecondary },
  btn: { minHeight: 44, paddingHorizontal: 12, justifyContent: "center", borderRadius: 10, backgroundColor: c.brandPrimary },
  btnText: { color: c.onBrandPrimary, fontFamily: fonts.sansSemi, fontSize: 14 },
}));
