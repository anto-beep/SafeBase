import requests
U = "https://whs-evidence-hub--60ojzmiv.preview.emergentagent.com"
AUD = open("/app/tests/tc_audit.js").read()


async def login(page, ind=None):
    tok = requests.post(f"{U}/api/auth/login", json={"email": "safebaseadmin@test.com", "password": "SafeBaseAdmin#2026"}).json()["token"]
    if ind:
        requests.patch(f"{U}/api/auth/me/industry", json={"industry": ind}, headers={"Authorization": f"Bearer {tok}"})
    await page.evaluate(f"localStorage.setItem('st_token','{tok}')")
    return tok


async def links(page):
    await page.goto(f"{U}/dashboard"); await page.wait_for_timeout(3000)
    groups = await page.evaluate("()=>[...document.querySelectorAll('aside button')].map(b=>b.textContent.trim())")
    out = []
    for g in groups:
        if g in ("Collapse",):
            continue
        try:
            await page.locator("aside button", has_text=g).first.click(timeout=2000)
            await page.wait_for_timeout(300)
        except Exception:
            pass
        cur = await page.evaluate("""()=>[...document.querySelectorAll('aside a[href^="/dashboard"]')].map(a=>[a.getAttribute('href'),a.textContent.trim()])""")
        for c in cur:
            if c[0] not in [x[0] for x in out]:
                out.append(c + [g])
    return out


async def crawl(page, ind, maxn=10):
    await login(page, ind)
    ls = await links(page)
    grp = {}
    for h, n, g in ls:
        grp.setdefault(g, []).append(n)
    print("IND", ind, len(ls), grp)
    for h, name, g in ls:
        if "/incidents/new" in h or "settings" in h or g == "Settings":
            continue
        try:
            await page.goto(U + h); await page.wait_for_timeout(3300)
            res = await page.evaluate(AUD)
            if res:
                await page.wait_for_timeout(5000)
                res = await page.evaluate(AUD)
            h1 = await page.evaluate("()=>document.querySelector('#main h1')?.textContent")
            if res:
                print(h, "|", h1, "|", res[:maxn])
        except Exception as e:
            print("ERR", h, str(e)[:100])
