import { lazy, Suspense, useEffect, useState } from "react";
import DataErrorBoundary from "./DataErrorBoundary";
import "./storage";

const Dashboard = lazy(() => import("./App"));
const legacyKeys = ["capacity-members", "capacity-customers", "capacity-settings", "capacity-view"];

export default function Desktop() {
  const [exists, setExists] = useState<boolean | null>(null);
  const [legacy, setLegacy] = useState<Record<string, string>>({});
  const [unlocked, setUnlocked] = useState(false);
  const [password, setPassword] = useState("");
  const [confirm, setConfirm] = useState("");
  const [showPassword, setShowPassword] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");

  useEffect(() => {
    let active = true;
    async function check() {
      try {
        if (!window.desktopVault) throw new Error("The secure desktop storage service is unavailable. Reinstall the app.");
        const found = Object.fromEntries(legacyKeys.flatMap((key) => {
          const value = localStorage.getItem(key);
          return value === null ? [] : [[key, value]];
        }));
        const hasVault = await window.desktopVault.status();
        if (active) { setLegacy(found); setExists(hasVault); }
      } catch (reason) {
        if (active) setError(reason instanceof Error ? reason.message : "Could not read the desktop vault.");
      }
    }
    void check();
    return () => { active = false; };
  }, []);

  async function submit() {
    setError("");
    setBusy(true);
    try {
      if (!window.desktopVault || exists === null) throw new Error("The secure desktop storage service is unavailable.");
      if (!exists) {
        if (password.length < 12) throw new Error("Use a passphrase of at least 12 characters.");
        if (password !== confirm) throw new Error("The passphrases do not match.");
        await window.desktopVault.initialize(password, legacy);
      } else {
        await window.desktopVault.unlock(password);
      }
      setPassword("");
      setConfirm("");
      setUnlocked(true);
    } catch (reason) {
      setError(reason instanceof Error ? reason.message : "Could not unlock the desktop vault.");
    } finally {
      setBusy(false);
    }
  }

  if (unlocked) return <DataErrorBoundary><Suspense fallback={<p>Loading app…</p>}><Dashboard storageOwnerId={null} /></Suspense></DataErrorBoundary>;
  return <main className="install-page"><section className="install-panel">
    <img className="install-logo" src="/website-icon.svg" alt="" />
    <h1>{exists ? "Unlock Alignment Hub" : "Protect Alignment Hub"}</h1>
    <p>{exists ? "Enter your app passphrase to unlock local data." : "Create an app passphrase to encrypt local data. If you forget it, the data cannot be recovered without a separate snapshot backup."}</p>
    {Object.keys(legacy).length > 0 && <p role="status">{exists ? "An older unencrypted desktop copy remains on this device." : "Existing desktop data will be copied into the encrypted vault. The old unencrypted copy will remain on this device."} See the security instructions before removing it.</p>}
    {error && <p role="alert">{error}</p>}
    {exists !== null && <form className="vault-form" onSubmit={(event) => { event.preventDefault(); void submit(); }}>
      <label>App passphrase<input type={showPassword ? "text" : "password"} autoComplete={exists ? "current-password" : "new-password"} maxLength={1024} required value={password} onChange={(event) => setPassword(event.currentTarget.value)} /></label>
      {!exists && <label>Confirm app passphrase<input type={showPassword ? "text" : "password"} autoComplete="new-password" maxLength={1024} required value={confirm} onChange={(event) => setConfirm(event.currentTarget.value)} /></label>}
      <label className="vault-show-password"><input type="checkbox" checked={showPassword} onChange={(event) => setShowPassword(event.currentTarget.checked)} /> Show passphrase</label>
      <button className="install-button" type="submit" disabled={busy}>{busy ? "Working…" : exists ? "Unlock" : "Create encrypted vault"}</button>
    </form>}
  </section></main>;
}
