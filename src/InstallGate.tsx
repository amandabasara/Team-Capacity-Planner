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

function desktopDownloadUrl(configured: string | undefined) {
  if (!configured) return null;
  try {
    const url = new URL(configured);
    return url.protocol === "https:" ? url.href : false;
  } catch {
    return false;
  }
}

export default function InstallGate() {
  const [standalone, setStandalone] = useState(isStandalone);
  const [installPrompt, setInstallPrompt] = useState<InstallPrompt | null>(null);
  const [offlineReady, setOfflineReady] = useState(false);
  const [offlineUnavailable, setOfflineUnavailable] = useState(() => !("serviceWorker" in navigator));
  const macDownloadUrl = desktopDownloadUrl(import.meta.env.VITE_DESKTOP_MAC_URL);
  const windowsDownloadUrl = desktopDownloadUrl(import.meta.env.VITE_DESKTOP_WINDOWS_URL);
  const downloadPageUrl = desktopDownloadUrl(import.meta.env.VITE_DESKTOP_DOWNLOAD_URL);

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
            <p>Use the desktop app with Wi-Fi on or off. Your planning data stays on this device.</p>
            <p>{macDownloadUrl ? <a href={macDownloadUrl} target="_blank" rel="noopener noreferrer">Download for macOS</a> : macDownloadUrl === false ? "The macOS download link is misconfigured." : "The macOS download has not been published yet."}</p>
            <p>{windowsDownloadUrl ? <a href={windowsDownloadUrl} target="_blank" rel="noopener noreferrer">Download for Windows</a> : windowsDownloadUrl === false ? "The Windows download link is misconfigured." : "The Windows download has not been published yet."}</p>
            {(macDownloadUrl || windowsDownloadUrl) && <p>These desktop downloads are unsigned. Your computer may warn or block them; verify the source before opening.</p>}
            {windowsDownloadUrl && <p>The Windows build has not yet been tested on Windows.</p>}
            {downloadPageUrl ? <p><a href={downloadPageUrl} target="_blank" rel="noopener noreferrer">More desktop downloads</a></p> : downloadPageUrl === false && <p>The desktop download page link is misconfigured.</p>}
            <p>Install the browser app from your browser’s menu to use an encrypted local vault with Wi-Fi on or off.</p>
            {installPrompt && <button type="button" className="install-button" disabled={!offlineReady} onClick={async () => {
              await installPrompt.prompt();
              await installPrompt.userChoice;
              setInstallPrompt(null);
            }}>Install browser app</button>}
            <p>In Chrome or Edge, choose Install app from the browser menu. On Mac in Safari, choose File → Add to Dock.</p>
            <p role="status">{offlineReady ? "Offline files are ready on this device." : offlineUnavailable ? "Offline files are not ready. Check your browser’s offline support and reload." : "Stay online until the offline files are ready."}</p>
      </section>
    </main>
  );
}
