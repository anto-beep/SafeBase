import re
from crawl import U
DLG = open("/app/tests/dlg_audit.js").read()
OPEN = re.compile(r"^(\+\s*)?(add|new|log|record|create|lodge|issue|register|start|schedule|book)\b", re.I)
SAVE = re.compile(r"^(save|submit|add|create|lodge|send|confirm|update|complete|finish|record|log|issue|publish|generate)", re.I)


async def toast_text(page):
    try:
        t = await page.locator("[data-sonner-toast]").all_inner_texts()
        return " / ".join(x.replace("\n", " ")[:90] for x in t)
    except Exception:
        return ""


async def audit_route(page, route, pick=None):
    await page.goto(U + route); await page.wait_for_timeout(2500)
    btns = page.locator("#main button")
    n = await btns.count()
    cand = None
    for i in range(n):
        b = btns.nth(i)
        try:
            t = (await b.inner_text()).strip()
        except Exception:
            continue
        if not await b.is_visible():
            continue
        if (pick and pick.lower() in t.lower()) or (not pick and OPEN.match(t)):
            cand = (b, t); break
    if not cand:
        print(route, "NO ADD BUTTON"); return
    await cand[0].click(); await page.wait_for_timeout(1200)
    res = await page.evaluate(DLG)
    if not res:
        print(route, f"[{cand[1]}] no dialog opened"); return
    # click save
    dl = page.locator("[role='dialog']").last
    sb = dl.locator("button")
    m = await sb.count(); saved = None
    for i in range(m - 1, -1, -1):
        t = (await sb.nth(i).inner_text()).strip()
        if SAVE.match(t) and await sb.nth(i).is_visible():
            saved = t
            await sb.nth(i).click(); break
    await page.wait_for_timeout(900)
    still = await page.locator("[role='dialog']").count()
    tt = await toast_text(page)
    missing = [r for r in res["rows"] if not r.startswith("RT")]
    print(f"{route} [{cand[1]}] '{res['title']}' fields={len(res['rows'])} NOT_REQ/UNTAGGED={missing} | save='{saved}' dialog_open_after={still>0} toast='{tt[:120]}'")
    await page.keyboard.press("Escape"); await page.wait_for_timeout(300)
