import { useState } from "react";
import { Download, Upload } from "lucide-react";
import { decryptSnapshot, encryptSnapshot, maxSnapshotBytes, prepareSnapshotImport, saveSnapshot } from "./snapshot";
import type { PartialImportMode, Snapshot, SnapshotFile } from "./snapshot";
import { generatePassphrase } from "./passphrase";

export default function SnapshotDialog({ snapshot, ownerId, onClose }: { snapshot: Snapshot; ownerId: string | null; onClose: () => void }) {
  const [mode, setMode] = useState<"export" | "import">("export");
  const [scope, setScope] = useState<"full" | "customers" | "members">("full");
  const [importMode, setImportMode] = useState<PartialImportMode>("replace");
  const [password, setPassword] = useState("");
  const [confirmation, setConfirmation] = useState("");
  const [file, setFile] = useState<File | null>(null);
  const [pending, setPending] = useState<SnapshotFile | null>(null);
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState("");
  const [error, setError] = useState("");
  const [showPassword, setShowPassword] = useState(false);

  async function submit() {
    setError("");
    setMessage("");
    setBusy(true);
    try {
      if (mode === "export") {
        if (password.length < 12) throw new Error("Use a passphrase of at least 12 characters.");
        if (password !== confirmation) throw new Error("The passphrases do not match.");
        const selected: SnapshotFile = scope === "full" ? snapshot
          : scope === "customers" ? { version: 2, kind: "customers", customers: snapshot.customers }
          : { version: 2, kind: "members", members: snapshot.members };
        const contents = await encryptSnapshot(selected, password);
        const url = URL.createObjectURL(new Blob([contents], { type: "application/json" }));
        const link = document.createElement("a");
        link.href = url;
        link.download = scope === "full" ? "alignment-hub-snapshot.ahsnapshot" : `alignment-hub-${scope}.ahsnapshot`;
        link.click();
        window.setTimeout(() => URL.revokeObjectURL(url), 60000);
        setMessage("Encrypted snapshot download started. Share the passphrase separately.");
      } else {
        if (!file) throw new Error("Choose a snapshot file.");
        if (file.size > maxSnapshotBytes) throw new Error("Snapshot file is too large.");
        setPending(await decryptSnapshot(await file.text(), password));
        setImportMode("replace");
      }
    } catch (reason) {
      setError(reason instanceof Error ? reason.message : "The snapshot operation failed.");
    } finally {
      setBusy(false);
    }
  }

  async function importSnapshot() {
    if (!pending) return;
    setBusy(true);
    try {
      await saveSnapshot(pending, ownerId, snapshot, importMode);
      window.location.reload();
    } catch (reason) {
      setError(reason instanceof Error ? reason.message : "The snapshot could not be imported.");
    } finally {
      setBusy(false);
    }
  }

  const plan = pending ? prepareSnapshotImport(pending, snapshot, importMode) : null;

  return (
    <div className="modal-backdrop">
      <form className="action-modal" role="dialog" aria-modal="true" aria-labelledby="snapshot-title" onSubmit={(event) => { event.preventDefault(); void submit(); }}>
        <span className="eyebrow">LOCAL DATA</span>
        <h2 id="snapshot-title">Share a snapshot</h2>
        <p className="modal-description">Create or restore an encrypted snapshot. Verify the sender and share a unique passphrase separately.</p>
        {!pending && <>
          <div className="snapshot-actions" role="group" aria-label="Snapshot action">
            <button type="button" className="snapshot-action snapshot-export" aria-label="Export" aria-pressed={mode === "export"} onClick={() => { setMode("export"); setPassword(""); setConfirmation(""); setShowPassword(false); setError(""); setMessage(""); }}><Download size={20} aria-hidden="true" /><span><b>Export</b><small>Create a backup to download</small></span></button>
            <button type="button" className="snapshot-action snapshot-import" aria-label="Import" aria-pressed={mode === "import"} onClick={() => { setMode("import"); setPassword(""); setConfirmation(""); setShowPassword(false); setError(""); setMessage(""); }}><Upload size={20} aria-hidden="true" /><span><b>Import</b><small>Restore data from a file</small></span></button>
          </div>
          {mode === "export" && <fieldset className="snapshot-options"><legend>What to export</legend>
            <label><input type="radio" name="snapshot-scope" checked={scope === "full"} onChange={() => setScope("full")} /> Full snapshot <small>Members, customers, settings, and view</small></label>
            <label><input type="radio" name="snapshot-scope" checked={scope === "customers"} onChange={() => setScope("customers")} /> Customer data only <small>Includes customer assignments, not member details</small></label>
            <label><input type="radio" name="snapshot-scope" checked={scope === "members"} onChange={() => setScope("members")} /> Team member data only <small>Does not include customers or settings</small></label>
          </fieldset>}
          {mode === "import" && <label className="field-label">Snapshot file<input type="file" accept=".ahsnapshot,application/json" onChange={(event) => setFile(event.currentTarget.files?.[0] ?? null)} /></label>}
          {mode === "export" && <button type="button" className="toolbar-action" onClick={() => { const generated = generatePassphrase(); setPassword(generated); setConfirmation(generated); setShowPassword(true); }}>Generate unique passphrase</button>}
          <label className="field-label">Passphrase<input type={showPassword ? "text" : "password"} autoComplete="new-password" maxLength={1024} value={password} onChange={(event) => setPassword(event.currentTarget.value)} required /></label>
          {mode === "export" && <label className="field-label">Confirm passphrase<input type={showPassword ? "text" : "password"} autoComplete="new-password" maxLength={1024} value={confirmation} onChange={(event) => setConfirmation(event.currentTarget.value)} required /></label>}
          <label className="settings-checkbox"><input type="checkbox" checked={showPassword} onChange={(event) => setShowPassword(event.currentTarget.checked)} /> Show passphrase</label>
        </>}
        {pending && <>
          {pending.version === 1 ? <p className="settings-error" role="alert">Importing will replace this profile’s current members, customers, settings, and view. Export a backup first if you need to keep them.</p> : <>
            <p className="modal-description">This snapshot contains {pending.kind === "members" ? "team member" : "customer"} data only. Settings and the dashboard view will not be replaced.</p>
            <fieldset className="snapshot-options"><legend>How to import</legend>
              <label><input type="radio" name="snapshot-import-mode" checked={importMode === "replace"} onChange={() => setImportMode("replace")} /> Replace <small>Replace current {pending.kind === "members" ? "team members" : "customers"}</small></label>
              <label><input type="radio" name="snapshot-import-mode" checked={importMode === "merge"} onChange={() => setImportMode("merge")} /> Merge <small>Update matching IDs, add new records, and keep other records</small></label>
            </fieldset>
            <p className="settings-error" role="alert">Importing may change existing data. Export a full backup first.{plan && plan.unassigned > 0 ? ` ${plan.unassigned} customer assignment${plan.unassigned === 1 ? "" : "s"} will become unassigned because the team member is missing.` : ""}{plan && plan.clearedCoverage > 0 ? ` ${plan.clearedCoverage} temporary coverage link${plan.clearedCoverage === 1 ? "" : "s"} will be cleared.` : ""}</p>
          </>}
        </>}
        {error && <p className="settings-error" role="alert">{error}</p>}
        {message && <p role="status">{message}</p>}
        <div className="modal-actions">
          <button type="button" className="cancel-button" disabled={busy} onClick={onClose}>Cancel</button>
          {pending ? <button type="button" className="confirm-button" disabled={busy} onClick={() => { void importSnapshot(); }}>{pending.version === 1 || importMode === "replace" ? "Replace current data" : "Merge data"}</button> : <button type="submit" className="confirm-button" disabled={busy}>{busy ? "Working…" : mode === "export" ? "Download encrypted snapshot" : "Unlock snapshot"}</button>}
        </div>
      </form>
    </div>
  );
}
