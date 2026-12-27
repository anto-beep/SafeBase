"""One-off codemod: legacy palette/classes -> SafeBase design tokens."""
import re
import pathlib

ROOT = pathlib.Path("/app/frontend/src")
SKIP = {"lib/downloadAsWord.js"}

HEX = {
    "var(--ink-muted)": "6B7280 9CA3AF 94A3B8 64748B",
    "var(--border-subtle)": "E5E7EB F3F4F6 F5F5F5",
    "var(--accent-amber)": "FFCC00 E6A70A FACC15 EAB308 FCD34D FEBC2E",
    "var(--data-4)": "0DC4B5",
    "var(--warning)": "F59E0B D97706 92400E 78350F",
    "var(--danger)": "DC2626 B91C1C FF5E5E 7F1D1D FF5F57",
    "var(--brand)": "0F4C5C 1B3A5C 0A1F44 0E2C5C 1E3A8A 0E3B3B",
    "var(--success)": "10B981 22C55E 4CAF8F 28C840 96BF48",
    "var(--data-1)": "2196A6 0EA5E9 60A5FA",
    "var(--ink)": "0A0A0A 0F172A 1C2526 0B1220 0A0F1A 2C1810 5B2A0A 1A1300",
    "var(--ink-secondary)": "475569",
    "var(--data-3)": "A855F7 7C3AED 5B2D8E 4C1D95",
    "var(--ind-hospitality)": "7C1D3F C7405B E91E8C",
    "var(--data-2)": "F97316 FF6B35",
    "var(--surface-sunken)": "F4F6F7 F4F8FB F1ECE0 F9F5FF",
    "var(--surface)": "FFFFFF",
}
HEX_MAP = {h: v for v, hs in HEX.items() for h in hs.split()}

CLASS_SUBS = [
    (r"\bhover:bg-authority\b", "hover:bg-brand-hover"),
    (r"\bhover:bg-ink\b", "hover:bg-brand-hover"),
    (r"\bbg-ink\b", "bg-brand"),
    (r"\bborder-ink\b", "border-border-strong"),
    (r"\bhover:border-ink\b", "hover:border-brand"),
    (r"\bhover:bg-warning\b", "hover:bg-highlight-tint"),
    (r"\bbg-warning\b(?!-)", "bg-highlight-tint"),
    (r"\bfont-black\b", "font-semibold"),
    (r"\s?\btracking-(?:tighter|tight|widest|wider|wide|\[0\.\d+em\])\b", ""),
    (r"\s?\buppercase\b", ""),
    (r"\brounded-none\b", "rounded-md"),
    (r"\bshadow-2xl\b", "shadow-md"),
]


def hex_repl(m):
    key = m.group(1).upper()
    return HEX_MAP.get(key, m.group(0))


def main():
    stats = {}
    for f in ROOT.rglob("*"):
        if f.suffix not in (".jsx", ".js") or "components/ui" in str(f):
            continue
        rel = str(f.relative_to(ROOT))
        src = f.read_text()
        out = src
        if rel not in SKIP:
            out = re.sub(r"#([0-9a-fA-F]{6})\b", hex_repl, out)
        for pat, rep in CLASS_SUBS:
            out = re.sub(pat, rep, out)
        if out != src:
            f.write_text(out)
            stats[rel] = sum(1 for a, b in zip(src.splitlines(), out.splitlines()) if a != b)
    for k, v in sorted(stats.items()):
        print(f"{v:4d}  {k}")
    print("files:", len(stats))


if __name__ == "__main__":
    main()
