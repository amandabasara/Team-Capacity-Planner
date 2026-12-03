import { lazy, Suspense, useEffect, useState } from "react";
import { BrowserVault } from "./browserVault";
import DataErrorBoundary from "./DataErrorBoundary";
import { storage } from "./storage";

const Dashboard = lazy(() => import("./App"));

export default function BrowserApp() {
  const [vault] = useState(() => new BrowserVault());
  const [status, setStatus] = useState<{ exists: boolean; hasLegacy: boolean } | null>(null);
  const [password, setPassword] = useState("");
  const [confirm, setConfirm] = useState("");
  const [showPassword, setShowPassword] = useState(false);
  const [unlocked, setUnlocked] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [saving, setSaving] = useState(false);
  const [saveError, setSaveError] = useState<string | null>(null);
  const [selectedProfile, setSelectedProfile] = useState<string | null | undefined>();

  useEffect(() => {
    let active = true;
    void vault.status().then((result) => { if (active) setStatus(result); }).catch((reason: unknown) => {
      if (active) setError(reason instanceof Error ? reason.message : "Could not read browser storage.");
    });
    vault.setStateListener((pending, failure) => {
      if (active) { setSaving(pending); setSaveError(failure); }
    });
    return () => { active = false; vault.setStateListener(null); storage.useBrowserVault(null); vault.close(); };
  }, [vault]);

  useEffect(() => {
    const warn = (event: BeforeUnloadEvent) => {
      if (vault.hasUnsavedChanges()) { event.preventDefault(); event.returnValue = ""; }
    };
    window.addEventListener("beforeunload", warn);
    return () => window.removeEventListener("beforeunload", warn);
  }, [vault]);

  async function submit() {
    setError("");
    setBusy(true);
    try {
      if (!status) throw new Error("Browser storage is unavailable.");
      if (!status.exists && password !== confirm) throw new Error("The passphrases do not match.");
      await vault.open(password, !status.exists);
      storage.useBrowserVault(vault);
      setPassword(""); setConfirm(""); setUnlocked(true);
    } catch (reason) {
      setError(reason instanceof Error ? reason.message : "Could not unlock the browser vault.");
    } finally { setBusy(false); }
  }

  if (unlocked) {
    const owner = vault.getItem("capacity-data-owner");
    const accounts = new Set<string>();
    for (const key of vault.keys()) {
      const match = key.match(/^capacity-(?:members|customers|settings):(.+)$/);
      if (match) accounts.add(match[1]);
    }
    if (owner) accounts.add(owner);
    const profiles: (string | null)[] = [...accounts];
    if (["capacity-members", "capacity-customers", "capacity-settings"].some((key) => vault.getItem(key) !== null)) profiles.unshift(null);
    if (profiles.length > 1 && selectedProfile === undefined) {
      return <main className="install-page"><section className="install-panel"><h1>Choose local data</h1><p>Choose which dataset to open in your encrypted browser vault.</p>{profiles.map((profile) => <p key={profile === null ? "device" : `account:${profile}`}><button type="button" className="install-button" onClick={() => setSelectedProfile(profile)}>{profile ? `Account ${profile}` : "Original device data"}</button></p>)}</section></main>;
    }
    const profile = selectedProfile === undefined ? profiles[0] ?? null : selectedProfile;
    return <>
      {saveError && <p role="alert">Could not save your changes: {saveError} Keep this window open and export an encrypted snapshot before closing it.</p>}
      {saving && <p role="status">Saving encrypted data…</p>}
      <DataErrorBoundary><Suspense fallback={<p>Loading app…</p>}><Dashboard storageOwnerId={profile} saving={saving} saveError={saveError} /></Suspense></DataErrorBoundary>
    </>;
  }
  return <main className="install-page"><section className="install-panel">
    <img className="install-logo" src="/website-icon.svg" alt="" />
    <h1>{status?.exists ? "Unlock Alignment Hub" : "Protect Alignment Hub"}</h1>
    <p>{status?.exists ? "Enter your app passphrase to unlock local browser data." : "Create an app passphrase to encrypt local browser data. If you forget it, the data cannot be recovered without a separate snapshot backup."}</p>
    {status?.hasLegacy && <p role="status">Older unencrypted browser data remains on this device. {status.exists ? "It was not deleted when the vault was created." : "It will be copied into the encrypted vault without deleting the original."} See the security instructions before removing it.</p>}
    {error && <p role="alert">{error}</p>}
    {status && <form className="vault-form" onSubmit={(event) => { event.preventDefault(); void submit(); }}>
      <label>App passphrase<input type={showPassword ? "text" : "password"} autoComplete={status.exists ? "current-password" : "new-password"} maxLength={1024} required value={password} onChange={(event) => setPassword(event.currentTarget.value)} /></label>
      {!status.exists && <label>Confirm app passphrase<input type={showPassword ? "text" : "password"} autoComplete="new-password" maxLength={1024} required value={confirm} onChange={(event) => setConfirm(event.currentTarget.value)} /></label>}
      <label className="vault-show-password"><input type="checkbox" checked={showPassword} onChange={(event) => setShowPassword(event.currentTarget.checked)} /> Show passphrase</label>
      <button className="install-button" type="submit" disabled={busy}>{busy ? "Working…" : status.exists ? "Unlock" : "Create encrypted vault"}</button>
    </form>}
  </section></main>;
}
