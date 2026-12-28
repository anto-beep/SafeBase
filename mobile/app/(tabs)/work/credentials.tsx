import { Pressable, RefreshControl, ScrollView, Text, View } from "react-native";
import { useRouter } from "expo-router";
import { CameraPlus, IdentificationBadge } from "phosphor-react-native";

import { useCached } from "@/src/cache";
import { Screen } from "@/src/components/screen";
import { LoadState, StackHeader, StaleNote } from "@/src/components/stack";
import { fonts } from "@/src/fonts";
import { makeStyles } from "@/src/theme";

const TONE: Record<string, [string, string, string]> = { expired: ["Expired", "#fee2e2", "#7f1d1d"], expiring: ["Expiring soon", "#fef7e0", "#8a3a06"], current: ["Current", "#eef2ff", "#312e81"], pending: ["Waiting for approval", "#eef0f3", "#374151"] };

// Every credential on file, worst first, with one-tap renew that opens the camera prefilled.
export default function MyCredentials() {
  const s = useStyles();
  const router = useRouter();
  const { data: d, loading, error, stale, refresh } = useCached<any>("/me/credentials");
  const left = (c: any) => c.days_until_expiry == null ? "No expiry date" : c.days_until_expiry < 0 ? `Expired ${-c.days_until_expiry} days ago` : `${c.days_until_expiry} days left`;
  return (
    <Screen testID="my-credentials-screen">
      <StackHeader title="My Credentials" />
      {!d ? <LoadState loading={loading} error={error} onRetry={refresh} /> : (
        <ScrollView contentContainerStyle={s.main} refreshControl={<RefreshControl refreshing={loading} onRefresh={refresh} />}>
          <StaleNote stale={stale} />
          <Text style={s.sub} testID="my-creds-summary">{d.counts.total} on file · {d.counts.expired} expired · {d.counts.expiring} expiring · {d.counts.pending} waiting</Text>
          <Pressable style={s.add} onPress={() => router.push("/work/credential")} testID="my-creds-add"><CameraPlus size={22} color="#ffffff" /><Text style={s.addText}>Add A Licence Or Ticket</Text></Pressable>
          {d.credentials.map((c: any) => {
            const [l, bg, fg] = TONE[c.status] || TONE.pending;
            return (
              <View key={c.licence_id} style={s.card} testID={`my-cred-${c.licence_id}`}>
                <View style={s.row}><IdentificationBadge size={28} color="#4338ca" /><View style={s.flex}><Text style={s.name}>{c.type}</Text>
                  <Text style={s.sub}>{[c.number && `No. ${c.number}`, c.expiry_date && `Expires ${new Date(c.expiry_date).toLocaleDateString("en-AU")}`].filter(Boolean).join(" · ")}</Text></View></View>
                <View style={s.row}><View style={[s.badge, { backgroundColor: bg }]}><Text style={[s.badgeText, { color: fg }]}>{l}</Text></View><Text style={s.sub}>{left(c)}</Text></View>
                <Text style={s.sub}>{c.provenance}</Text>
                {c.renewal_pending ? <Text style={s.bold}>Renewal waiting for approval</Text> : c.can_renew ? (
                  <Pressable style={s.renew} onPress={() => router.push({ pathname: "/work/credential", params: { renew: c.licence_id, type: c.type } })} testID={`my-cred-renew-${c.licence_id}`}>
                    <CameraPlus size={20} color="#ffffff" /><Text style={s.addText}>Renew: Retake Photo</Text></Pressable>) : null}
              </View>);
          })}
          {!d.credentials.length && <Text style={s.body} testID="my-creds-empty">No credentials on file yet. Add your White Card, licences and tickets.</Text>}
          {d.submissions.map((x: any) => <Text key={x.submission_id} style={s.sub}>{x.licence_type}{x.renews_licence_id ? " (renewal)" : ""}: {x.status === "pending" ? "waiting for approval" : `not approved${x.reason ? `, ${x.reason}` : ""}`}</Text>)}
        </ScrollView>)}
    </Screen>
  );
}

const useStyles = makeStyles((c) => ({
  main: { padding: 16, gap: 12, paddingBottom: 48 },
  card: { borderWidth: 1, borderColor: c.border, borderRadius: 12, padding: 14, gap: 8 },
  row: { flexDirection: "row", alignItems: "center", gap: 10 },
  flex: { flex: 1 },
  name: { fontFamily: fonts.sansBold, fontSize: 17, color: c.onSurface, textTransform: "capitalize" },
  bold: { fontFamily: fonts.sansBold, fontSize: 15, color: c.onSurface },
  body: { fontFamily: fonts.sans, fontSize: 15, color: c.onSurface },
  sub: { fontFamily: fonts.sans, fontSize: 14, color: c.onSurfaceSecondary },
  badge: { borderRadius: 999, paddingHorizontal: 10, minHeight: 28, justifyContent: "center" },
  badgeText: { fontFamily: fonts.sansBold, fontSize: 13 },
  add: { minHeight: 52, borderRadius: 10, backgroundColor: c.brand, flexDirection: "row", alignItems: "center", justifyContent: "center", gap: 8 },
  renew: { minHeight: 48, borderRadius: 10, backgroundColor: c.brand, flexDirection: "row", alignItems: "center", justifyContent: "center", gap: 8 },
  addText: { fontFamily: fonts.sansBold, fontSize: 15, color: "#ffffff" },
}));
