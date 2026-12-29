import { useCallback, useEffect, useRef, useState } from "react";
import { api } from "@/src/api";
import { toast } from "@/src/components/toast";
import { Pressable, ScrollView, Text, View } from "react-native";
import { useRouter } from "expo-router";
import { Bell, CaretRight, Certificate, Gear, Notebook, Receipt, SignOut, Tray, UserCircle } from "phosphor-react-native";

import { useAuth } from "@/src/auth";
import { useNavKeys } from "@/src/cache";
import { Screen } from "@/src/components/screen";
import { PassportCard } from "@/src/components/passport-card";
import { Button, Eyebrow } from "@/src/components/ui";
import { fonts } from "@/src/fonts";
import { statusLabel } from "@/src/format";
import { useOutbox } from "@/src/outbox";
import { makeStyles, useTheme } from "@/src/theme";
import { useTabTop } from "@/src/tab-top";

const LINKS = [
  { label: "Inbox", path: "/dashboard/inbox", Icon: Tray, testID: "me-inbox" },
  { label: "My Inductions", path: "/dashboard/my-inductions", Icon: Receipt, testID: "me-inductions" },
  { label: "Notification settings", path: "/dashboard/settings?tab=notifications", Icon: Bell, testID: "me-notifications" },
  { label: "Settings", path: "/dashboard/settings", Icon: Gear, testID: "me-settings" },
];

export default function Me() {
  const s = useStyles();
  const { colors } = useTheme();
  const router = useRouter();
  const { user, logout, refreshUser } = useAuth();
  const [prof, setProf] = useState<any>(null);
  useEffect(() => { api("/policy/my-profiles").then(setProf).catch(() => {}); }, [user?.policy_group]);
  const switchTo = async (k: string) => {
    try { await api("/policy/switch-profile", { method: "POST", body: { policy_group: k } }); await refreshUser(); toast.success("Profile switched"); router.replace("/" as any); }
    catch { toast.error("Could not switch profile"); }
  };
  const { caps } = useNavKeys();
  const { items, online, flush, remove } = useOutbox();
  const scroll = useRef<any>(null);
  useTabTop("me", useCallback(() => scroll.current?.scrollTo({ y: 0, animated: false }), []));
  return (
    <Screen testID="me-screen">
      <ScrollView ref={scroll} contentContainerStyle={s.main} testID="me-scroll">
        <View style={s.profile}>
          <UserCircle size={48} weight="duotone" color={colors.brand} />
          <View style={s.flex}>
            <Text style={s.name} testID="me-name">{user?.name}</Text>
            <Text style={s.sub} testID="me-email">{user?.email}</Text>
            <Text style={s.sub}>{statusLabel(user?.role_title || user?.role)}{caps?.business_name ? ` · ${caps.business_name}` : ""}{caps?.industry_label ? ` · ${caps.industry_label}` : ""}</Text>
          </View>
        </View>

        {prof?.profiles?.length > 1 && <View style={s.section} testID="me-profiles">
          <Eyebrow tone="warning">Switch Profile</Eyebrow>
          {prof.profiles.map((p: any) => (
            <Pressable key={p.key} onPress={() => p.key !== prof.current && switchTo(p.key)} style={[s.profileRow, p.key === prof.current && s.profileOn]} testID={`me-profile-${p.key}`}>
              <Text style={s.itemTitle}>{p.label}{p.key === prof.current ? " (Current)" : ""}</Text>
            </Pressable>))}
        </View>}

        {caps?.is_worker && <PassportCard />}

        <View style={s.section}>
          <Eyebrow tone="warning">Saved on this phone</Eyebrow>
          {items.length === 0 ? <Text style={s.sub} testID="me-outbox-empty">{online ? "Everything has been sent." : "No connection. Anything you log is kept here until signal returns."}</Text> : (
            <View style={s.box} testID="me-outbox">
              {items.map((i) => (
                <View key={i.id} style={s.item}>
                  <View style={s.flex}><Text style={s.itemTitle} numberOfLines={1}>{i.title}</Text>
                    <Text style={[s.sub, i.error && s.err]}>{i.error ? `Not accepted: ${i.error}` : `Waiting · ${new Date(i.created_at).toLocaleString("en-AU")}`}</Text></View>
                  {i.error && <Pressable onPress={() => remove(i.id)} hitSlop={8} testID={`me-outbox-remove-${i.id}`}><Text style={s.err}>Discard</Text></Pressable>}
                </View>
              ))}
              <Button variant="outline" title="Send now" onPress={flush} testID="me-outbox-send" />
            </View>
          )}
        </View>

        <View style={s.section}>
          <Pressable style={({ pressed }) => [s.link, pressed && s.pressed]} testID="me-profile" onPress={() => router.push("/me/profile")}>
            <UserCircle size={22} color={colors.onSurface} /><Text style={s.linkText}>My details and password</Text><CaretRight size={18} color={colors.onSurfaceSecondary} />
          </Pressable>
          <Pressable style={({ pressed }) => [s.link, pressed && s.pressed]} testID="me-training" onPress={() => router.push("/me/training")}>
            <Certificate size={22} color={colors.onSurface} /><Text style={s.linkText}>Training Records</Text><CaretRight size={18} color={colors.onSurfaceSecondary} />
          </Pressable>
          {caps?.entitlement?.financial && (
            <Pressable style={({ pressed }) => [s.link, pressed && s.pressed]} testID="me-billing" onPress={() => router.push("/me/billing")}>
              <Receipt size={22} color={colors.onSurface} /><Text style={s.linkText}>Billing</Text><CaretRight size={18} color={colors.onSurfaceSecondary} />
            </Pressable>
          )}
          {[...LINKS, ...((user as any)?.industry === "hospitality" ? [{ label: "Incident Register", path: "/dashboard/venue-register", Icon: Notebook, testID: "me-venue-register" }] : [])].map(({ label, path, Icon, testID }) => (
            <Pressable key={label} style={({ pressed }) => [s.link, pressed && s.pressed]} testID={testID} onPress={() => router.push({ pathname: "/me/web", params: { path, title: label } })}>
              <Icon size={22} color={colors.onSurface} /><Text style={s.linkText}>{label}</Text><CaretRight size={18} color={colors.onSurfaceSecondary} />
            </Pressable>
          ))}
        </View>

        <Button variant="outline" title="Sign out" onPress={logout} testID="me-logout" icon={<SignOut size={18} color={colors.onSurface} />} />
      </ScrollView>
    </Screen>
  );
}

const useStyles = makeStyles((c) => ({
  profileRow: { minHeight: 48, justifyContent: "center", paddingHorizontal: 16, borderRadius: 8, borderWidth: 1, borderColor: c.border, marginTop: 8 },
  profileOn: { borderColor: c.brand, backgroundColor: c.surfaceTertiary },
  main: { padding: 16, gap: 24, paddingBottom: 48 },
  profile: { flexDirection: "row", gap: 12, alignItems: "center", paddingBottom: 16, borderBottomWidth: 1, borderColor: c.border },
  flex: { flex: 1 },
  name: { fontFamily: fonts.display, fontSize: 22, color: c.onSurface },
  sub: { fontFamily: fonts.sans, fontSize: 14, color: c.onSurfaceSecondary },
  err: { fontFamily: fonts.sansSemi, fontSize: 14, color: c.error },
  section: { gap: 8 },
  box: { borderWidth: 1, borderColor: c.warning, backgroundColor: c.warningTint, borderRadius: 10, padding: 12, gap: 8 },
  item: { flexDirection: "row", alignItems: "center", gap: 8, borderBottomWidth: 1, borderColor: c.border, paddingBottom: 8 },
  itemTitle: { fontFamily: fonts.sansBold, fontSize: 14, color: c.onSurface },
  link: { flexDirection: "row", alignItems: "center", gap: 12, minHeight: 52, paddingHorizontal: 12, borderWidth: 1, borderColor: c.border, borderRadius: 10 },
  pressed: { backgroundColor: c.surfaceTertiary },
  linkText: { flex: 1, fontFamily: fonts.sansSemi, fontSize: 15, color: c.onSurface },
}));
