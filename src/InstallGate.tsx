import { lazy, Suspense, useEffect, useState } from "react";

const BrowserApp = lazy(() => import("./BrowserApp"));

type InstallPrompt = Event & {
  prompt: () => Promise<void>;
  userChoice: Promise<{ outcome: "accepted" | "dismissed" }>;
};

function isStandalone() {
  return window.matchMedia("(display-mode: standalone)").matches
    || ("standalone" in navigator && navigator.standalone === true);
}

export default function InstallGate() {
  const [standalone, setStandalone] = useState(isStandalone);
  const [installPrompt, setInstallPrompt] = useState<InstallPrompt | null>(null);
  const [offlineReady, setOfflineReady] = useState(false);
  const [offlineUnavailable, setOfflineUnavailable] = useState(() => !("serviceWorker" in navigator));
  const [installError, setInstallError] = useState("");

  useEffect(() => {
    const media = window.matchMedia("(display-mode: standalone)");
    const updateDisplay = () => setStandalone(isStandalone());
    const offerInstall = (event: Event) => { event.preventDefault(); setInstallPrompt(event as InstallPrompt); };
    const onInstalled = () => setInstallPrompt(null);
    let active = true;
    let timeout: number | undefined;
    if ("serviceWorker" in navigator) {
      timeout = window.setTimeout(() => setOfflineUnavailable(true), 30000);
      void navigator.serviceWorker.ready.then(() => {
        if (active) { window.clearTimeout(timeout); setOfflineReady(true); setOfflineUnavailable(false); }
      });
    }
    window.addEventListener("beforeinstallprompt", offerInstall);
    window.addEventListener("appinstalled", onInstalled);
    media.addEventListener("change", updateDisplay);
    return () => {
      active = false;
      window.clearTimeout(timeout);
      window.removeEventListener("beforeinstallprompt", offerInstall);
      window.removeEventListener("appinstalled", onInstalled);
      media.removeEventListener("change", updateDisplay);
    };
  }, []);

  if (standalone) return <Suspense fallback={<p>Loading app…</p>}><BrowserApp /></Suspense>;

  return (
    <main className="install-page">
      <section className="install-panel">
        <img className="install-logo" src="/website-icon.svg" alt="" />
        <h1>Alignment Hub</h1>
        <p>Plan your team’s capacity in an installed browser app. Your data is encrypted locally, and the app works offline after setup.</p>
        {installPrompt && <button type="button" className="install-button" disabled={!offlineReady} onClick={async () => {
          setInstallError("");
          try {
              await installPrompt.prompt();
              await installPrompt.userChoice;
              setInstallPrompt(null);
          } catch {
            setInstallError("Installation could not be started. Use your browser’s install menu and try again.");
          }
        }}>Install browser app</button>}
        {installError && <p role="alert">{installError}</p>}
        <p role="status">{offlineReady ? "Offline files are ready on this device." : offlineUnavailable ? "Offline files are not ready. Check your browser’s offline support and reload." : "Stay online until the offline files are ready."}</p>
        <p>If the install button isn’t shown, choose <b>Install app</b> in Chrome or Edge, or <b>File → Add to Dock</b> in Safari on Mac.</p>
        <footer className="install-footer"><a href="https://github.com/amandabasara/Team-Capacity-Planner#readme" target="_blank" rel="noopener noreferrer">Read the guide on GitHub</a></footer>
      </section>
    </main>
  );
}
