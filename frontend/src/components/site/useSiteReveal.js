import { useEffect } from "react";
import { useLocation } from "react-router-dom";

const TARGETS = "#main section > div > div > *, #main section h2, #main section ol > li, #main section ul > li, #main figure, #main article";

// Decorative entrance reveal for public pages. Content is visible without it.
export function useSiteReveal() {
  const { pathname } = useLocation();
  useEffect(() => {
    if (window.matchMedia("(prefers-reduced-motion: reduce)").matches || !("IntersectionObserver" in window)) return undefined;
    const io = new IntersectionObserver((entries) => {
      entries.forEach((e) => { if (e.isIntersecting) { e.target.classList.add("sb-in"); io.unobserve(e.target); } });
    }, { rootMargin: "0px 0px -8% 0px", threshold: 0.08 });
    const t = setTimeout(() => {
      document.querySelectorAll(TARGETS).forEach((el) => {
        if (el.closest("[data-no-reveal]") || el.classList.contains("sb-reveal")) return;
        const r = el.getBoundingClientRect();
        if (r.top < window.innerHeight * 0.9) return;
        const sibs = el.parentElement ? [...el.parentElement.children].indexOf(el) : 0;
        el.style.setProperty("--sb-delay", `${Math.min(sibs, 6) * 70}ms`);
        el.classList.add("sb-reveal");
        io.observe(el);
      });
    }, 60);
    return () => { clearTimeout(t); io.disconnect(); };
  }, [pathname]);
}
