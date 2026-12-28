import { Linking, Pressable, RefreshControl, ScrollView, Text, View } from "react-native";
import { useLocalSearchParams, useRouter } from "expo-router";

import { useCached } from "@/src/cache";
import { Screen } from "@/src/components/screen";
import { LoadState, StackHeader, StaleNote } from "@/src/components/stack";
import { fixItem, StateBadge } from "@/src/components/today";
import { ProjectCard } from "@/src/components/project-card";
import { fonts } from "@/src/fonts";
import { makeStyles } from "@/src/theme";

// One scrolling workplace record, saved on the phone so the safety essentials work with no signal.
export default function Workplace() {
  const s = useStyles();
  const router = useRouter();
  const { id } = useLocalSearchParams<{ id: string }>();
  const { data: d, loading, error, stale, refresh } = useCached<any>(`/siteops/workplaces/${id}`);
  const call = (p: any) => p.phone && <Pressable style={s.call} onPress={() => Linking.openURL(`tel:${p.phone}`)} testID={`call-${p.name}`}><Text style={s.callText}>Call</Text></Pressable>;
  const people = (title: string, list: any[]) => (
    <View style={s.group}><Text style={s.label}>{title}</Text>{list?.length ? list.map((p, i) => <View key={i} style={s.row}><Text style={s.body}>{p.name}{p.role ? ` · ${p.role}` : ""}</Text>{call(p)}</View>) : <Text style={s.sub}>None recorded</Text>}</View>
  );
  return (
    <Screen testID="workplace-screen">
      <StackHeader title={d?.name || "Workplace"} />
      {!d ? <LoadState loading={loading} error={error} onRetry={refresh} /> : (
        <ScrollView contentContainerStyle={s.main} refreshControl={<RefreshControl refreshing={loading} onRefresh={refresh} />}>
          <StaleNote stale={stale} />
          <Text style={s.sub}>{[d.client, d.address].filter(Boolean).join(" · ")}</Text>
          <StateBadge state={d.clearance.state} label={d.clearance.label} testID="workplace-state" />
          {d.clearance.reasons.map((r: any, i: number) => (
            <View key={i} style={s.todo}><Text style={s.bold}>{r.label}</Text>{(r.action || r.path) && <Pressable style={s.fix} onPress={() => fixItem(r, refresh, router)} testID={`wp-fix-${i}`}><Text style={s.fixText}>{r.fix}</Text></Pressable>}</View>))}
          <ProjectCard p={d.project} />
          <Pressable style={[s.ghost, s.roll]} onPress={() => router.push(`/work/rollcall/${id}` as any)} testID="workplace-rollcall"><Text style={s.rollText}>Evacuation Roll-Call</Text></Pressable>
          <View style={s.card} testID="wp-safety"><Text style={s.h2}>Safety Essentials</Text>
            <Pressable onPress={() => Linking.openURL(`tel:${d.safety.emergency_number}`)}><Text style={s.emergency}>Emergency: {d.safety.emergency_number}</Text></Pressable>
            <Text style={s.body}>Muster point: {d.safety.muster_point || "Ask your supervisor"}</Text>
            {people("First aid officers", d.safety.first_aiders)}{people("Fire wardens", d.safety.wardens)}</View>
          <View style={s.card} testID="wp-people"><Text style={s.h2}>People</Text>{people("Contacts", d.people)}</View>
          <View style={s.card} testID="wp-todo"><Text style={s.h2}>What I Need to Do</Text>
            {d.todo.swms.map((x: any) => <Text key={x.swms_id} style={s.body}>{x.title}: {x.signed ? "signed" : "not signed"}</Text>)}
            {d.todo.swms.filter((x: any) => !x.signed).map((x: any) => <Pressable key={`s-${x.swms_id}`} style={s.fix} onPress={() => router.push(`/work/swms-sign/${x.swms_id}` as any)} testID={`wp-sign-${x.swms_id}`}><Text style={s.fixText}>Sign {x.title}</Text></Pressable>)}
            {!d.todo.swms.length && <Text style={s.sub}>Nothing outstanding.</Text>}</View>
          <View style={s.card} testID="wp-rules"><Text style={s.h2}>Site Rules and Hazards</Text><Text style={s.body}>{d.rules || "No site rules recorded."}</Text>
            {d.hazards.map((h: any) => <Text key={h.hazard_id} style={s.body}>• {h.title}</Text>)}</View>
          <View style={s.card} testID="wp-shifts"><Text style={s.h2}>My Shifts Here</Text>
            {d.my_shifts.map((e: any) => <Text key={e.event_id} style={s.sub}>{new Date(e.occurred_at).toLocaleString("en-AU")} · {e.direction === "in" ? "Signed in" : "Signed out"}{e.provisional ? " (offline)" : ""}</Text>)}
            {!d.my_shifts.length && <Text style={s.sub}>No attendance yet.</Text>}</View>
        </ScrollView>)}
    </Screen>
  );
}

const useStyles = makeStyles((c) => ({
  main: { padding: 16, gap: 12, paddingBottom: 48 },
  card: { borderWidth: 1, borderColor: c.border, borderRadius: 12, padding: 14, gap: 6 },
  group: { gap: 4, marginTop: 4 },
  row: { flexDirection: "row", alignItems: "center", justifyContent: "space-between", gap: 8, minHeight: 48 },
  h2: { fontFamily: fonts.display, fontSize: 18, color: c.onSurface },
  label: { fontFamily: fonts.sansSemi, fontSize: 14, color: c.onSurfaceSecondary },
  body: { fontFamily: fonts.sans, fontSize: 15, color: c.onSurface, flexShrink: 1 },
  bold: { fontFamily: fonts.sansBold, fontSize: 15, color: c.onSurface },
  sub: { fontFamily: fonts.sans, fontSize: 14, color: c.onSurfaceSecondary },
  emergency: { fontFamily: fonts.sansBold, fontSize: 18, color: c.error },
  todo: { backgroundColor: c.warningTint, borderRadius: 10, padding: 12, gap: 8 },
  fix: { minHeight: 48, borderRadius: 10, backgroundColor: c.brand, alignItems: "center", justifyContent: "center" },
  fixText: { fontFamily: fonts.sansBold, fontSize: 15, color: c.onBrand },
  ghost: { minHeight: 48, borderRadius: 10, borderWidth: 1, borderColor: c.borderStrong, alignItems: "center", justifyContent: "center" },
  roll: { borderColor: c.error, borderWidth: 2 },
  rollText: { fontFamily: fonts.sansBold, fontSize: 16, color: c.error },
  call: { minHeight: 44, paddingHorizontal: 14, borderRadius: 8, borderWidth: 1, borderColor: c.borderStrong, justifyContent: "center" },
  callText: { fontFamily: fonts.sansBold, fontSize: 14, color: c.onSurface },
}));
