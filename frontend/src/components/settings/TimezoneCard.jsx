import { useState } from "react";
import { toast } from "sonner";
import api from "@/lib/api";
import { useAuth } from "@/context/AuthContext";
import { TIMEZONES, setUserTz, userTz } from "@/lib/tz";

export default function TimezoneCard() {
  const { user, setUser } = useAuth();
  const [tz, setTz] = useState(user?.timezone || userTz());
  const save = async (v) => {
    setTz(v);
    await api.patch("/auth/me/timezone", { timezone: v }, { silent: true });
    setUserTz(v); setUser?.({ ...user, timezone: v });
    toast.success("Timezone saved. Times now show in this timezone.");
  };
  const opts = TIMEZONES.includes(tz) ? TIMEZONES : [tz, ...TIMEZONES];
  return (
    <div className="bg-background border border-border p-6" data-testid="settings-timezone-card">
      <div className="label-eyebrow">My profile · Timezone</div>
      <p className="text-sm text-muted-foreground mt-1">Every date and time in SafeBase shows in this timezone.</p>
      <select value={tz} onChange={(e) => save(e.target.value)} className="mt-3 h-11 rounded-md border border-border-strong px-3 text-[15px] w-full max-w-sm" data-testid="settings-timezone-select">
        {opts.map((z) => <option key={z} value={z}>{z.replace("_", " ")}</option>)}
      </select>
    </div>
  );
}
