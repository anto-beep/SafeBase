import { useState } from "react";
import { Pressable, RefreshControl, ScrollView, Text, View } from "react-native";
import { useLocalSearchParams, useRouter } from "expo-router";
import { CheckCircle, CircleDashed } from "phosphor-react-native";

import { api, errText } from "@/src/api";
import { useCached } from "@/src/cache";
import { ProjectCard } from "@/src/components/project-card";
import { Screen } from "@/src/components/screen";
import { LoadState, StackHeader } from "@/src/components/stack";
import { toast } from "@/src/components/toast";
import { fonts } from "@/src/fonts";
import { makeStyles } from "@/src/theme";

const ACTION: Record<string, string> = { induction: "Do It Now", swms: "Read And Sign", credential: "Add Or Renew", note: "Mark As Read", document: "Mark As Read" };

// The pre-start pack: checklist that ticks itself off, project details, map and access pass, and an attendance reply.
export default function Pack() {
  const s = useStyles();
  const router = useRouter();
  const { id } = useLocalSearchParams<{ id: string }>();
  const { data: d, loading, error, refresh } = useCached<any>(`/packs/mine/${id}`);
  const [doc, setDoc] = useState<any>(null);
  const openDoc = async (i: any) => { try { setDoc({ item_id: i.item_id, ...(await api(`/packs/mine/${id}/documents/${i.ref_id}`)) }); } catch (e) { toast.error(errText((e as any)?.detail)); } };
  const plain = (t: string) => String(t || "").replace(/^#+\s*/gm, "").replace(/\*\*/g, "").replace(/^\|?[-| :]+\|?$/gm, "").replace(/\|/g, "  ").replace(/\n{3,}/g, "\n\n").trim();
  const run = async (fn: () => Promise<any>, msg: string) => { try { await fn(); toast.success(msg); refresh(); } catch (e) { toast.error(errText((e as any)?.detail)); } };
  const doItem = (i: any) => {
    if (i.kind === "induction") return run(() => api("/siteops/ack", { method: "POST", body: { doc_type: "induction", doc_id: i.ref_id } }), "Induction done");
    if (i.kind === "swms") return router.push(`/work/swms-sign/${i.ref_id}` as any);
    if (i.kind === "credential") return router.push("/work/credentials" as any);
    if (i.kind === "document" && i.ref_id && doc?.item_id !== i.item_id) return openDoc(i);
    setDoc(null);
    return run(() => api(`/packs/mine/${id}/items/${i.item_id}/read`, { method: "POST" }), "Marked as read");
  };
  return (
    <Screen testID="pack-screen">
      <StackHeader eyebrow="Project Pack" title={d?.title || "Project Pack"} />
      {!d ? <LoadState loading={loading} error={error} onRetry={refresh} /> : (
        <ScrollView contentContainerStyle={s.main} refreshControl={<RefreshControl refreshing={loading} onRefresh={refresh} />}>
          {d.message ? <Text style={s.body}>{d.message}</Text> : null}
          <View style={s.card} testID="pack-checklist">
            <Text style={s.h2}>Before Day One</Text>
            <Text style={[s.bold, { color: d.complete ? "#312e81" : "#8a3a06" }]} testID="pack-progress">{d.complete ? "All done. You are ready" : `${d.done} of ${d.total} done`}</Text>
            <View style={s.bar}><View style={[s.fill, { width: `${d.total ? (d.done / d.total) * 100 : 100}%` }]} /></View>
            {d.items.map((i: any) => (
              <View key={i.item_id} style={s.item} testID={`pack-item-${i.item_id}`}>
                {i.done ? <CheckCircle size={26} weight="fill" color="#4338ca" /> : <CircleDashed size={26} />}
                <View style={s.flex}><Text style={s.bold}>{i.kind === "credential" ? `Hold a current ${i.label}` : i.label}</Text>{i.detail ? <Text style={s.sub}>{i.detail}</Text> : null}
                  {!i.done && <Pressable style={s.btn} onPress={() => doItem(i)} testID={`pack-do-${i.item_id}`}><Text style={s.btnText}>{i.kind === "document" && i.ref_id ? (doc?.item_id === i.item_id ? "I Have Read It" : "Read It") : ACTION[i.kind]}</Text></Pressable>}
                  {i.done && i.kind === "document" && i.ref_id && doc?.item_id !== i.item_id ? <Pressable style={[s.btn, s.no]} onPress={() => openDoc(i)} testID={`pack-open-${i.item_id}`}><Text style={s.noText}>Open</Text></Pressable> : null}
                  {doc?.item_id === i.item_id ? <View style={s.docBox} testID={`pack-doc-${i.item_id}`}><Text style={s.docText}>{plain(doc.content)}</Text></View> : null}</View>
              </View>))}
          </View>
          <ProjectCard p={d.project} />
          <View style={s.card} testID="pack-rsvp">
            <Text style={s.bold}>{d.rsvp ? (d.rsvp === "yes" ? "You confirmed you will be there." : "You said you cannot make it.") : "Can you make the start?"}</Text>
            <View style={s.rowBtns}>
              <Pressable style={[s.btn, s.yes]} onPress={() => run(() => api(`/packs/mine/${id}/rsvp`, { method: "POST", body: { answer: "yes" } }), "Your supervisor knows you are coming")} testID="pack-rsvp-yes"><Text style={s.btnText}>I Will Be There</Text></Pressable>
              <Pressable style={[s.btn, s.no]} onPress={() => run(() => api(`/packs/mine/${id}/rsvp`, { method: "POST", body: { answer: "no" } }), "Your supervisor has been told")} testID="pack-rsvp-no"><Text style={s.noText}>I Cannot Make It</Text></Pressable>
            </View>
          </View>
        </ScrollView>)}
    </Screen>
  );
}

const useStyles = makeStyles((c) => ({
  main: { padding: 16, gap: 12, paddingBottom: 48 },
  docBox: { marginTop: 8, padding: 12, borderRadius: 8, backgroundColor: c.surfaceTertiary },
  docText: { fontSize: 15, lineHeight: 22, color: c.onSurface },
  card: { borderWidth: 1, borderColor: c.border, borderRadius: 12, padding: 14, gap: 10 },
  item: { flexDirection: "row", gap: 10, alignItems: "flex-start", borderTopWidth: 1, borderColor: c.border, paddingTop: 10 },
  flex: { flex: 1, gap: 4 },
  bar: { height: 8, borderRadius: 4, backgroundColor: c.surfaceTertiary },
  fill: { height: 8, borderRadius: 4, backgroundColor: c.brand },
  h2: { fontFamily: fonts.display, fontSize: 20, color: c.onSurface },
  bold: { fontFamily: fonts.sansBold, fontSize: 15, color: c.onSurface },
  body: { fontFamily: fonts.sans, fontSize: 15, color: c.onSurface },
  sub: { fontFamily: fonts.sans, fontSize: 14, color: c.onSurfaceSecondary },
  btn: { minHeight: 48, borderRadius: 10, backgroundColor: c.brand, alignItems: "center", justifyContent: "center", paddingHorizontal: 14, alignSelf: "flex-start" },
  btnText: { fontFamily: fonts.sansBold, fontSize: 15, color: "#ffffff" },
  rowBtns: { flexDirection: "row", gap: 8, flexWrap: "wrap" },
  yes: { backgroundColor: "#4338ca" },
  no: { backgroundColor: "transparent", borderWidth: 1, borderColor: c.borderStrong },
  noText: { fontFamily: fonts.sansBold, fontSize: 15, color: c.onSurface },
}));
