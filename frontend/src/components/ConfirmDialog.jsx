import { useEffect, useState } from "react";
import { AlertDialog, AlertDialogAction, AlertDialogCancel, AlertDialogContent, AlertDialogDescription, AlertDialogFooter, AlertDialogHeader, AlertDialogTitle } from "@/components/ui/alert-dialog";

let open = null;

// SafeBase-styled replacement for window.confirm: `if (!(await confirmAction({...}))) return;`
export const confirmAction = (opts) => new Promise((resolve) => (open ? open({ ...opts, resolve }) : resolve(window.confirm(opts.description || opts.title))));

export function ConfirmHost() {
  const [req, setReq] = useState(null);
  useEffect(() => { open = setReq; return () => { open = null; }; }, []);
  const done = (ok) => { req?.resolve(ok); setReq(null); };
  return (
    <AlertDialog open={!!req} onOpenChange={(v) => { if (!v) done(false); }}>
      <AlertDialogContent data-testid="confirm-dialog">
        <AlertDialogHeader>
          <AlertDialogTitle className="font-display text-2xl">{req?.title}</AlertDialogTitle>
          {req?.description && <AlertDialogDescription className="text-[15px] text-ink-secondary">{req.description}</AlertDialogDescription>}
        </AlertDialogHeader>
        <AlertDialogFooter>
          <AlertDialogCancel onClick={() => done(false)} data-testid="confirm-cancel">Cancel</AlertDialogCancel>
          <AlertDialogAction onClick={() => done(true)} className={req?.danger ? "bg-danger text-white hover:bg-danger/90" : ""} data-testid="confirm-ok">{req?.confirmLabel || "Confirm"}</AlertDialogAction>
        </AlertDialogFooter>
      </AlertDialogContent>
    </AlertDialog>
  );
}
