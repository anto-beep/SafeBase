() => {
  const SMALL = new Set(["a","an","and","as","at","but","by","for","from","in","into","nor","of","on","or","per","the","to","via","vs","with"]);
  const tc = (text) => text.split(/(\s+)/).map((w, i) => {
    if (/^\s+$/.test(w) || !w) return w;
    if (/[A-Z].*[A-Z]|\d/.test(w) || w.includes("@")) return w;
    if (i > 0 && SMALL.has(w.toLowerCase())) return w.toLowerCase();
    return w.replace(/^([("'“]?)([a-z])/, (_, p, c) => p + c.toUpperCase()).replace(/-([a-z])/g, (_, c) => `-${c.toUpperCase()}`);
  }).join("");
  const main = document.querySelector("#main") || document.body;
  const out = new Set();
  const vis = (el) => el.offsetParent !== null || el.tagName === "OPTION";
  main.querySelectorAll("*").forEach((el) => {
    if (!vis(el)) return;
    if (el.closest("td, [data-no-titlecase], input, textarea, [contenteditable='true'], aside nav")) return;
    const tagn = el.tagName;
    const cs = getComputedStyle(el);
    const isHead = /^(H1|H2|H3|H4|H5|TH|LABEL|BUTTON|FIGCAPTION|OPTION)$/.test(tagn) || ["tab","option","menuitem"].includes(el.getAttribute("role"));
    const bold = parseInt(cs.fontWeight, 10) >= 600 && parseFloat(cs.fontSize) >= 13;
    const upper = cs.textTransform === "uppercase";
    if (!isHead && !bold) return;
    if (upper) return;
    el.childNodes.forEach((n) => {
      if (n.nodeType !== 3) return;
      const t = n.nodeValue.trim();
      if (!t || t.length > 50 || /[.?!:]$/.test(t) || t.split(/\s+/).length < 2 && !/^[a-z]/.test(t)) return;
      if (/^[a-z]/.test(t) && t.split(/\s+/).length === 1 && t.length < 3) return;
      if (tc(t) !== t) out.add(`${tagn.toLowerCase()}${isHead ? "" : "(bold)"}: "${t}"`);
    });
  });
  return [...out].slice(0, 25);
}
