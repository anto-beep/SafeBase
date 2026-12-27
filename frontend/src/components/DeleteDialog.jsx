import { useEffect, useRef, useState } from "react";
import { Dialog, DialogContent, DialogHeader, DialogTitle, DialogDescription } from "@/components/ui/dialog";
import { Button } from "@/components/ui/button";
import api from "@/lib/api";
import { notify } from "@/lib/notify";
import { errText, inputCls } from "@/lib/usePolicy";

/** Safe delete: checks retention and dependents on the server, then asks for the record name typed. */
export default function DeleteDialog({ type, id, open, onClose, onDone }) {
  const [check, setCheck] = useState(null);
  const [typed, setTyped] = useState("");
  const [busy, setBusy] = useState(false);
  const cancelRef = useRef(null);
  useEffect(() => {
    if (!open) return;
    setCheck(null); setTyped("");
    api.get(`/records/${type}/${id}/delete-check`).then((r) => setCheck(r.data)).catch((e) => setCheck({ action: "blocked", message: errText(e) }));
  }, [open, type, id]);
  const go = async () => {
    setBusy(true);
    try {
      const r = await api.post(`/records/${type}/${id}/delete`, { confirm_name: typed });
      notify("deleted", `${r.data.name} ${r.data.action === "archive" ? "archived" : "removed"}`, "The change is kept in the audit trail.");
      onDone?.(); onClose();
    } catch (e) { notify("gap", "Not removed", errText(e)); }
    setBusy(false);
  };
  const blocked = check?.action === "blocked";
  const needsTyped = check && !blocked && check.typed !== false;
  return (
    <Dialog open={open} onOpenChange={(v) => !v && onClose()}>
      <DialogContent className="bg-surface max-w-md" onOpenAutoFocus={(e) => { e.preventDefault(); cancelRef.current?.focus(); }} data-testid="delete-dialog">
        <DialogHeader>
          <DialogTitle className="font-display">{blocked ? "This record is protected" : check?.action === "archive" ? `Archive ${check.name}?` : `Remove ${check?.name || "record"}?`}</DialogTitle>
          <DialogDescription className="text-ink-secondary" data-testid="delete-dialog-message">{check ? check.message : "Checking retention rules and linked records."}</DialogDescription>
        </DialogHeader>
        {blocked && check.rule && <p className="text-[13.5px] rounded-md bg-warning-tint text-warning px-3 py-2" data-testid="delete-retention-rule">{check.rule}</p>}
        {check?.dependents && <ul className="text-[13.5px] list-disc pl-5 text-ink-secondary">{check.dependents.map((d) => <li key={d}>{d}</li>)}</ul>}
        {needsTyped && (
          <label className="block text-[13.5px] font-medium">Type <span className="font-mono bg-surface-sunken px-1 rounded">{check.name}</span> to confirm<span className="req-tag">Required</span>
            <input className={`${inputCls} mt-1.5`} value={typed} onChange={(e) => setTyped(e.target.value)} data-testid="delete-confirm-input" />
          </label>
        )}
        <div className="flex justify-end gap-2 mt-2">
          <Button ref={cancelRef} variant="default" onClick={onClose} data-testid="delete-cancel">{blocked ? "Close" : "Cancel"}</Button>
          {!blocked && check && (
            <Button variant="outline" className="border-danger text-danger hover:bg-danger/5" disabled={busy || (needsTyped && typed.trim().toLowerCase() !== String(check.name).trim().toLowerCase())} onClick={go} data-testid="delete-confirm">
              {check.action === "archive" ? "Archive" : "Remove"}
            </Button>
          )}
        </div>
      </DialogContent>
    </Dialog>
  );
}
