"""Second pass: dark containers -> light surfaces; keep white text only on filled controls."""
import re
import pathlib

ROOT = pathlib.Path("/app/frontend/src")
CONTROL_TAGS = {"button", "Button", "Link", "NavLink", "a"}
FILLED = re.compile(r"(?<![:\w-])bg-(brand|danger|success|info|red-[5-9]00|emerald-[6-9]00|green-[6-9]00|blue-[6-9]00|slate-[89]00|black|warning)(?![\w-])")
TAG = re.compile(r"<([A-Za-z][\w.]*)\b((?:[^<>]|=>)*?)className=(\"[^\"]*\"|\{`[^`]*`\})", re.S)

CONTAINER_SUBS = [
    (r"(?<![:\w-])bg-brand(?![\w-])", "bg-surface border border-border-subtle rounded-lg"),
]
TEXT_SUBS = [
    (r"(?<![:\w-])text-white/[0-9]+", "text-ink-secondary"),
    (r"(?<![:\w-])text-white(?![\w/-])", "text-ink"),
    (r"hover:text-white(?![\w/-])", "hover:text-ink"),
    (r"(?<![:\w-])border-white/[0-9]+", "border-border-subtle"),
    (r"hover:bg-white/[0-9]+", "hover:bg-surface-hover"),
    (r"(?<![:\w-])bg-white/[0-9]+", "bg-surface-sunken"),
    (r"(?<![:\w-])text-warning(?![\w-])", "text-warning"),
]


def fix_class(tag, cls):
    is_control = tag in CONTROL_TAGS
    filled = bool(FILLED.search(cls))
    if not is_control and re.search(r"(?<![:\w-])bg-brand(?![\w/-])", cls) and "rounded-full" not in cls and not re.search(r"\b(w|h)-(\d|\[)", cls):
        for p, r in CONTAINER_SUBS:
            cls = re.sub(p, r, cls)
        filled = bool(FILLED.search(cls))
    if not filled:
        for p, r in TEXT_SUBS:
            cls = re.sub(p, r, cls)
    return cls


def main():
    changed = 0
    for f in ROOT.rglob("*.jsx"):
        if "components/ui" in str(f) or "components/shell" in str(f):
            continue
        src = f.read_text()

        def repl(m):
            tag, attrs, cls = m.group(1), m.group(2), m.group(3)
            return f"<{tag}{attrs}className={fix_class(tag, cls)}"
        out = TAG.sub(repl, src)
        if out != src:
            f.write_text(out)
            changed += 1
    print("files", changed)


if __name__ == "__main__":
    main()
