import { ShieldCheck } from "@phosphor-icons/react";
// Same sign-in motion as the phone app: the shield settles in, safety rings pulse out, the name follows.
export function Shield({ size = 64, check = false }) {
  return (
    <svg width={size} height={size} viewBox="0 0 64 64" aria-hidden="true">
      <path d="M32 4l22 8v16c0 14-9.4 25.6-22 30C19.4 53.6 10 42 10 28V12z" fill="#fff" />
      <path d={check ? "M22 32l7 7 14-15" : "M32 18v16M32 42v2"} stroke="#4338ca" strokeWidth="5" strokeLinecap="round" strokeLinejoin="round" fill="none" className={check ? "sb-tick" : ""} />
    </svg>
  );
}

const Rings = ({ step = 0.8 }) => [0, 1, 2].map((i) => <span key={i} aria-hidden="true" className="sb-ring" style={{ animationDelay: `${i * step}s` }} />);

export function LoginHero({ compact = false }) {
  return (
    <div className={compact ? "" : "mb-2"} data-testid={compact ? "login-hero-compact" : "login-hero-mark"}>
      <div className={`relative ${compact ? "w-24 h-24 -ml-5" : "w-32 h-32 -ml-6"} flex items-center justify-center`}>
        <Rings />
        <span className={`sb-shield-pop relative ${compact ? "w-14 h-14 rounded-xl" : "w-[72px] h-[72px] rounded-2xl"} bg-white text-[#4338ca] inline-flex items-center justify-center shadow-lg`} data-testid="login-brand-mark"><ShieldCheck size={compact ? 32 : 42} weight="fill" aria-hidden="true" /></span>
      </div>
      <p className={`sb-rise font-display font-bold text-white tracking-[-0.02em] ${compact ? "text-[34px] leading-[40px]" : "text-[48px] leading-[54px]"}`} style={{ animationDelay: ".25s" }}>SafeBase</p>
      <p className="sb-rise mt-1.5 flex items-center gap-2 text-[16px] font-semibold text-[#e0e7ff]" style={{ animationDelay: ".42s" }}>
        <span className="w-2 h-2 rounded-full bg-[#fbbf24]" aria-hidden="true" />Safety records your inspector can trust
      </p>
    </div>
  );
}

export function SigningIn({ done }) {
  return (
    <div className="sb-fade fixed inset-0 z-[60] bg-[#4338ca] flex flex-col items-center justify-center gap-3" role="status" aria-live="polite" data-testid="login-signing-in">
      <div className="relative w-32 h-32 flex items-center justify-center">
        <Rings step={0.7} />
        <span className={done ? "relative" : "sb-breathe relative"}><Shield size={84} check={done} /></span>
      </div>
      <p className="font-display font-bold text-[26px] text-white">{done ? "Welcome back" : "Signing you in"}</p>
    </div>
  );
}
