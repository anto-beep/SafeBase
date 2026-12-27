# Snippet body reused in browser_automation: sweep every sidebar module for a set of industries as super
SWEEP = r'''
async def login_super():
    await page.goto(BASE + "/login")
    await page.fill('[data-testid="login-email-input"]', "safebaseadmin@test.com")
    await page.fill('[data-testid="login-password-input"]', "SafeBaseAdmin#2026")
    await page.click('[data-testid="login-submit-btn"]')
    await page.wait_for_url("**/dashboard**", timeout=20000)

async def sweep(ind):
    await page.evaluate("""async (ind) => { localStorage.removeItem('sb_act_as'); await fetch('/api/auth/me/industry', {method:'PATCH', headers:{'Content-Type':'application/json', Authorization:'Bearer '+localStorage.getItem('st_token')}, body: JSON.stringify({industry: ind})}); }""", ind)
    await page.goto(BASE + "/dashboard"); await page.wait_for_timeout(3500)
    h1 = await page.locator("h1").first.inner_text()
    toggles = page.locator('[data-testid^="nav-group-toggle-"]')
    for i in range(await toggles.count()):
        t = toggles.nth(i)
        if (await t.get_attribute("aria-expanded")) != "true":
            await t.click(); await page.wait_for_timeout(150)
    links = await page.evaluate("""() => [...new Set([...document.querySelectorAll('[data-testid=dashboard-sidebar-nav] a[href]')].map(a => a.getAttribute('href')))]""")
    gated, errs = [], []
    for href in links:
        await page.evaluate("(h)=>{window.history.pushState({}, '', h); window.dispatchEvent(new PopStateEvent('popstate'));}", href)
        await page.wait_for_timeout(1300)
        txt = await page.evaluate("document.querySelector('main')?.innerText || document.body.innerText")
        if await page.locator('[data-testid="capability-gate"]').count() or "is not part of this account" in txt:
            gated.append(href)
        if "Something went wrong" in txt or "Not found" in txt[:300]:
            errs.append(href)
    print(f"[{ind}] h1={h1!r} modules={len(links)} workers_link={any('worker' in l for l in links)} gated={gated} errors={errs}")
    print(f"[{ind}] links={links}")
'''
