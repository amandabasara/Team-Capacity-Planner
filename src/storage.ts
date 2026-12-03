import type { BrowserVault } from "./browserVault";

type DesktopVault = {
  status: () => Promise<boolean>;
  initialize: (password: string, data: Record<string, string>) => Promise<void>;
  unlock: (password: string) => Promise<void>;
  getItem: (key: string) => string | null;
  setItems: (values: Record<string, string>) => void;
};

declare global {
  interface Window { desktopVault?: DesktopVault }
}

let browserVault: BrowserVault | null = null;

export const storage = {
  useBrowserVault(vault: BrowserVault | null) {
    browserVault = vault;
  },
  getItem(key: string) {
    return window.desktopVault ? window.desktopVault.getItem(key) : browserVault ? browserVault.getItem(key) : localStorage.getItem(key);
  },
  setItem(key: string, value: string) {
    if (window.desktopVault) window.desktopVault.setItems({ [key]: value });
    else if (browserVault) return browserVault.setItems({ [key]: value });
    else localStorage.setItem(key, value);
  },
  setMany(values: Record<string, string>) {
    if (window.desktopVault) {
      window.desktopVault.setItems(values);
      return;
    }
    if (browserVault) return browserVault.setItems(values);
    const backups = Object.fromEntries(Object.keys(values).map((key) => [key, localStorage.getItem(key)]));
    try {
      for (const [key, value] of Object.entries(values)) localStorage.setItem(key, value);
    } catch {
      try {
        for (const key of Object.keys(values)) localStorage.removeItem(key);
        for (const [key, value] of Object.entries(backups)) if (value !== null) localStorage.setItem(key, value);
      } catch {
        throw new Error("Import failed and the previous data could not be fully restored. Restore a backup before continuing.");
      }
      throw new Error("Import failed; your previous data was restored. Check available storage and try again.");
    }
  },
};
