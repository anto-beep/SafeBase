import { useEffect, useRef } from "react";
import { useLocation } from "react-router-dom";

/**
 * ScrollToTop, resets window scroll to the top on every route change.
 * Honours in-page hash links (e.g. /resources#ai): if a hash is present, we
 * scroll to that element instead. Mounted once at the App root.
 */
export default function ScrollToTop() {
  const { pathname, search, hash, key } = useLocation();
  const prev = useRef({ pathname, search });

  useEffect(() => { if ("scrollRestoration" in window.history) window.history.scrollRestoration = "manual"; }, []);

  useEffect(() => {
    if (hash) {
      const el = document.getElementById(hash.replace("#", ""));
      if (el) {
        el.scrollIntoView({ behavior: "auto", block: "start" });
        return;
      }
    }
    const p = prev.current;
    prev.current = { pathname, search };
    if (p.pathname === pathname && p.search !== search) return;
    if (new URLSearchParams(search).get("resume_draft")) return;
    const top = () => { window.scrollTo({ top: 0, left: 0, behavior: "instant" }); document.querySelectorAll("[data-scroll-top]").forEach((el) => el.scrollTo({ top: 0 })); };
    top();
    // A closing menu sheet restores its saved scroll position after navigation; reset again once it has.
    const timers = [80, 350].map((ms) => setTimeout(top, ms));
    return () => timers.forEach(clearTimeout);
  }, [pathname, search, hash, key]);

  return null;
}
