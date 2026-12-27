"""One-off codemod: Title Case / ALL CAPS interface strings -> sentence case."""
import re
import pathlib
import sys

ROOT = pathlib.Path("/app/frontend/src")

ACRONYMS = set("""SWMS HACCP SIRS NDIS CoR RSA FSS AHPRA NHVR ABN ACN WHS AI PDF CSV PNG SMS GST API ID IDs KPI KPIs HR CEO QR URL CBD
NSW VIC QLD WA SA TAS NT ACT AU NZ UK US OK EHO PPE SDS FFD HVA HVNL NHVAS BFM AFM ACQSC FSANZ GPS IoT LTIFR TRIFR PCBU
HRCW SWP SWPs JSA ISO RTO OHS CPD EAP PWA SSO 2FA FAQ FAQs ESG IT EV VIN AUD MFA SOP SOPs JSON XML DOCX ROI TV USB RFID
ICU CPR AED LGA EWD CCTV OTP LIC RTW PIN WWCC NDISWC USI AQF VET TAFE ATO AFP ASIC TFN BSB B2B SaaS CRM ERP UI UX
FAQ PDFs CSVs AML EPA SafeWork""".split())
FIXED = {"COR": "CoR", "IOT": "IoT", "SAAS": "SaaS", "IDS": "IDs", "KPIS": "KPIs", "SOPS": "SOPs", "SWPS": "SWPs", "PDFS": "PDFs"}
PROPER = {w.lower(): w for w in """SafeBase Australia Australian Australians WorkSafe Google Claude Xero MYOB Stripe Slack Zapier Microsoft
Apple iOS Android Sydney Melbourne Canberra Brisbane Perth Adelaide Hobart Darwin Queensland Victoria Tasmania Gmail Outlook
January February March April May June July August September October November December Monday Tuesday Wednesday Thursday
Friday Saturday Sunday Sonnet Resend Twilio Teams Excel Word I Deputy Tanda Employment Hero KeyPay QuickBooks
TradeCheck TradeInduct Comcare Fair Work Act Code Standard Standards Commonwealth Emergent Canva LinkedIn WhatsApp""".split()}
PHRASES = ["Safe Work Australia", "New South Wales", "Western Australia", "South Australia", "Northern Territory",
           "Australian Capital Territory", "Food Standards Code", "Heavy Vehicle National Law", "Fair Work",
           "Privacy Act", "Employment Hero", "Model Code of Practice", "Aged Care Quality and Safety Commission"]

WORD = re.compile(r"[A-Za-z][A-Za-z0-9'’]*")


def letters(s):
    return [c for c in s if c.isalpha()]


def is_shouting(s):
    ls = letters(s)
    if len(ls) < 4 or any(c.islower() for c in ls):
        return False
    words = WORD.findall(s)
    return any(w not in ACRONYMS and w.upper() not in FIXED for w in words)


def is_title(s):
    words = [w for w in WORD.findall(s) if w not in ACRONYMS and not w.isupper() and w.lower() not in PROPER]
    if len(WORD.findall(s)) < 2 or not words:
        return False
    plain = lambda w: w[0].isupper() and w[1:].islower()
    pool = [w for w in words if len(w) >= 3] or words
    later = [w for w in words if plain(w) and w is not WORD.findall(s)[0]]
    return sum(plain(w) for w in pool) / len(pool) >= 0.75 and len(later) >= 1


def convert(s):
    shouting = is_shouting(s)
    if not shouting and not is_title(s):
        return s

    def fix(m):
        w = m.group(0)
        if w.upper() in FIXED and (shouting or w.isupper()):
            return FIXED[w.upper()]
        if w in ACRONYMS:
            return w
        if not shouting and w.isupper() and len(w) >= 2:
            return w
        if not shouting and any(c.isupper() for c in w[1:]):
            return w  # camel-ish brand e.g. SafeBase
        if w.lower() in PROPER:
            return PROPER[w.lower()]
        return w.lower()

    out = WORD.sub(fix, s)
    for p in PHRASES:
        out = re.sub(re.escape(p), p, out, flags=re.I)

    def cap(m):
        return m.group(1) + m.group(2).upper()
    out = re.sub(r"(^[^A-Za-z]*)([a-z])", cap, out, count=1)
    out = re.sub(r"([.!?]\s+)([a-z])", cap, out)
    return out


JSX_TEXT = re.compile(r"(?<![=\-])>([^<>{}`]*[A-Za-z][^<>{}`]*)<")
PROP_STR = re.compile(
    r"""(\b(?:label|title|placeholder|heading|subtitle|eyebrow|badge|cta\w*|aria-label|button|buttonLabel|submitLabel|tab|nav|kicker)\s*[:=]\s*)(["'])([^"'\n{}]+)\2""")
TOAST = re.compile(r"""(toast(?:\.\w+)?\(\s*)(["'])([^"'\n]+)\2""")


def process(src):
    n = 0

    def jsx(m):
        nonlocal n
        t = m.group(1)
        if "=>" in t or "&&" in t or "||" in t or "?" in t and ":" in t:
            return m.group(0)
        c = convert(t)
        if c != t:
            n += 1
        return ">" + c + "<"

    def prop(m):
        nonlocal n
        c = convert(m.group(3))
        if c != m.group(3):
            n += 1
        return m.group(1) + m.group(2) + c + m.group(2)

    src = JSX_TEXT.sub(jsx, src)
    src = PROP_STR.sub(prop, src)
    src = TOAST.sub(prop, src)
    return src, n


def main():
    dry = "--dry" in sys.argv
    total = 0
    for f in sorted(ROOT.rglob("*")):
        if f.suffix not in (".jsx", ".js") or "components/ui" in str(f) or f.name.endswith(".test.js"):
            continue
        src = f.read_text()
        out, n = process(src)
        if n:
            total += n
            print(f"{n:4d}  {f.relative_to(ROOT)}")
            if not dry:
                f.write_text(out)
    print("strings changed:", total)


if __name__ == "__main__":
    main()
