let current = Intl.DateTimeFormat().resolvedOptions().timeZone;

const P = Date.prototype;
["toLocaleString", "toLocaleDateString", "toLocaleTimeString"].forEach((m) => {
  const orig = P[m];
  P[m] = function (loc, opts) { return orig.call(this, loc, opts && opts.timeZone ? opts : { ...(opts || {}), timeZone: current }); };
});

export const setUserTz = (tz) => {
  if (!tz) return;
  try { new Intl.DateTimeFormat("en-AU", { timeZone: tz }); current = tz; } catch { /* invalid timezone */ }
};
export const userTz = () => current;

export const tzShort = () => new Intl.DateTimeFormat("en-AU", { timeZone: current, timeZoneName: "short" }).formatToParts(new Date()).find((p) => p.type === "timeZoneName")?.value || current;

export const fmtDateTime = (v) => {
  if (!v) return "";
  const d = new Date(v);
  if (Number.isNaN(d.getTime())) return String(v);
  return `${d.toLocaleString("en-AU", { timeZone: current, day: "2-digit", month: "2-digit", year: "numeric", hour: "2-digit", minute: "2-digit" })} ${tzShort()}`;
};

export const fmtDate = (v) => {
  if (!v) return "";
  const d = new Date(v);
  return Number.isNaN(d.getTime()) ? String(v) : d.toLocaleDateString("en-AU", { timeZone: current, day: "2-digit", month: "short", year: "numeric" });
};

export const nowLocalInput = () => {
  const p = Object.fromEntries(new Intl.DateTimeFormat("en-CA", { timeZone: current, year: "numeric", month: "2-digit", day: "2-digit", hour: "2-digit", minute: "2-digit", hourCycle: "h23" }).formatToParts(new Date()).map((x) => [x.type, x.value]));
  return `${p.year}-${p.month}-${p.day}T${p.hour}:${p.minute}`;
};

export const TIMEZONES = ["Australia/Sydney", "Australia/Melbourne", "Australia/Brisbane", "Australia/Adelaide", "Australia/Darwin", "Australia/Perth", "Australia/Hobart", "Australia/Canberra", "Pacific/Auckland"];
