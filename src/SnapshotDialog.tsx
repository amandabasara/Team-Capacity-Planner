import { useState } from "react";
import { decryptSnapshot, encryptSnapshot, maxSnapshotBytes, saveSnapshot } from "./snapshot";
import type { Snapshot } from "./snapshot";
import { generatePassphrase } from "./passphrase";

export default function SnapshotDialog({ snapshot, ownerId, onClose }: { snapshot: Snapshot; ownerId: string | null; onClose: () => void }) {
  const [mode, setMode] = useState<"export" | "import">("export");
  const [password, setPassword] = useState("");
  const [confirmation, setConfirmation] = useState("");
  const [file, setFile] = useState<File | null>(null);
  const [pending, setPending] = useState<Snapshot | null>(null);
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
        const contents = await encryptSnapshot(snapshot, password);
        const url = URL.createObjectURL(new Blob([contents], { type: "application/json" }));
        const link = document.createElement("a");
        link.href = url;
        link.download = "alignment-hub-snapshot.ahsnapshot";
        link.click();
        window.setTimeout(() => URL.revokeObjectURL(url), 60000);
        setMessage("Encrypted snapshot download started. Share the passphrase separately.");
      } else {
        if (!file) throw new Error("Choose a snapshot file.");
        if (file.size > maxSnapshotBytes) throw new Error("Snapshot file is too large.");
        setPending(await decryptSnapshot(await file.text(), password));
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
      await saveSnapshot(pending, ownerId);
      window.location.reload();
    } catch (reason) {
      setError(reason instanceof Error ? reason.message : "The snapshot could not be imported.");
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="modal-backdrop">
      <form className="action-modal" role="dialog" aria-modal="true" aria-labelledby="snapshot-title" onSubmit={(event) => { event.preventDefault(); void submit(); }}>
        <span className="eyebrow">LOCAL DATA</span>
        <h2 id="snapshot-title">Share a snapshot</h2>
        <p className="modal-description">Snapshots include members, customers, settings, and the current dashboard view. Verify the sender and share a unique passphrase separately.</p>
        {!pending && <>
          <div className="modal-actions">
            <button type="button" className={mode === "export" ? "confirm-button" : "cancel-button"} onClick={() => { setMode("export"); setPassword(""); setConfirmation(""); setShowPassword(false); setError(""); setMessage(""); }}>Export</button>
            <button type="button" className={mode === "import" ? "confirm-button" : "cancel-button"} onClick={() => { setMode("import"); setPassword(""); setConfirmation(""); setShowPassword(false); setError(""); setMessage(""); }}>Import</button>
          </div>
          {mode === "import" && <label className="field-label">Snapshot file<input type="file" accept=".ahsnapshot,application/json" onChange={(event) => setFile(event.currentTarget.files?.[0] ?? null)} /></label>}
          {mode === "export" && <button type="button" className="toolbar-action" onClick={() => { const generated = generatePassphrase(); setPassword(generated); setConfirmation(generated); setShowPassword(true); }}>Generate unique passphrase</button>}
          <label className="field-label">Passphrase<input type={showPassword ? "text" : "password"} autoComplete="new-password" maxLength={1024} value={password} onChange={(event) => setPassword(event.currentTarget.value)} required /></label>
          {mode === "export" && <label className="field-label">Confirm passphrase<input type={showPassword ? "text" : "password"} autoComplete="new-password" maxLength={1024} value={confirmation} onChange={(event) => setConfirmation(event.currentTarget.value)} required /></label>}
          <label className="settings-checkbox"><input type="checkbox" checked={showPassword} onChange={(event) => setShowPassword(event.currentTarget.checked)} /> Show passphrase</label>
        </>}
        {pending && <p className="settings-error" role="alert">Importing will replace this profile’s current members, customers, settings, and view. Export a backup first if you need to keep them.</p>}
        {error && <p className="settings-error" role="alert">{error}</p>}
        {message && <p role="status">{message}</p>}
        <div className="modal-actions">
          <button type="button" className="cancel-button" disabled={busy} onClick={onClose}>Cancel</button>
          {pending ? <button type="button" className="confirm-button" disabled={busy} onClick={() => { void importSnapshot(); }}>Replace current data</button> : <button type="submit" className="confirm-button" disabled={busy}>{busy ? "Working…" : mode === "export" ? "Download encrypted snapshot" : "Unlock snapshot"}</button>}
        </div>
      </form>
    </div>
  );
}
