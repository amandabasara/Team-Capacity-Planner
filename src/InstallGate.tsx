import { lazy, Suspense, useEffect, useState } from "react";
import DataErrorBoundary from "./DataErrorBoundary";

const Dashboard = lazy(() => import("./App"));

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
  const [online, setOnline] = useState(() => navigator.onLine);
  const [standalone, setStandalone] = useState(isStandalone);
  const [installPrompt, setInstallPrompt] = useState<InstallPrompt | null>(null);
  const [installed, setInstalled] = useState(false);
  const [offlineReady, setOfflineReady] = useState(false);
  const [offlineUnavailable, setOfflineUnavailable] = useState(() => !("serviceWorker" in navigator));
  const [selectedProfile, setSelectedProfile] = useState<string | null | undefined>(undefined);
  const macDownloadUrl = desktopDownloadUrl(import.meta.env.VITE_DESKTOP_MAC_URL);
  const windowsDownloadUrl = desktopDownloadUrl(import.meta.env.VITE_DESKTOP_WINDOWS_URL);
  const downloadPageUrl = desktopDownloadUrl(import.meta.env.VITE_DESKTOP_DOWNLOAD_URL);

  useEffect(() => {
    const media = window.matchMedia("(display-mode: standalone)");
    const updateConnection = () => setOnline(navigator.onLine);
    const updateDisplay = () => setStandalone(isStandalone());
    const offerInstall = (event: Event) => {
      event.preventDefault();
      setInstallPrompt(event as InstallPrompt);
    };
    const onInstalled = () => {
      setInstalled(true);
      setInstallPrompt(null);
    };
    let active = true;
    let readinessTimeout: number | undefined;
    if ("serviceWorker" in navigator) {
      readinessTimeout = window.setTimeout(() => setOfflineUnavailable(true), 30000);
      void navigator.serviceWorker.ready.then(() => {
        if (active) {
          window.clearTimeout(readinessTimeout);
          setOfflineReady(true);
          setOfflineUnavailable(false);
        }
      });
    }
    window.addEventListener("online", updateConnection);
    window.addEventListener("offline", updateConnection);
    window.addEventListener("beforeinstallprompt", offerInstall);
    window.addEventListener("appinstalled", onInstalled);
    media.addEventListener("change", updateDisplay);
    return () => {
      active = false;
      window.clearTimeout(readinessTimeout);
      window.removeEventListener("online", updateConnection);
      window.removeEventListener("offline", updateConnection);
      window.removeEventListener("beforeinstallprompt", offerInstall);
      window.removeEventListener("appinstalled", onInstalled);
      media.removeEventListener("change", updateDisplay);
    };
  }, []);

  if (standalone && !online) {
    const owner = localStorage.getItem("capacity-data-owner");
    const accountIds = new Set<string>();
    for (let index = 0; index < localStorage.length; index++) {
      const key = localStorage.key(index);
      const match = key?.match(/^capacity-(?:members|customers|settings):(.+)$/);
      if (match) accountIds.add(match[1]);
    }
    if (owner) accountIds.add(owner);
    const profiles: (string | null)[] = [...accountIds];
    if (localStorage.getItem("capacity-members") !== null || localStorage.getItem("capacity-customers") !== null || localStorage.getItem("capacity-settings") !== null) profiles.unshift(null);
    if (profiles.length > 1 && selectedProfile === undefined) {
      return <main className="install-page"><section className="install-panel"><h1>Choose local data</h1><p>More than one local dataset exists on this device. Choose which data to open; these profiles are not password-protected.</p>{profiles.map((profile) => <p key={profile === null ? "device" : `account:${profile}`}><button type="button" className="install-button" onClick={() => setSelectedProfile(profile)}>{profile ? `Account ${profile}` : "Original device data"}</button></p>)}</section></main>;
    }
    const profile = selectedProfile === undefined ? profiles[0] ?? null : selectedProfile;
    return <DataErrorBoundary><Suspense fallback={<main className="install-page"><p>Loading offline app…</p></main>}><Dashboard storageOwnerId={profile} /></Suspense></DataErrorBoundary>;
  }

  return (
    <main className="install-page">
      <section className="install-panel">
        <img className="install-logo" src="/pwa-icon.svg" alt="" />
        <h1>Alignment Hub</h1>
        {standalone ? (
          <>
            <p>Disconnect from the internet to use your installed app. Your planning data stays on this device.</p>
            <p role="status">{offlineReady ? "Offline files are ready on this device." : offlineUnavailable ? "Offline files are not ready. Check your browser’s offline support and reload." : "Stay online until the offline files are ready."}</p>
          </>
        ) : (
          <>
            <p>Use the desktop app with Wi-Fi on or off. Your planning data stays on this device.</p>
            <p>{macDownloadUrl ? <a href={macDownloadUrl} target="_blank" rel="noopener noreferrer">Download for macOS</a> : macDownloadUrl === false ? "The macOS download link is misconfigured." : "The macOS download has not been published yet."}</p>
            <p>{windowsDownloadUrl ? <a href={windowsDownloadUrl} target="_blank" rel="noopener noreferrer">Download for Windows</a> : windowsDownloadUrl === false ? "The Windows download link is misconfigured." : "The Windows download has not been published yet."}</p>
            {(macDownloadUrl || windowsDownloadUrl) && <p>These desktop downloads are unsigned. Your computer may warn or block them; verify the source before opening.</p>}
            {windowsDownloadUrl && <p>The Windows build has not yet been tested on Windows.</p>}
            {downloadPageUrl ? <p><a href={downloadPageUrl} target="_blank" rel="noopener noreferrer">More desktop downloads</a></p> : downloadPageUrl === false && <p>The desktop download page link is misconfigured.</p>}
            <p>Alternatively, install the legacy browser app and open it while offline. Its data is not protected by the desktop vault.</p>
            {installPrompt && online && (
              <button type="button" className="install-button" disabled={!offlineReady} onClick={async () => {
                await installPrompt.prompt();
                await installPrompt.userChoice;
                setInstallPrompt(null);
              }}>Install app</button>
            )}
            {installed && <p>Installation complete. Open the installed app and disconnect from the internet.</p>}
            <p>On iPhone or iPad, use Safari’s Share menu and choose Add to Home Screen. In other browsers, use the browser’s Install app option.</p>
            <p role="status">{offlineReady ? "Offline files are ready on this device." : offlineUnavailable ? "Offline files are not ready. Check your browser’s offline support and reload." : "Stay online until the offline files are ready."}</p>
          </>
        )}
      </section>
    </main>
  );
}
