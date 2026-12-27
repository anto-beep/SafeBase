import { useState } from "react";
import { Eye, EyeSlash } from "@phosphor-icons/react";

// Password box with a show/hide eye. Pass `as` to reuse a styled input component.
export function PasswordInput({ as: Comp = "input", className = "", testId, ...props }) {
  const [show, setShow] = useState(false);
  const id = testId || props["data-testid"] || "password";
  return (
    <span className="relative block">
      <Comp {...props} data-testid={id} type={show ? "text" : "password"} className={`${className} pr-12`} />
      <button type="button" onClick={() => setShow((v) => !v)} aria-label={show ? "Hide password" : "Show password"} aria-pressed={show}
        className="absolute right-1 top-1/2 -translate-y-1/2 mt-[3px] w-10 h-10 inline-flex items-center justify-center rounded-md text-ink-secondary hover:text-ink hover:bg-surface-sunken" data-testid={`${id}-toggle`}>
        {show ? <EyeSlash size={20} aria-hidden="true" /> : <Eye size={20} aria-hidden="true" />}
      </button>
    </span>
  );
}
