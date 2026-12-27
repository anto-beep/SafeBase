import { Check, X } from "@phosphor-icons/react";

export const PASSWORD_RULES = [
  ["At least 10 characters", (p) => p.length >= 10],
  ["One uppercase letter", (p) => /[A-Z]/.test(p)],
  ["One lowercase letter", (p) => /[a-z]/.test(p)],
  ["One number", (p) => /\d/.test(p)],
  ["One symbol, such as ! or #", (p) => /[^A-Za-z0-9]/.test(p)],
];

export const passwordOk = (p = "") => PASSWORD_RULES.every(([, t]) => t(p));

// Live checklist of the strong password rules the server enforces on sign-up, invites and resets.
export function PasswordRules({ value = "", testid = "password-rules" }) {
  return (
    <ul className="mt-2 grid grid-cols-1 sm:grid-cols-2 gap-x-4 gap-y-1" data-testid={testid}>
      {PASSWORD_RULES.map(([label, test]) => {
        const ok = test(value);
        return (
          <li key={label} className={`flex items-center gap-1.5 text-[14px] ${ok ? "text-success font-medium" : "text-ink-secondary"}`}>
            {ok ? <Check size={15} weight="bold" aria-hidden="true" /> : <X size={15} aria-hidden="true" />}{label}
          </li>
        );
      })}
    </ul>
  );
}
