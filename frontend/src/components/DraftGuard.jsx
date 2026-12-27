import { useCallback, useEffect, useRef, useState } from "react";
import { useLocation, useNavigate } from "react-router-dom";
import { toast } from "sonner";
import api from "@/lib/api";
import { DRAFTS_CHANGED } from "@/components/drafts/DraftsList";

// Global draft and unsaved-changes guard for every dashboard form and dialog.
const SKIP_TYPES = ["password", "file", "hidden", "submit", "button", "search", "reset", "image"];
const SAVE_TXT = /(save|submit|create|add|finish|complete|log |lodge|record|send|update|confirm|start|apply|upload|sign|approve|publish|generate)/i;
// Buttons that belong to a single field, never a place for Save Draft.
const FIELD_BTN = /(^add$|^add type$|^add other$|myself|^now$|select all|^clear$|new action|add action|create risk|add row|add person|add witness|add photo|upload|attach)/i;
const DRAFT_TXT = /(save( as)? draft|save progress)/i;

const CARD = "section, .surface-card, [data-testid$='-form'], [data-testid$='-card']";
const containerOf = (el) => el.closest("[role='dialog']") || el.closest("form") || (el.closest("#main") && el.closest(CARD)) || el.closest("#main");
const fieldsOf = (c) => [...c.querySelectorAll("input, textarea, select")].filter((el) => !SKIP_TYPES.includes(el.type) && !el.closest("[data-no-draft]") && (el.dataset.testid || el.name || el.id) && !/insights-|search|filter/i.test(el.dataset.testid || ""));
const fieldKey = (el) => el.dataset.testid || el.name || el.id;
const titleOf = (c) => (c.querySelector("[role='heading'], h2, h3, h1")?.textContent || document.title || "Form").trim().slice(0, 80);
const formKey = (c, path) => `${path}|${c.getAttribute("role") === "dialog" ? titleOf(c) : (c.dataset.testid || titleOf(c))}`;

function setNative(el, v) {
  if (el.type === "checkbox" || el.type === "radio") {
    if (el.checked !== !!v) el.click();
    return;
  }
  const proto = el.tagName === "TEXTAREA" ? HTMLTextAreaElement.prototype : el.tagName === "SELECT" ? HTMLSelectElement.prototype : HTMLInputElement.prototype;
  Object.getOwnPropertyDescriptor(proto, "value").set.call(el, v ?? "");
  el.dispatchEvent(new Event("input", { bubbles: true }));
  el.dispatchEvent(new Event("change", { bubbles: true }));
}

// Resolves "success" or "error" when the next toast of that kind appears, or null on timeout.
function nextToast(ms) {
  const seen = new Set(document.querySelectorAll("[data-sonner-toast]"));
  return new Promise((resolve) => {
    const t0 = Date.now();
    const iv = setInterval(() => {
      const n = [...document.querySelectorAll("[data-sonner-toast]")].find((x) => !seen.has(x) && x.dataset.type);
      if (n && /success|error/.test(n.dataset.type)) { clearInterval(iv); resolve(n.dataset.type); }
      else if (Date.now() - t0 > ms) { clearInterval(iv); resolve(null); }
    }, 100);
  });
}
const emptied = (c) => fieldsOf(c).filter((el) => el.type !== "checkbox" && el.type !== "radio").every((el) => !el.value || el.tagName === "SELECT");

const combosOf = (c) => [...c.querySelectorAll("button[role='combobox']")].filter((b) => !b.closest("[data-no-draft]") && !/insights-/.test(b.dataset.testid || ""));
const comboId = (c, b) => b.dataset.testid || `#${combosOf(c).indexOf(b)}`;
const wait = (ms) => new Promise((r) => setTimeout(r, ms));
const key = (el, k) => el.dispatchEvent(new KeyboardEvent("keydown", { key: k, bubbles: true, cancelable: true }));

async function pickCombo(c, id, text) {
  const t = id.startsWith("#") ? combosOf(c)[Number(id.slice(1))] : c.querySelector(`button[role='combobox'][data-testid="${CSS.escape(id)}"]`);
  if (!t || t.textContent.trim() === text) return;
  t.focus();
  key(t, "Enter");
  await wait(200);
  const opts = [...document.querySelectorAll("[role='option']")];
  const o = opts.find((x) => x.textContent.trim() === text) || opts.find((x) => x.textContent.trim() === "Other");
  if (o) { o.focus(); key(o, "Enter"); } else key(document.activeElement || t, "Escape");
  await wait(150);
}

async function restoreInto(c, full) {
  for (const [k, v] of Object.entries(full)) if (k.startsWith("__combo:")) await pickCombo(c, k.slice(8), v);
  await wait(100);
  fieldsOf(c).forEach((el) => { const k = fieldKey(el); if (k in full) setNative(el, full[k]); });
}

export default function DraftGuard() {
  const { pathname, search } = useLocation();
  const nav = useNavigate();
  const dirty = useRef(new Set());
  const drafts = useRef(null);
  const bypass = useRef(false);
  const [prompt, setPrompt] = useState(null);
  const lastClick = useRef(null);
  const resumed = useRef(null);
  const active = pathname.startsWith("/dashboard");

  // Remember the button that opened a dialog, so a draft can reopen the same form.
  useEffect(() => {
    const h = (e) => { const b = e.target.closest?.("button[data-testid]"); if (b && !b.closest("[role='dialog']")) { lastClick.current = b.dataset.testid; lastClick.at = Date.now(); } };
    document.addEventListener("click", h, true);
    return () => document.removeEventListener("click", h, true);
  }, []);

  // "Finish and Submit" on a draft: open its form at the start and fill it back in.
  useEffect(() => {
    const id = new URLSearchParams(search).get("resume_draft");
    if (!active || !id || resumed.current === id) return;
    resumed.current = id;
    (async () => {
      let d;
      try { d = (await api.get(`/drafts/${id}`)).data; } catch { return; }
      const full = d.data || {};
      if (full.sub && full.step) return;
      const matches = () => [...document.querySelectorAll(`#main form, [role='dialog'], #main ${CARD.split(", ").join(", #main ")}`)]
        .filter((x) => formKey(x, pathname) === d.form_key && fieldsOf(x).length);
      let c = null;
      let clicked = false;
      for (let i = 0; i < 40 && !c; i += 1) {
        await wait(250);
        c = matches().pop() || null;
        if (!c && !clicked && full.__opener && i >= 2) {
          const opener = document.querySelector(`[data-testid="${CSS.escape(full.__opener)}"]`);
          if (opener) { opener.click(); clicked = true; }
        }
      }
      if (!c) { toast.error("This draft's form could not be opened automatically. Open the form and press Restore Draft."); return; }
      const stepBtn = full.__step && document.querySelector(`[data-testid="${CSS.escape(full.__step)}"]`);
      if (stepBtn && stepBtn.getAttribute("aria-current") !== "step") {
        stepBtn.click();
        for (let i = 0; i < 12; i += 1) { await wait(250); const again = matches().pop(); if (again && again !== c && fieldsOf(again).length) { c = again; break; } }
        c = matches().pop() || c;
      }
      c.dataset.sbResumed = "1";
      c.querySelector(".sb-draft-banner")?.remove();
      bypass.current = true;
      await restoreInto(c, full);
      c.querySelector(".sb-draft-banner")?.remove();
      bypass.current = false;
      const last = full.__focus && [...fieldsOf(c)].find((el) => fieldKey(el) === full.__focus);
      (last || c).scrollIntoView?.({ block: last ? "center" : "start", behavior: "smooth" });
      if (last) setTimeout(() => last.focus({ preventScroll: true }), 400);
      dirty.current.add(c);
      toast.success("Draft opened where you left it. Complete the required fields and press Submit.");
    })();
  }, [active, search, pathname]);

  const loadDrafts = useCallback(async () => {
    if (drafts.current) return drafts.current;
    try { drafts.current = (await api.get("/drafts", { silent: true })).data.drafts || []; } catch { drafts.current = []; }
    return drafts.current;
  }, []);

  const saveDraft = useCallback(async (c, quiet) => {
    const data = {};
    if (c.dataset.sbOpener) data.__opener = c.dataset.sbOpener;
    if (c.dataset.sbFocus) data.__focus = c.dataset.sbFocus;
    const cur = (c.closest("[data-testid$='-record'], #main") || document).querySelector("[aria-current='step'][data-testid]");
    if (cur) data.__step = cur.dataset.testid;
    fieldsOf(c).forEach((el) => { data[fieldKey(el)] = el.type === "checkbox" || el.type === "radio" ? el.checked : el.value; });
    combosOf(c).forEach((b) => { if (!b.hasAttribute("data-placeholder") && !b.querySelector("[data-placeholder]")) data[`__combo:${comboId(c, b)}`] = b.textContent.trim(); });
    const key = formKey(c, pathname);
    const list = await loadDrafts();
    const existing = list.find((d) => d.form_key === key);
    try {
      const r = await api.post("/drafts", { draft_id: existing?.draft_id, form_key: key, title: titleOf(c), link: pathname + search, data });
      if (!existing) list.push({ draft_id: r.data.draft_id, form_key: key });
      window.dispatchEvent(new Event(DRAFTS_CHANGED));
      dirty.current.delete(c);
      if (!quiet) toast.success("Draft saved. Required fields are only checked when you submit.");
      return true;
    } catch {
      toast.error("The draft could not be saved");
      return false;
    }
  }, [pathname, search, loadDrafts]);

  const clearDraft = useCallback(async (c) => {
    const key = formKey(c, pathname);
    const list = await loadDrafts();
    const d = list.find((x) => x.form_key === key);
    if (d) { drafts.current = list.filter((x) => x !== d); api.delete(`/drafts/${d.draft_id}`, { silent: true }).then(() => window.dispatchEvent(new Event(DRAFTS_CHANGED))).catch(() => {}); }
  }, [pathname, loadDrafts]);

  // Add Save Draft buttons and offer to restore saved drafts.
  useEffect(() => {
    if (!active) return undefined;
    drafts.current = null;
    const scan = async () => {
      const list = await loadDrafts();
      const cands = new Set(document.querySelectorAll("#main form, [role='dialog']"));
      document.querySelectorAll("#main button").forEach((b) => {
        if (!SAVE_TXT.test(b.textContent) || b.closest("form, [role='dialog'], [data-testid='screen-insights']")) return;
        const c = b.closest(CARD);
        if (c && c.id !== "main") cands.add(c);
      });
      cands.forEach((c) => {
        const fresh = lastClick.current && Date.now() - (lastClick.at || 0) < 4000 && !c.querySelector(`[data-testid="${CSS.escape(lastClick.current)}"]`);
        if (!c.dataset.sbOpener && !c.dataset.sbDraft && (c.getAttribute("role") === "dialog" ? lastClick.current : fresh)) c.dataset.sbOpener = lastClick.current;
        if (c.dataset.sbDraft || c.closest("[data-no-draft], [data-testid='screen-insights']") || (c.tagName === "FORM" && c.closest("[role='dialog']")) || [...cands].some((o) => o !== c && c.contains(o))) return;
        if (!fieldsOf(c).some((el) => el.type !== "checkbox" && el.type !== "radio")) return;
        c.dataset.sbDraft = "1";
        const btns = [...c.querySelectorAll("button")];
        if (!btns.some((b) => DRAFT_TXT.test(b.textContent))) {
          const formBtn = (b) => SAVE_TXT.test(b.textContent) && !FIELD_BTN.test(b.textContent.trim()) && !/-(me|add-myself|now|clear|trigger|add)$/.test(b.dataset.testid || "") && !b.closest("[data-testid*='picker'], [data-testid$='-chips'], label");
          const submit = c.querySelector("button[type='submit']") || btns.reverse().find(formBtn);
          if (submit) {
            const b = document.createElement("button");
            b.type = "button";
            b.textContent = "Save Draft";
            b.className = "sb-draft-btn";
            b.dataset.testid = "auto-save-draft";
            b.addEventListener("click", (e) => { e.preventDefault(); e.stopPropagation(); saveDraft(c); });
            submit.insertAdjacentElement("beforebegin", b);
          }
        }
        const d = list.find((x) => x.form_key === formKey(c, pathname));
        if (d && !c.dataset.sbResumed && !c.querySelector(".sb-draft-banner")) {
          const bar = document.createElement("div");
          bar.className = "sb-draft-banner";
          bar.dataset.testid = "draft-restore-banner";
          bar.innerHTML = `<span>You have a saved draft for this form.</span><button type="button" data-testid="draft-restore">Restore Draft</button><button type="button" data-testid="draft-discard">Discard</button>`;
          bar.querySelector("[data-testid='draft-restore']").addEventListener("click", async () => {
            const full = (await api.get(`/drafts/${d.draft_id}`)).data.data || {};
            bar.remove();
            bypass.current = true;
            await restoreInto(c, full);
            bypass.current = false;
            toast.success("Draft restored");
          });
          bar.querySelector("[data-testid='draft-discard']").addEventListener("click", () => { clearDraft(c); bar.remove(); });
          c.prepend(bar);
        }
      });
    };
    const mo = new MutationObserver(() => { if (!mo.t) mo.t = setTimeout(() => { mo.t = null; scan(); }, 250); });
    mo.observe(document.body, { childList: true, subtree: true });
    scan();
    return () => { mo.disconnect(); clearTimeout(mo.t); };
  }, [active, pathname, loadDrafts, saveDraft, clearDraft]);

  // Track unsaved changes; clear them on save or submit.
  useEffect(() => {
    if (!active) return undefined;
    dirty.current = new Set();
    const onEdit = (e) => {
      const el = e.target;
      if (!el.matches?.("input, textarea, select") || SKIP_TYPES.includes(el.type) || !e.isTrusted) return;
      if (/insights-|search|filter/i.test(el.dataset.testid || "") || el.closest("[data-no-draft], header, nav, aside")) return;
      const c = containerOf(el);
      if (c) { dirty.current.add(c); c.dataset.sbFocus = fieldKey(el); }
    };
    const settle = async (c, isDraft) => {
      const r = await nextToast(4000);
      if (r === "success" || (r === null && (!c.isConnected || emptied(c)))) { dirty.current.delete(c); if (!isDraft) clearDraft(c); }
    };
    const onSubmit = (e) => {
      const c = containerOf(e.target);
      if (c && e.target.checkValidity?.() && !e.target.dataset.sbSettling) settle(c, false);
    };
    const onClick = (e) => {
      const b = e.target.closest?.("button");
      if (!b || b.classList.contains("sb-draft-btn") || b.type === "submit" || bypass.current) return;
      const c = containerOf(b);
      if (c && (SAVE_TXT.test(b.textContent) || DRAFT_TXT.test(b.textContent))) settle(c, DRAFT_TXT.test(b.textContent));
    };
    document.addEventListener("input", onEdit, true);
    document.addEventListener("change", onEdit, true);
    document.addEventListener("submit", onSubmit, true);
    document.addEventListener("click", onClick, true);
    return () => {
      document.removeEventListener("input", onEdit, true);
      document.removeEventListener("change", onEdit, true);
      document.removeEventListener("submit", onSubmit, true);
      document.removeEventListener("click", onClick, true);
    };
  }, [active, pathname, clearDraft]);

  // The phone app asks before switching bottom tabs; answer with the same prompt.
  useEffect(() => {
    const send = (msg) => (window.ReactNativeWebView ? window.ReactNativeWebView.postMessage(msg) : window.parent !== window && window.parent.postMessage(msg, "*"));
    const on = (e) => {
      const d = e.data;
      if (!d || d.type !== "sb_leave") return;
      const open = [...dirty.current].filter((c) => c.isConnected);
      if (!open.length) { send(`sb_leave_ok:${d.id}`); return; }
      send(`sb_leave_wait:${d.id}`);
      setPrompt({ containers: open, go: () => send(`sb_leave_ok:${d.id}`), stay: () => send(`sb_leave_stay:${d.id}`) });
    };
    window.addEventListener("message", on);
    // Tell the phone app whenever a form has unsaved changes, so it can ask before switching tabs.
    let last = null;
    const tick = setInterval(() => {
      const now = [...dirty.current].some((c) => c.isConnected) ? 1 : 0;
      if (now !== last && (window.ReactNativeWebView || window.parent !== window)) { last = now; send(`sb_dirty:${now}`); }
    }, 400);
    return () => { window.removeEventListener("message", on); clearInterval(tick); };
  }, []);

  // Prompt before leaving with unsaved changes: links, closing dialogs, the browser.
  useEffect(() => {
    if (!active) return undefined;
    const live = () => [...dirty.current].filter((c) => c.isConnected);
    const beforeUnload = (e) => { if (live().length) { e.preventDefault(); e.returnValue = ""; } };
    const guard = (e) => {
      if (prompt) { if (e.type !== "click" && e.target.closest?.(".sb-guard")) e.stopPropagation(); return; }
      if (bypass.current) return;
      const open = live();
      if (!open.length) return;
      const a = e.target.closest?.("a[href]");
      if (e.type === "click" && a && a.origin === window.location.origin && !a.target && !(a.pathname === pathname && a.search === search)) {
        e.preventDefault(); e.stopPropagation();
        setPrompt({ containers: open, go: () => nav(a.pathname + a.search + a.hash) });
        return;
      }
      const dlg = open.find((c) => c.getAttribute("role") === "dialog");
      if (!dlg) return;
      const closeBtn = e.type === "click" && e.target.closest?.("button");
      const isClose = closeBtn && dlg.contains(closeBtn) && (/^(cancel|close|discard)$/i.test(closeBtn.textContent.trim()) || /close/i.test(closeBtn.getAttribute("aria-label") || "") || closeBtn.querySelector(".sr-only")?.textContent === "Close");
      const outside = e.type === "pointerdown" && !dlg.contains(e.target) && !e.target.closest?.("[data-radix-popper-content-wrapper], [role='listbox'], .sb-guard");
      const esc = e.type === "keydown" && e.key === "Escape" && !document.querySelector("[data-radix-popper-content-wrapper]");
      if (isClose || outside || esc) {
        e.preventDefault(); e.stopPropagation();
        const target = closeBtn;
        setPrompt({ containers: [dlg], go: () => { dirty.current.delete(dlg); bypass.current = true; if (target) target.click(); else document.dispatchEvent(new KeyboardEvent("keydown", { key: "Escape", bubbles: true })); bypass.current = false; } });
      }
    };
    window.addEventListener("beforeunload", beforeUnload);
    window.addEventListener("click", guard, true);
    window.addEventListener("pointerdown", guard, true);
    window.addEventListener("keydown", guard, true);
    window.addEventListener("focusin", guard, true);
    return () => {
      window.removeEventListener("focusin", guard, true);
      window.removeEventListener("beforeunload", beforeUnload);
      window.removeEventListener("click", guard, true);
      window.removeEventListener("pointerdown", guard, true);
      window.removeEventListener("keydown", guard, true);
    };
  }, [active, pathname, search, nav, prompt]);

  if (!prompt) return null;
  const leave = () => { const p = prompt; p.containers.forEach((c) => dirty.current.delete(c)); setPrompt(null); p.go(); };
  const saveAndLeave = async () => {
    const p = prompt;
    const ok = (await Promise.all(p.containers.map(async (c) => {
      const own = [...c.querySelectorAll("button")].find((b) => DRAFT_TXT.test(b.textContent) && !b.classList.contains("sb-draft-btn") && !b.disabled);
      if (own) {
        const wait = nextToast(3000);
        bypass.current = true; own.click(); bypass.current = false;
        if ((await wait) === "success") { dirty.current.delete(c); return true; }
      }
      return saveDraft(c, true);
    }))).every(Boolean);
    if (!ok) return;
    if (p.containers.some((c) => ![...c.querySelectorAll("button")].some((b) => DRAFT_TXT.test(b.textContent) && !b.classList.contains("sb-draft-btn")))) toast.success("Draft saved. Reopen this form to pick it up.");
    setPrompt(null);
    p.go();
  };
  return (
    <div className="sb-guard fixed inset-0 z-[1000] grid place-items-center bg-black/50 p-4" style={{ pointerEvents: "auto" }} role="alertdialog" aria-modal="true" aria-labelledby="sb-guard-title" data-testid="unsaved-prompt">
      <div className="w-full max-w-md rounded-xl bg-white p-6 shadow-2xl">
        <h2 id="sb-guard-title" className="font-display text-[22px] font-semibold">You Have Unsaved Changes</h2>
        <p className="mt-2 text-[15px] text-ink-secondary">Save your progress as a draft before you leave? Drafts can be saved with required fields still blank.</p>
        <div className="mt-6 flex flex-wrap justify-end gap-2">
          <button type="button" onClick={() => { prompt.stay?.(); setPrompt(null); }} className="h-10 px-4 rounded-md border border-border-strong text-[15px] font-semibold" data-testid="unsaved-stay">Keep Editing</button>
          <button type="button" onClick={leave} className="h-10 px-4 rounded-md border border-danger text-danger text-[15px] font-semibold" data-testid="unsaved-leave">Leave Without Saving</button>
          <button type="button" onClick={saveAndLeave} className="h-10 px-4 rounded-md bg-brand text-white text-[15px] font-semibold" data-testid="unsaved-save-draft">Save Draft and Leave</button>
        </div>
      </div>
    </div>
  );
}
