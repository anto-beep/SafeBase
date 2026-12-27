import { useEffect, useRef, useState } from "react";
import { Paperclip, Trash, FileText, Image as ImageIcon, DownloadSimple } from "@phosphor-icons/react";
import { toast } from "sonner";
import api from "@/lib/api";

async function openFile(f, download) {
  const r = await api.get(`/files/${f.file_id}`, { params: { download: download ? 1 : 0 }, responseType: "blob" });
  const url = URL.createObjectURL(r.data);
  if (download) Object.assign(document.createElement("a"), { href: url, download: f.filename }).click();
  else window.open(url, "_blank", "noopener");
  setTimeout(() => URL.revokeObjectURL(url), 60000);
}

// Attach images and files to a record. Without a recordId it collects uploads and reports their ids.
export default function Attachments({ recordType, recordId, onChange, label = "Photos and files", accept = "image/*,.pdf,.doc,.docx,.xls,.xlsx,.csv,.txt,.mp4,.mov", testid = "attachments" }) {
  const [files, setFiles] = useState([]);
  const [busy, setBusy] = useState(false);
  const [lib, setLib] = useState(null);
  const attachExisting = async (f) => {
    await api.post("/files/attach", { file_ids: [f.file_id], record_type: recordType, record_id: recordId, copy: true }, { silent: true });
    const r = await api.get("/files", { params: { record_type: recordType, record_id: recordId } });
    setFiles(r.data.files); setLib(null); toast.success(`${f.filename} attached`);
  };
  const input = useRef(null);
  useEffect(() => {
    if (recordId) api.get("/files", { params: { record_type: recordType, record_id: recordId } }).then((r) => setFiles(r.data.files)).catch(() => {});
  }, [recordType, recordId]);
  const upload = async (list) => {
    setBusy(true);
    const added = [];
    for (const file of list) {
      const fd = new FormData();
      fd.append("file", file);
      fd.append("record_type", recordType || "");
      fd.append("record_id", recordId || "");
      try { added.push((await api.post("/files", fd, { silent: true })).data); } catch (e) { toast.error(e.response?.data?.detail || `${file.name} could not be uploaded`); }
    }
    const next = [...added, ...files];
    setFiles(next);
    onChange?.(next.map((f) => f.file_id));
    if (added.length) toast.success(`${added.length} ${added.length === 1 ? "file" : "files"} attached`);
    setBusy(false);
  };
  const remove = async (f) => {
    await api.delete(`/files/${f.file_id}`);
    const next = files.filter((x) => x.file_id !== f.file_id);
    setFiles(next);
    onChange?.(next.map((x) => x.file_id));
  };
  return (
    <div className="space-y-2" data-testid={testid}>
      <p className="label-eyebrow">{label}</p>
      <div onDragOver={(e) => e.preventDefault()} onDrop={(e) => { e.preventDefault(); upload([...e.dataTransfer.files]); }}
        className="rounded-lg border-2 border-dashed border-brand-200 bg-brand-50/50 p-4 flex flex-wrap items-center gap-3">
        <button type="button" onClick={() => input.current?.click()} disabled={busy} className="h-10 px-4 rounded-md bg-brand-800 text-white text-[14px] font-semibold inline-flex items-center gap-2 disabled:opacity-60" data-testid={`${testid}-add`}>
          <Paperclip size={16} aria-hidden="true" />{busy ? "Uploading…" : "Attach photos or files"}
        </button>
        {recordId && <button type="button" onClick={async () => { const r = await api.get("/files-library"); setLib(r.data.files.filter((x) => !files.some((y) => y.file_id === x.file_id))); }} className="h-10 px-4 rounded-md border border-border-strong text-[14px] font-semibold" data-testid={`${testid}-existing`}>Attach existing file</button>}
        <span className="text-[13px] text-ink-secondary">Drag files here. Images, PDF, Word, Excel or video, up to 15 MB each.</span>
        <input ref={input} type="file" multiple accept={accept} className="hidden" onChange={(e) => { upload([...e.target.files]); e.target.value = ""; }} data-testid={`${testid}-input`} />
      </div>
      {lib && (
        <div className="rounded-lg border border-border-strong bg-surface p-3 max-h-56 overflow-y-auto" data-testid={`${testid}-library`}>
          <div className="flex items-center mb-2"><p className="font-semibold text-[14px] flex-1">Choose a file already in SafeBase</p><button type="button" onClick={() => setLib(null)} className="text-[13px] underline">Close</button></div>
          {!lib.length && <p className="text-[13px] text-ink-secondary">No other files yet.</p>}
          <ul className="space-y-1">{lib.map((f) => <li key={f.file_id}><button type="button" onClick={() => attachExisting(f)} className="w-full text-left px-2 py-1.5 rounded hover:bg-brand-50 text-[14px]" data-testid={`${testid}-lib-${f.file_id}`}>{f.filename} <span className="text-ink-secondary text-[12px]">· {f.record_type || "unlinked"}</span></button></li>)}</ul>
        </div>
      )}
      {files.length > 0 && (
        <ul className="grid sm:grid-cols-2 gap-2" data-testid={`${testid}-list`}>
          {files.map((f) => (
            <li key={f.file_id} className="flex items-center gap-2 rounded-md border border-border-subtle bg-surface px-3 py-2 text-[14px]" data-testid={`${testid}-file-${f.file_id}`}>
              {f.content_type?.startsWith("image/") ? <ImageIcon size={18} className="text-brand-700" aria-hidden="true" /> : <FileText size={18} className="text-brand-700" aria-hidden="true" />}
              <button type="button" onClick={() => openFile(f, false)} className="truncate text-left hover:underline flex-1">{f.filename}</button>
              <button type="button" onClick={() => openFile(f, true)} aria-label={`Download ${f.filename}`} className="p-1 hover:text-brand-700"><DownloadSimple size={16} /></button>
              <button type="button" onClick={() => remove(f)} aria-label={`Remove ${f.filename}`} className="p-1 hover:text-danger" data-testid={`${testid}-remove-${f.file_id}`}><Trash size={16} /></button>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}
