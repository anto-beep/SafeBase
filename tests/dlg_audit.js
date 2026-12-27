() => {
  const d = [...document.querySelectorAll("[role='dialog']")].pop();
  if (!d) return null;
  const rows = [];
  d.querySelectorAll("input, select, textarea, button[role='combobox']").forEach((el) => {
    if (el.offsetParent === null) return;
    if (["checkbox", "radio", "file", "hidden", "search"].includes(el.type)) return;
    let lab = null;
    if (el.id) lab = d.querySelector(`label[for="${CSS.escape(el.id)}"]`);
    if (!lab) lab = el.closest("label");
    if (!lab) { let n = el; for (let i = 0; i < 4 && n.parentElement; i++) { n = n.parentElement; const ls = [...n.querySelectorAll("label")].filter((l) => l.compareDocumentPosition(el) & 4); if (ls.length) { lab = ls[ls.length - 1]; break; } } }
    const lt = (lab?.textContent || el.placeholder || el.dataset.testid || el.name || "?").trim().slice(0, 40);
    const req = el.required || el.getAttribute("aria-required") === "true";
    const tagged = !!lab?.querySelector(".req-tag") || /required/i.test(lab?.textContent || "");
    rows.push(`${req ? "R" : "-"}${tagged ? "T" : "-"} ${el.tagName.toLowerCase()}${el.getAttribute("role") === "combobox" ? "(cb)" : ""}:${lt}`);
  });
  return { title: d.querySelector("h2, h3")?.textContent?.trim(), rows };
}
