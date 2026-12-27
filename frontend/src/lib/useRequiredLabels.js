import { useEffect } from "react";
import { titleCase } from "@/lib/titleCase";

const SEL = "input[required], select[required], textarea[required], [aria-required='true']";

function labelFor(el) {
  if (el.id) {
    const l = document.querySelector(`label[for="${CSS.escape(el.id)}"]`);
    if (l) return l;
  }
  const wrap = el.closest("label");
  if (wrap) return wrap;
  let node = el;
  for (let i = 0; i < 4 && node && node.parentElement; i += 1) {
    const parent = node.parentElement;
    const labels = [...parent.querySelectorAll(":scope > label, :scope > div > label")].filter((l) => l.compareDocumentPosition(el) & Node.DOCUMENT_POSITION_FOLLOWING);
    if (labels.length) return labels[labels.length - 1];
    node = parent;
  }
  return null;
}

const TC = "h1, h2, h3, h4, figcaption, [role='tab'], [role='option'], [role='menuitem'], option, label, .label-eyebrow, th, button, [role='combobox'] > span, .sb-section-title, .sb-report-section, [data-tc], a.inline-flex";

function titleCaseUi() {
  const main = document.querySelector("#main:not(.site-main)");
  if (!main) return;
  const roots = [main, ...document.querySelectorAll("[data-radix-popper-content-wrapper], [role='dialog'], [role='listbox']")];
  roots.forEach((r) => r.querySelectorAll(TC).forEach((el) => {
    if (el.closest("[data-no-titlecase], td, [contenteditable='true']")) return;
    el.childNodes.forEach((n) => {
      if (n.nodeType !== 3) return;
      const t = n.nodeValue;
      if (!t.trim() || t.length > 80) return;
      const v = titleCase(t);
      if (v !== t) n.nodeValue = v;
    });
  }));
}

const OPTIONAL_TXT = /(note|comment|remark|optional|search|filter|photo|file|attachment|other details|abn|website|url)/i;

// In dashboard dialogs every field is required except notes-style fields.
function requireDialogFields() {
  if (!document.querySelector("#main:not(.site-main)")) return;
  document.querySelectorAll("[role='dialog'] :is(input, select, textarea)").forEach((el) => {
    if (el.dataset.reqAuto || el.required || el.dataset.optional !== undefined || el.closest("[data-optional]")) return;
    el.dataset.reqAuto = "1";
    if (["checkbox", "radio", "file", "hidden", "search", "submit", "button", "range", "color"].includes(el.type) || el.readOnly || el.disabled) return;
    const l = labelFor(el);
    const txt = `${l?.textContent || ""} ${el.name || ""} ${el.placeholder || ""} ${el.dataset.testid || ""}`;
    if (!l || OPTIONAL_TXT.test(txt)) return;
    el.required = true;
  });
}

// A label showing "Required" makes its field required, so the tag is always enforced.
function enforceTagged() {
  document.querySelectorAll(".req-tag").forEach((t) => {
    const l = t.closest("label, p, span, div");
    if (!l || l.dataset.reqLinked) return;
    l.dataset.reqLinked = "1";
    const el = (l.htmlFor && document.getElementById(l.htmlFor)) || l.parentElement?.querySelector(":scope > input, :scope > select, :scope > textarea, :scope > div input:not([type=hidden]), :scope > div select, :scope > div textarea");
    if (el && !["checkbox", "radio", "file", "search"].includes(el.type) && !el.disabled) { el.required = true; el.dataset.reqTagged = "1"; el.setAttribute("aria-required", "true"); }
  });
}

function tag(root) {
  titleCaseUi();
  requireDialogFields();
  enforceTagged();
  document.querySelectorAll(SEL).forEach((el) => {
    if (el.type === "hidden" || el.dataset.reqTagged) return;
    el.dataset.reqTagged = "1";
    el.setAttribute("aria-required", "true");
    const l = labelFor(el);
    if (!l || l.querySelector(".req-tag") || /\brequired\b/i.test(l.textContent)) return;
    const s = document.createElement("span");
    s.className = "req-tag";
    s.textContent = "Required";
    s.dataset.auto = "1";
    l.appendChild(s);
  });
}

const SAVE = /^(save|submit|add|create|lodge|send|confirm|update|complete|finish|record|log|issue|publish|generate)/i;

function blank(el) {
  if (el.disabled || el.offsetParent === null) return false;
  if (el.type === "checkbox" || el.type === "radio") {
    return el.name ? !document.querySelector(`input[name="${CSS.escape(el.name)}"]:checked`) : !el.checked;
  }
  return !String(el.value ?? "").trim();
}

function onClick(e) {
  const btn = e.target.closest("button");
  if (!btn || btn.disabled || btn.dataset.skipRequired !== undefined) return;
  const scope = btn.closest("[role='dialog'], form, [data-form-scope], [data-testid='contractor-record']");
  if (!scope) return;
  const text = (btn.textContent || "").trim();
  if (/^(cancel|close|back|previous|clear|reset|remove|delete|skip|discard|save draft|save progress|add myself)/i.test(text) || btn.closest("[data-radix-popper-content-wrapper]")) return;
  const isSubmit = btn.getAttribute("type") === "submit" || SAVE.test(text);
  if (!isSubmit) return;
  const missing = [...scope.querySelectorAll(SEL)].filter((el) => el.matches("input, select, textarea") && blank(el));
  if (!missing.length) return;
  e.preventDefault();
  e.stopPropagation();
  missing.forEach((el) => el.setAttribute("aria-invalid", "true"));
  missing[0].focus();
  const names = [...new Set(missing.map((el) => (labelFor(el)?.textContent || el.placeholder || el.name || "a field").replace(/Required/g, "").trim()))];
  const msg = `Complete the required fields: ${names.slice(0, 6).join(", ")}`;
  // Show the reason inside the form too, right above the buttons, so it is never missed behind a dialog.
  let box = scope.querySelector("[data-req-summary]");
  if (!box) {
    box = document.createElement("div");
    box.dataset.reqSummary = "1";
    box.setAttribute("role", "alert");
    box.setAttribute("data-testid", "required-fields-summary");
    box.className = "rounded-md border border-danger bg-danger-tint px-3 py-2 text-[14px] font-semibold text-danger";
    const row = btn.parentElement;
    row.parentElement ? row.parentElement.insertBefore(box, row) : scope.appendChild(box);
  }
  box.textContent = msg;
  import("sonner").then(({ toast }) => toast.error(msg, { id: "required-fields" }));
}

// Every required input gets a visible "Required" tag on its label, wherever the screen forgot one.
export default function useRequiredLabels(rootSelector = "#main") {
  useEffect(() => {
    const root = document.querySelector(rootSelector) || document.body;
    tag(root);
    let t = null;
    const obs = new MutationObserver(() => { clearTimeout(t); t = setTimeout(() => tag(root), 120); });
    obs.observe(root, { childList: true, subtree: true });
    document.addEventListener("click", onClick, true);
    const clear = (e) => {
      if (e.target.matches?.("[aria-invalid='true']") && !blank(e.target)) e.target.removeAttribute("aria-invalid");
      const scope = e.target.closest?.("[role='dialog'], form, [data-form-scope]");
      const box = scope?.querySelector("[data-req-summary]");
      if (box && !scope.querySelector("[aria-invalid='true']")) box.remove();
    };
    document.addEventListener("input", clear, true);
    return () => { obs.disconnect(); clearTimeout(t); document.removeEventListener("click", onClick, true); document.removeEventListener("input", clear, true); };
  }, [rootSelector]);
}
