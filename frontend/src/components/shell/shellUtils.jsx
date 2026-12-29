import * as P from "@phosphor-icons/react";

export function NavIcon({ name, size = 18, ...rest }) {
  const Cmp = P[name] || P.Circle;
  return <Cmp size={size} aria-hidden="true" {...rest} />;
}

export const slug = (s) => String(s || "").toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "");

export const initials = (name) => ((name || "U").replace(/[^\p{L}\s]/gu, " ").trim().split(/\s+/).map((p) => p[0]).slice(0, 2).join("") || "U").toUpperCase();
