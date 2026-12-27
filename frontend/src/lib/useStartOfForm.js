import { useEffect } from "react";

// Any "Add", "New", "Create", "Start", "Report" or "Log" button takes the user to the top of the form it opens.
const NEW_TXT = /^\s*(\+\s*)?(add|new|create|start|report|log|record|schedule|book)\b/i;
const FORMS = "#main form, #main [data-testid$='-record'], #main [data-testid$='-form'], #main [data-testid$='-wizard']";

export default function useStartOfForm() {
  useEffect(() => {
    const onClick = (e) => {
      const b = e.target.closest?.("button, a");
      if (!b) return;
      const edit = /(^|-)edit(-|$)/i.test(b.dataset.testid || "") || /^\s*edit\b/i.test(b.textContent || "") || /^edit\b/i.test(b.getAttribute("aria-label") || "");
      if (!b || b.closest("[role='dialog'], header, nav, aside") || !(edit || NEW_TXT.test(b.textContent || ""))) return;
      const before = new Set(document.querySelectorAll(FORMS));
      const path = window.location.pathname + window.location.search;
      setTimeout(() => {
        const dlg = document.querySelector("[role='dialog']");
        if (dlg) { dlg.scrollTop = 0; dlg.querySelector("input, textarea, select, button[role='combobox']")?.focus({ preventScroll: true }); return; }
        if (window.location.pathname + window.location.search !== path) { window.scrollTo(0, 0); return; }
        const fresh = [...document.querySelectorAll(FORMS)].find((f) => !before.has(f)) || (edit && document.querySelector(FORMS));
        if (fresh) window.scrollTo({ top: fresh.getBoundingClientRect().top + window.scrollY - 72, behavior: "smooth" });
      }, 350);
    };
    document.addEventListener("click", onClick);
    return () => document.removeEventListener("click", onClick);
  }, []);
}
