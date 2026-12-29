import { useEffect } from "react";
import { Pressable, ScrollView, Text, View } from "react-native";
import { useLocalSearchParams } from "expo-router";

import { api, errText } from "@/src/api";
import { useCached } from "@/src/cache";
import { Screen } from "@/src/components/screen";
import { LoadState, StackHeader } from "@/src/components/stack";
import { toast } from "@/src/components/toast";
import { fonts } from "@/src/fonts";
import { makeStyles } from "@/src/theme";

const LABEL: Record<string, [string, string]> = { safe: ["Safe", "#eef2ff"], missing: ["Missing", "#fee2e2"], off_site: ["Off Site", "#eef0f3"] };

// Warden roll-call: one big tap per person. Refreshes every few seconds so two wardens can share the list.
export default function RollCall() {
  const s = useStyles();
  const { siteId } = useLocalSearchParams<{ siteId: string }>();
  const { data: d, loading, error, refresh } = useCached<any>(`/siteops/sites/${siteId}/rollcall/active`);
  useEffect(() => { const t = setInterval(refresh, 6000); return () => clearInterval(t); }, [refresh]);
  const call = async (path: string, body: any, msg?: string) => { try { const r = await api(path, { method: "POST", body }); if (msg) toast.success(typeof msg === "string" ? msg : ""); refresh(); return r; } catch (e) { toast.error(errText((e as any)?.detail)); } };
  const rc = d?.rollcall;
  const left = (rc?.people || []).filter((p: any) => !p.status);
  return (
    <Screen testID="rollcall-screen">
      <StackHeader eyebrow={d?.site_name} title="Roll-Call" />
      {!d ? <LoadState loading={loading} error={error} onRetry={refresh} /> : !rc ? (
        <View style={s.main}>
          <Text style={s.body}>Muster point: {d.muster_point || "as signposted"}</Text>
          {d.can_run ? <>
            <Pressable style={[s.big, s.red]} onPress={() => call(`/siteops/sites/${siteId}/evacuation`, { drill: false }, "Evacuation alert sent")} testID="rollcall-evacuate"><Text style={s.bigText}>Start Evacuation</Text></Pressable>
            <Pressable style={[s.big, s.outline]} onPress={() => call(`/siteops/sites/${siteId}/evacuation`, { drill: true }, "Drill started")} testID="rollcall-drill"><Text style={s.outlineText}>Start Drill</Text></Pressable></>
            : <Text style={s.sub}>Roll-call is run by wardens, supervisors and managers.</Text>}
        </View>) : (
        <ScrollView contentContainerStyle={s.main}>
          <Text style={s.eyebrow}>{rc.drill ? "Drill" : "Evacuation"} · muster at {d.muster_point || "the muster point"}</Text>
          <Text style={s.count} testID="rollcall-count">{left.length} Still To Check</Text>
          <Text style={s.sub} testID="rollcall-totals">Safe {rc.counts?.safe || 0} · Missing {rc.counts?.missing || 0} · Off site {rc.counts?.off_site || 0}</Text>
          {[...rc.people].sort((a: any, b: any) => Number(!!a.status) - Number(!!b.status)).map((p: any) => (
            <View key={p.person_key} style={s.person} testID={`rollcall-row-${p.person_key}`}>
              <Text style={s.name}>{p.name}</Text>
              {p.note ? <Text style={{ fontSize: 13, opacity: 0.7 }} testID={`rollcall-note-${p.person_key}`}>{p.note}</Text> : null}
              {p.status ? (
                <View style={s.btns}><View style={[s.tag, { backgroundColor: LABEL[p.status][1] }]}><Text style={s.tagText}>{LABEL[p.status][0]}</Text></View>
                  <Pressable style={s.undo} onPress={() => call(`/siteops/rollcalls/${rc.rollcall_id}/account`, { person_key: p.person_key, status: "undo" })} testID={`rollcall-undo-${p.person_key}`}><Text style={s.sub}>Undo</Text></Pressable></View>) : (
                <View style={s.btns}>
                  <Pressable style={[s.tap, s.green]} onPress={() => call(`/siteops/rollcalls/${rc.rollcall_id}/account`, { person_key: p.person_key, status: "safe" })} testID={`rollcall-mark-${p.person_key}`}><Text style={s.tapText}>Safe</Text></Pressable>
                  <Pressable style={[s.tap, s.red]} onPress={() => call(`/siteops/rollcalls/${rc.rollcall_id}/account`, { person_key: p.person_key, status: "missing" })} testID={`rollcall-missing-${p.person_key}`}><Text style={s.tapText}>Missing</Text></Pressable>
                  <Pressable style={[s.tap, s.outline]} onPress={() => call(`/siteops/rollcalls/${rc.rollcall_id}/account`, { person_key: p.person_key, status: "off_site" })} testID={`rollcall-offsite-${p.person_key}`}><Text style={s.outlineText}>Off Site</Text></Pressable>
                </View>)}
            </View>))}
          {!rc.people.length && <Text style={s.body}>No one was signed in when the roll-call started.</Text>}
          <Pressable style={[s.big, s.outline]} onPress={async () => { const r: any = await call(`/siteops/rollcalls/${rc.rollcall_id}/end`, {}); if (r?.report) toast.success(`Closed: ${r.report.accounted} of ${r.report.people} accounted for in ${r.report.minutes} min`); }} testID="rollcall-end"><Text style={s.outlineText}>End Roll-Call</Text></Pressable>
        </ScrollView>)}
    </Screen>
  );
}

const useStyles = makeStyles((c) => ({
  main: { padding: 16, gap: 12, paddingBottom: 48 },
  eyebrow: { fontFamily: fonts.sansBold, fontSize: 13, color: c.error, textTransform: "uppercase" },
  count: { fontFamily: fonts.display, fontSize: 30, color: c.onSurface },
  person: { borderWidth: 1, borderColor: c.border, borderRadius: 12, padding: 12, gap: 10 },
  name: { fontFamily: fonts.sansBold, fontSize: 19, color: c.onSurface },
  btns: { flexDirection: "row", gap: 8, alignItems: "center" },
  tap: { flex: 1, minHeight: 64, borderRadius: 12, alignItems: "center", justifyContent: "center" },
  tapText: { fontFamily: fonts.sansBold, fontSize: 18, color: "#ffffff" },
  green: { backgroundColor: "#4338ca" },
  red: { backgroundColor: c.error },
  outline: { backgroundColor: "transparent", borderWidth: 1, borderColor: c.borderStrong },
  outlineText: { fontFamily: fonts.sansBold, fontSize: 16, color: c.onSurface },
  big: { minHeight: 72, borderRadius: 14, alignItems: "center", justifyContent: "center" },
  bigText: { fontFamily: fonts.sansBold, fontSize: 20, color: "#ffffff" },
  tag: { flex: 1, minHeight: 48, borderRadius: 10, alignItems: "center", justifyContent: "center" },
  tagText: { fontFamily: fonts.sansBold, fontSize: 17, color: c.onSurface },
  undo: { minHeight: 48, paddingHorizontal: 14, justifyContent: "center", borderRadius: 10, borderWidth: 1, borderColor: c.border },
  body: { fontFamily: fonts.sans, fontSize: 15, color: c.onSurface },
  sub: { fontFamily: fonts.sans, fontSize: 14, color: c.onSurfaceSecondary },
}));
