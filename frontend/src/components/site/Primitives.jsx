import { Link } from "react-router-dom";
import { siteCase, titleCase } from "@/lib/titleCase";

export function Container({ children, className = "" }) {
  return <div className={`max-w-[1240px] mx-auto px-5 sm:px-8 lg:px-10 ${className}`}>{children}</div>;
}

export function Band({ children, wash = false, className = "", testid }) {
  return (
    <section className={`relative py-12 md:py-16 overflow-hidden ${wash ? "bg-[image:var(--gradient-wash)] border-y border-brand-100" : "bg-surface"} ${className}`} data-testid={testid}>
      {wash && <div className="absolute inset-0 opacity-[0.5] [background-image:radial-gradient(rgba(67,56,202,0.10)_1px,transparent_1px)] [background-size:22px_22px] pointer-events-none" aria-hidden="true" />}
      <div className="absolute left-1/2 -translate-x-1/2 top-0 h-px w-[min(1100px,90%)] bg-gradient-to-r from-transparent via-brand-300 to-transparent" aria-hidden="true" />
      <Container className="relative">{children}</Container>
    </section>
  );
}

export function Eyebrow({ children }) {
  return <p className="text-[13.5px] font-medium text-brand">{children}</p>;
}

export function H2({ children, className = "" }) {
  return (
    <h2 className={`font-display font-extrabold text-[42px] md:text-[64px] leading-[1.02] tracking-[-0.035em] text-ink ${className}`}>
      <span className="bg-gradient-to-r from-brand-800 via-brand to-[#0284c7] bg-clip-text text-transparent drop-shadow-sm">{titleCase(children)}</span>
      <span aria-hidden="true" className="block mt-3 h-1.5 w-16 rounded-full bg-gradient-to-r from-brand to-[#0284c7]" />
    </h2>
  );
}

export function PrimaryCta({ to, children, testid }) {
  return (
    <Link to={to} className="inline-flex items-center justify-center h-11 px-5 rounded-md bg-brand text-ink-inverse text-[15px] font-semibold hover:bg-brand-hover transition-colors duration-[80ms]" data-testid={testid}>
      {children}
    </Link>
  );
}

export function SecondaryCta({ to, children, testid }) {
  return (
    <Link to={to} className="inline-flex items-center justify-center h-11 px-5 rounded-md border border-border-strong text-ink text-[15px] font-semibold hover:bg-surface-hover transition-colors duration-[80ms]" data-testid={testid}>
      {children}
    </Link>
  );
}
