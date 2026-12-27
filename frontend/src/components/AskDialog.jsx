import { useRef, useState } from "react";
import { Dialog, DialogContent, DialogHeader, DialogTitle } from "@/components/ui/dialog";

// In-app replacement for window.prompt / window.confirm. ask({ title, message, input, confirmLabel }) resolves to text, true, or null.
export function useAskDialog() {
  const [st, setSt] = useState(null);
  const [text, setText] = useState("");
  const res = useRef(null);
  const ask = (o) => new Promise((resolve) => { res.current = resolve; setText(""); setSt(o); });
  const close = (v) => { res.current?.(v); setSt(null); };
  const el = st && (
    <Dialog open onOpenChange={(o) => !o && close(null)}>
      <DialogContent className="max-w-md" data-testid="ask-dialog" data-no-draft="1">
        <DialogHeader><DialogTitle className="font-display text-[20px]">{st.title}</DialogTitle></DialogHeader>
        <p className="text-[15px] text-ink-secondary">{st.message}</p>
        {st.input && <textarea autoFocus className="w-full h-24 p-2 rounded-md border border-border-strong" value={text} onChange={(e) => setText(e.target.value)} placeholder={st.placeholder || ""} data-testid="ask-dialog-input" />}
        <div className="flex justify-end gap-2 pt-2">
          <button type="button" onClick={() => close(null)} className="h-10 px-4 rounded-md border border-border-strong font-semibold" data-testid="ask-dialog-cancel">Cancel</button>
          <button type="button" disabled={st.input && !text.trim()} onClick={() => close(st.input ? text.trim() : true)} className="h-10 px-5 rounded-md bg-brand text-white font-semibold disabled:opacity-50" data-testid="ask-dialog-ok">{st.confirmLabel || "Continue"}</button>
        </div>
      </DialogContent>
    </Dialog>
  );
  return [el, ask];
}
