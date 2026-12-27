import { Link, useNavigate } from "react-router-dom";
import { siteCase } from "@/lib/titleCase";
import { useSiteReveal } from "@/components/site/useSiteReveal";
import { CaretDown, List, ShieldCheck, SignOut, SquaresFour } from "@phosphor-icons/react";
import { Sheet, SheetContent, SheetTitle, SheetTrigger } from "@/components/ui/sheet";
import { useAuth } from "@/context/AuthContext";
import { INDUSTRY_NAV } from "@/data/site.copy";
import { IndustriesMega, PlatformMega } from "./MegaMenu";

const navBtn = "inline-flex items-center gap-1 h-11 px-3.5 rounded-md text-[16.5px] font-medium text-ink hover:text-brand-800 hover:bg-surface-hover transition-colors duration-[80ms]";

function Brand() {
  return (
    <Link to="/" className="flex items-center gap-2 shrink-0 h-10" data-testid="brand-link">
      <span className="w-8 h-8 rounded-md bg-brand text-ink-inverse inline-flex items-center justify-center"><ShieldCheck size={18} weight="fill" aria-hidden="true" /></span>
      <span className="font-display font-semibold text-[18px]">SafeBase</span>
    </Link>
  );
}

function MobileMenu({ user }) {
  const link = "block py-2.5 text-[15px] border-b border-border-subtle";
  return (
    <Sheet>
      <SheetTrigger className="md:hidden h-10 w-10 inline-flex items-center justify-center rounded-md hover:bg-surface-hover" aria-label="Open menu" data-testid="mobile-menu-toggle"><List size={22} /></SheetTrigger>
      <SheetContent side="right" className="w-80 bg-surface">
        <SheetTitle className="font-display">Menu</SheetTitle>
        <nav className="mt-4" aria-label="Mobile">
          <p className="sidebar-group-header mt-2">Industries</p>
          {INDUSTRY_NAV.map((i) => <Link key={i.slug} to={`/industries/${i.slug}`} className={link}>{siteCase(i.name)}</Link>)}
          <p className="sidebar-group-header mt-4">Company</p>
          <Link to="/platform" className={link}>Platform</Link>
          <Link to="/pricing" className={link}>Pricing</Link>
          <Link to="/resources" className={link}>Resources</Link>
          <Link to={user ? "/dashboard" : "/login"} className={link}>{user ? "Dashboard" : "Log In"}</Link>
          <Link to="/register" className="mt-4 flex items-center justify-center h-11 rounded-md bg-brand text-ink-inverse font-semibold">Start 14 Day Free Trial</Link>
        </nav>
      </SheetContent>
    </Sheet>
  );
}

export function MarketingNav() {
  const { user, logout } = useAuth();
  const navigate = useNavigate();
  return (
    <header className="sticky top-0 z-40 bg-surface/90 backdrop-blur border-b border-border-subtle">
      <div className="max-w-[1200px] mx-auto px-6 h-16 flex items-center gap-6">
        <Brand />
        <nav className="hidden md:flex items-center gap-1" aria-label="Main">
          <IndustriesMega />
          <PlatformMega />
          <Link to="/pricing" className={navBtn} data-testid="nav-pricing">Pricing</Link>
          <Link to="/resources" className={navBtn} data-testid="nav-resources">Resources</Link>
        </nav>
        <div className="ml-auto flex items-center gap-2">
          {user ? (
            <>
              <Link to="/dashboard" className="hidden md:inline-flex items-center gap-2 h-12 px-6 rounded-md bg-brand text-ink-inverse text-[16.5px] font-semibold shadow-md hover:bg-brand-hover hover:-translate-y-px transition-[background-color,transform] duration-150" data-testid="nav-dashboard-btn"><SquaresFour size={20} weight="fill" aria-hidden="true" />Dashboard</Link>
              <button type="button" onClick={async () => { await logout(); navigate("/"); }} className="hidden md:inline-flex items-center gap-2 h-12 px-5 rounded-md border-2 border-brand-700 text-brand-800 bg-surface text-[16.5px] font-semibold hover:bg-brand-50 transition-colors duration-150" data-testid="nav-logout-btn"><SignOut size={20} weight="bold" aria-hidden="true" />Log Out</button>
            </>
          ) : (
            <>
              <Link to="/login" className="hidden md:inline-flex items-center h-12 px-5 rounded-md border-2 border-brand-600 text-brand-800 text-[16px] font-bold hover:bg-brand-50 transition-colors duration-150" data-testid="nav-login-btn">Log In</Link>
              <Link to="/register" className="hidden md:inline-flex items-center h-12 px-6 rounded-md bg-brand text-ink-inverse text-[16px] font-bold shadow-md hover:bg-brand-hover hover:shadow-lg transition-[background-color,box-shadow] duration-150" data-testid="nav-start-trial-btn">Start 14 Day Free Trial</Link>
            </>
          )}
          <MobileMenu user={user} />
        </div>
      </div>
    </header>
  );
}

const FOOTER = [
  ["Industries", INDUSTRY_NAV.map((i) => [i.name, `/industries/${i.slug}`])],
  ["Platform", [["Documents and SWMS", "/platform#documents"], ["Credentials and expiry", "/platform#credentials"], ["Incidents and regulators", "/platform#incidents"], ["Risk register", "/platform#risk"], ["Analytics", "/platform#analytics"], ["Academy", "/products/academy"], ["API and webhooks", "/integrations"]]],
  ["Resources", [["Pricing", "/pricing"], ["Build a quote", "/pricing#quote"], ["WHS guides by state", "/resources"], ["What changed in the law", "/regulatory-digest"], ["Help centre", "/resources"], ["System status", "/security"]]],
  ["Company", [["About", "/about"], ["Partners and consultants", "/partners"], ["Security and data", "/security"], ["Accessibility", "/accessibility"], ["Privacy", "/privacy"], ["Terms", "/terms"], ["Contact", "/contact"]]],
];

export function MarketingFooter() {
  return (
    <footer className="bg-surface border-t border-border-subtle" data-testid="marketing-footer">
      <div className="max-w-[1200px] mx-auto px-6 py-14 grid grid-cols-2 md:grid-cols-5 gap-8">
        <div className="col-span-2 md:col-span-1"><Brand /><p className="mt-4 text-[19px] leading-[28px] font-medium text-ink max-w-[18rem]">WHS and compliance software, built in Australia for Australian rules.</p></div>
        {FOOTER.map(([title, links]) => (
          <div key={title}>
            <h3 className="text-[18px] font-bold text-ink">{siteCase(title)}</h3>
            <ul className="mt-3 space-y-2.5">{links.map(([l, to]) => <li key={l}><Link to={to} className="text-[16px] text-ink-secondary hover:text-ink">{siteCase(l)}</Link></li>)}</ul>
          </div>
        ))}
      </div>
      <div className="border-t border-border-subtle">
        <p className="max-w-[1200px] mx-auto px-6 py-5 text-[12px] text-ink-muted">SafeBase is a compliance management system. It is not legal advice, and it does not replace advice from your regulator or your own adviser. Prices in Australian dollars excluding GST.</p>
      </div>
    </footer>
  );
}

export default function MarketingLayout({ children }) {
  useSiteReveal();
  return (
    <>
      <MarketingNav />
      <main id="main" className="site-main">{children}</main>
      <MarketingFooter />
    </>
  );
}
