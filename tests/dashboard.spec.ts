import { _electron as electron, expect, test, type BrowserContext, type Page } from "@playwright/test";
import { chmod, readFile, writeFile } from "node:fs/promises";
import { createServer } from "node:http";
import { defaultSettings } from "../src/settings";
import { encryptSnapshot } from "../src/snapshot";

async function prepareInstalledApp(page: Page, context: BrowserContext) {
  await page.addInitScript(() => {
    const originalMatchMedia = window.matchMedia.bind(window);
    let standalone = true;
    window.addEventListener("test-toggle-standalone", () => { standalone = !standalone; });
    window.matchMedia = (query) => {
      const result = originalMatchMedia(query);
      if (query === "(display-mode: standalone)") {
        Object.defineProperty(result, "matches", { get: () => standalone });
        window.addEventListener("test-toggle-standalone", () => result.dispatchEvent(new Event("change")));
      }
      return result;
    };
  });
  await page.goto("/");
  await expect(page.getByRole("heading", { name: "Protect Alignment Hub" })).toBeVisible();
  await page.evaluate(() => navigator.serviceWorker.ready.then(() => undefined));
  await page.reload();
  await expect.poll(() => page.evaluate(() => Boolean(navigator.serviceWorker.controller))).toBe(true);
  await page.getByLabel("App passphrase", { exact: true }).fill("browser vault passphrase");
  await page.getByLabel("Confirm app passphrase").fill("browser vault passphrase");
  await page.getByRole("button", { name: "Create encrypted vault" }).click();
  await expect(page.getByRole("heading", { name: "Protect Alignment Hub" })).toHaveCount(0);
  await context.setOffline(true);
}

async function unlockBrowserVault(page: Page) {
  await page.getByLabel("App passphrase", { exact: true }).fill("browser vault passphrase");
  await page.getByRole("button", { name: "Unlock", exact: true }).click();
}

test("the public website shows only installation information", async ({ page, context }) => {
  await page.goto("/");
  await expect(page.getByText("Use the desktop app with Wi-Fi on or off.")).toBeVisible();
  await expect(page.locator(".install-logo")).toHaveAttribute("src", "/website-icon.svg");
  await expect(page.locator('link[rel="icon"]')).toHaveAttribute("href", "/website-icon.svg");
  await expect.poll(() => page.locator(".install-logo").evaluate((image: HTMLImageElement) => image.naturalWidth)).toBeGreaterThan(0);
  await expect(page.getByRole("button", { name: "Settings", exact: true })).toHaveCount(0);
  await expect(page.getByText("encrypted local vault")).toBeVisible();
  expect(await page.evaluate(() => {
    const event = new Event("beforeinstallprompt", { cancelable: true });
    window.dispatchEvent(event);
    return event.defaultPrevented;
  })).toBe(true);
  await expect(page.getByRole("status")).toHaveText("Offline files are ready on this device.");
  await page.reload();
  await context.setOffline(true);
  await page.reload();
  await expect(page.getByText("Use the desktop app with Wi-Fi on or off.")).toBeVisible();
  await expect.poll(() => page.locator(".install-logo").evaluate((image: HTMLImageElement) => image.naturalWidth)).toBeGreaterThan(0);
  await expect(page.locator(".member-card")).toHaveCount(0);
});

test("installed app icons match the website logo and are available offline", async ({ page, context }) => {
  const response = await page.request.get("/manifest.webmanifest");
  expect(response.ok()).toBe(true);
  const manifest = await response.json() as { icons: { src: string; sizes: string; type: string }[] };
  expect(manifest.icons).toEqual(expect.arrayContaining([
    expect.objectContaining({ src: "app-icon-192.png", sizes: "192x192", type: "image/png" }),
    expect.objectContaining({ src: "app-icon-512.png", sizes: "512x512", type: "image/png" }),
  ]));
  await page.goto("/");
  await expect(page.locator('link[rel="apple-touch-icon"]')).toHaveAttribute("href", "/app-icon-192.png");
  await expect(page.getByText("Offline files are ready on this device.")).toBeVisible();
  await page.reload();
  await expect.poll(() => page.evaluate(() => Boolean(navigator.serviceWorker.controller))).toBe(true);
  await context.setOffline(true);
  const differences = await page.evaluate(async () => {
    const loadImage = async (src: string) => {
      const image = new Image();
      image.src = src;
      await image.decode();
      return image;
    };
    const logo = await loadImage("/website-icon.svg");
    return Promise.all([192, 512].map(async (size) => {
      const icon = await loadImage(`/app-icon-${size}.png`);
      if (icon.naturalWidth !== size || icon.naturalHeight !== size) return Infinity;
      const canvas = document.createElement("canvas");
      canvas.width = canvas.height = size;
      const drawing = canvas.getContext("2d")!;
      drawing.drawImage(logo, 0, 0, size, size);
      const expected = drawing.getImageData(0, 0, size, size).data;
      drawing.clearRect(0, 0, size, size);
      drawing.drawImage(icon, 0, 0);
      const actual = drawing.getImageData(0, 0, size, size).data;
      return expected.reduce((sum, channel, index) => sum + Math.abs(channel - actual[index]), 0) / expected.length;
    }));
  });
  for (const difference of differences) expect(difference).toBeLessThan(2);
});

test("desktop downloads only expose configured HTTPS links", async ({ page }) => {
  await page.goto("/");
  for (const [platform, configured] of [
    ["macOS", process.env.VITE_DESKTOP_MAC_URL],
    ["Windows", process.env.VITE_DESKTOP_WINDOWS_URL],
  ] as const) {
    let url: URL | undefined;
    try { if (configured) url = new URL(configured); } catch { /* Invalid configuration is reported in the UI. */ }
    if (url?.protocol === "https:") {
      await expect(page.getByRole("link", { name: `Download for ${platform}` })).toHaveAttribute("href", url.href);
    } else {
      await expect(page.getByRole("link", { name: `Download for ${platform}` })).toHaveCount(0);
      await expect(page.getByText(configured ? `The ${platform} download link is misconfigured.` : `The ${platform} download has not been published yet.`)).toBeVisible();
    }
  }
  const hasHttpsDownload = [process.env.VITE_DESKTOP_MAC_URL, process.env.VITE_DESKTOP_WINDOWS_URL].some((configured) => {
    try { return configured ? new URL(configured).protocol === "https:" : false; } catch { return false; }
  });
  await expect(page.getByText("These desktop downloads are unsigned.", { exact: false })).toHaveCount(hasHttpsDownload ? 1 : 0);
});

test("the installed app keeps local planning and reports offline", async ({ page, context }) => {
  await prepareInstalledApp(page, context);
  await expect(page.getByRole("button", { name: "Settings", exact: true })).toBeVisible();
  await page.getByRole("button", { name: "Add team member" }).click();
  await page.locator("#new-member-name").fill("Test Member");
  await page.locator("#new-member-state").selectOption({ label: "Florida" });
  await page.locator("#new-member-timezone").selectOption("America/New_York");
  await page.getByRole("button", { name: "Add member", exact: true }).click();
  await expect(page.getByText("Test Member", { exact: true }).first()).toBeVisible();
  await page.getByRole("button", { name: "Settings", exact: true }).click();
  await page.locator("#settings-capacity").fill("20");
  await page.getByRole("button", { name: "Save settings" }).click();
  await expect(page.getByText("Saving encrypted data…")).toHaveCount(0);
  await page.reload();
  await unlockBrowserVault(page);
  await expect(page.getByText("Test Member", { exact: true }).first()).toBeVisible();
  await expect(page.locator(".capacity-track").first()).toHaveAttribute("aria-valuemax", "20");
  await page.getByRole("button", { name: "Generate email report" }).click();
  await page.getByRole("button", { name: "Generate report", exact: true }).click();
  await expect(page.getByRole("button", { name: "Download report" })).toBeVisible({ timeout: 45000 });
  await expect(page.frameLocator(".email-rich-preview").locator("body")).toContainText("Test Member");
  await expect(page.getByRole("button", { name: /Save to.*Drive/ })).toHaveCount(0);
  await page.getByRole("button", { name: "Close", exact: true }).click();
  await page.getByRole("button", { name: "Open team and customer map" }).click();
  await expect(page.locator(".team-map-canvas svg path").first()).toBeVisible();
  await expect(page.locator(".team-map-leaflet-icon")).toHaveCount(1);
  await expect(page.getByRole("link", { name: "Leaflet" })).toHaveAttribute("target", "_blank");
  await page.getByRole("button", { name: "Close map" }).click();
  await expect(page.getByRole("link", { name: /Report a Problem/ })).toHaveAttribute("target", "_blank");
  await context.setOffline(false);
  await expect(page.getByText("Test Member", { exact: true }).first()).toBeVisible();
  await context.setOffline(true);
  await expect(page.getByText("Test Member", { exact: true }).first()).toBeVisible();
});

test("responsibilities reserve capacity and projects are tracked per quarter", async ({ page, context }) => {
  await prepareInstalledApp(page, context);
  const quarter = await page.locator("#planning-quarter").inputValue();
  const otherQuarter = await page.locator("#planning-quarter option").evaluateAll((options, current) =>
    (options as HTMLOptionElement[]).find((option) => option.value !== current)!.value, quarter);
  await page.getByRole("button", { name: "Add team member" }).click();
  await page.locator("#new-member-name").fill("Responsibility Member");
  await page.locator("#new-member-state").selectOption({ label: "Florida" });
  await page.locator("#new-member-timezone").selectOption("America/New_York");
  for (const name of ["Backline", "Peer backup", "Team lead", "Special project or working group"]) {
    await page.getByRole("checkbox", { name: new RegExp(name) }).check();
  }
  await page.getByRole("button", { name: "Add member", exact: true }).click();
  const member = page.locator(".member-card").filter({ hasText: "Responsibility Member" });
  await expect(member.getByRole("status").first()).toHaveText("0.4 / 10 pts");
  await expect(member).toContainText("96% available");
  await expect(page.getByRole("meter", { name: "Available team capacity" })).toHaveAttribute("aria-valuenow", "9.6");

  const editMember = async () => {
    await page.getByRole("button", { name: /TEAM MEMBERS/ }).click();
    await page.getByRole("button", { name: "Edit Responsibility Member" }).click();
  };
  await page.locator("#planning-quarter").selectOption(otherQuarter);
  await expect(member.getByRole("status").first()).toHaveText("0.3 / 10 pts");
  await editMember();
  await expect(page.getByRole("checkbox", { name: /Backline/ })).toBeChecked();
  await expect(page.getByRole("checkbox", { name: /Special project or working group/ })).not.toBeChecked();
  await page.getByRole("checkbox", { name: /Team lead/ }).uncheck();
  await page.getByRole("button", { name: "Save changes" }).click();
  await page.getByRole("button", { name: "Close", exact: true }).click();
  await expect(member.getByRole("status").first()).toHaveText("0.2 / 10 pts");
  await page.locator("#planning-quarter").selectOption(quarter);
  await expect(member.getByRole("status").first()).toHaveText("0.3 / 10 pts");
  await editMember();
  await expect(page.getByRole("checkbox", { name: /Special project or working group/ })).toBeChecked();
  await page.getByRole("checkbox", { name: /Special project or working group/ }).uncheck();
  await page.getByRole("button", { name: "Save changes" }).click();
  await page.getByRole("button", { name: "Close", exact: true }).click();
  await page.locator("#planning-quarter").selectOption(otherQuarter);
  await editMember();
  await page.getByRole("checkbox", { name: /Special project or working group/ }).check();
  await page.getByRole("button", { name: "Save changes" }).click();
  await page.getByRole("button", { name: "Close", exact: true }).click();

  await page.getByRole("button", { name: "Settings", exact: true }).click();
  await page.locator("#settings-capacity").fill("7");
  await page.getByRole("button", { name: "Save settings" }).click();
  await expect(member.getByRole("status").first()).toHaveText("0.21 / 7 pts");
  await expect(page.getByRole("region", { name: "Team capacity forecast" })).toContainText("6.79 / 7 pts");
  await page.getByRole("button", { name: "Generate email report" }).click();
  await page.getByRole("button", { name: "Generate report", exact: true }).click();
  await expect(page.frameLocator(".email-rich-preview").locator("body")).toContainText("responsibilities: Backline, Peer backup, Special project or working group");
  await expect(page.frameLocator(".email-rich-preview").locator("body")).toContainText("6.79 of 7 team points available");
  await page.getByRole("button", { name: "Close", exact: true }).click();

  await expect(page.getByText("Saving encrypted data…")).toHaveCount(0);
  await page.getByRole("button", { name: "Share snapshot" }).click();
  await page.getByLabel("Passphrase", { exact: true }).fill("snapshot passphrase");
  await page.getByLabel("Confirm passphrase").fill("snapshot passphrase");
  const download = page.waitForEvent("download");
  await page.getByRole("button", { name: "Download encrypted snapshot" }).click();
  const snapshot = await (await download).path();
  await page.getByRole("button", { name: "Import", exact: true }).click();
  await page.getByLabel("Snapshot file").setInputFiles(snapshot);
  await page.getByLabel("Passphrase", { exact: true }).fill("snapshot passphrase");
  await page.getByRole("button", { name: "Unlock snapshot" }).click();
  await page.getByRole("button", { name: "Replace current data" }).click();
  await unlockBrowserVault(page);
  await expect(member.getByRole("status").first()).toHaveText("0.21 / 7 pts");
  await page.locator("#planning-quarter").selectOption(quarter);
  await expect(member.getByRole("status").first()).toHaveText("0.14 / 7 pts");
  await expect(member).toContainText("98% available");
  await expect(page.getByRole("region", { name: "Team capacity forecast" })).toContainText("6.86 / 7 pts");
  await editMember();
  await page.getByRole("checkbox", { name: /Peer backup/ }).uncheck();
  await page.getByRole("button", { name: "Save changes" }).click();
  await page.getByRole("button", { name: "Close", exact: true }).click();
  await expect(member.getByRole("status").first()).toHaveText("0.07 / 7 pts");
  await expect(member).toContainText("99% available");
  await editMember();
  await page.getByRole("checkbox", { name: /Backline/ }).uncheck();
  await page.getByRole("button", { name: "Save changes" }).click();
  await page.getByRole("button", { name: "Close", exact: true }).click();
  await expect(member.getByRole("status").first()).toHaveText("0 / 7 pts");
  await expect(member).toContainText("100% available");
  await page.locator("#planning-quarter").selectOption(otherQuarter);
  await expect(member.getByRole("status").first()).toHaveText("0.07 / 7 pts");
});

test("browser vault encrypts local data, locks on reload, and blocks outgoing requests", async ({ page, context }) => {
  await prepareInstalledApp(page, context);
  await context.setOffline(false);
  await page.getByRole("button", { name: "Add team member" }).click();
  await page.locator("#new-member-name").fill("Private Browser Member");
  await page.locator("#new-member-state").selectOption({ label: "Florida" });
  await page.locator("#new-member-timezone").selectOption("America/New_York");
  await page.getByRole("button", { name: "Add member", exact: true }).click();
  await expect(page.getByText("Private Browser Member", { exact: true }).first()).toBeVisible();
  await expect(page.getByText("Saving encrypted data…")).toHaveCount(0);

  const contents = await page.evaluate(async () => {
    const request = indexedDB.open("alignment-hub-vault");
    const db = await new Promise<IDBDatabase>((resolve, reject) => {
      request.onsuccess = () => resolve(request.result);
      request.onerror = () => reject(request.error);
    });
    const get = db.transaction("data").objectStore("data").get("vault");
    const result = await new Promise<string>((resolve, reject) => {
      get.onsuccess = () => resolve(get.result);
      get.onerror = () => reject(get.error);
    });
    db.close();
    return { envelope: result, legacy: localStorage.getItem("capacity-members") };
  });
  expect(contents.envelope).not.toContain("Private Browser Member");
  expect(contents.legacy).toBeNull();
  let requests = 0;
  await page.route("https://example.com/**", async (route) => { requests++; await route.abort(); });
  expect(await page.evaluate(() => fetch("https://example.com/private").then(() => true, () => false))).toBe(false);
  expect(requests).toBe(0);

  await page.reload();
  await page.getByLabel("App passphrase", { exact: true }).fill("incorrect passphrase");
  await page.getByRole("button", { name: "Unlock", exact: true }).click();
  await expect(page.getByRole("alert")).toContainText("incorrect");
  await page.evaluate(async (original) => {
    const request = indexedDB.open("alignment-hub-vault");
    const db = await new Promise<IDBDatabase>((resolve, reject) => {
      request.onsuccess = () => resolve(request.result);
      request.onerror = () => reject(request.error);
    });
    const envelope = JSON.parse(original);
    envelope.ciphertext = `${envelope.ciphertext[0] === "A" ? "B" : "A"}${envelope.ciphertext.slice(1)}`;
    await new Promise<void>((resolve, reject) => {
      const transaction = db.transaction("data", "readwrite");
      transaction.objectStore("data").put(JSON.stringify(envelope), "vault");
      transaction.oncomplete = () => resolve();
      transaction.onabort = () => reject(transaction.error);
    });
    db.close();
  }, contents.envelope);
  await unlockBrowserVault(page);
  await expect(page.getByRole("alert")).toContainText("damaged");
  await page.evaluate(async (original) => {
    const request = indexedDB.open("alignment-hub-vault");
    const db = await new Promise<IDBDatabase>((resolve, reject) => {
      request.onsuccess = () => resolve(request.result);
      request.onerror = () => reject(request.error);
    });
    await new Promise<void>((resolve, reject) => {
      const transaction = db.transaction("data", "readwrite");
      transaction.objectStore("data").put(original, "vault");
      transaction.oncomplete = () => resolve();
      transaction.onabort = () => reject(transaction.error);
    });
    db.close();
  }, contents.envelope);
  await unlockBrowserVault(page);
  await expect(page.getByText("Private Browser Member", { exact: true }).first()).toBeVisible();
});

test("browser vault prevents concurrent writers and reports failed saves", async ({ page, context }) => {
  await prepareInstalledApp(page, context);
  await context.setOffline(false);
  await expect(page.getByText("Saving encrypted data…")).toHaveCount(0);
  const second = await context.newPage();
  await second.addInitScript(() => {
    const original = window.matchMedia.bind(window);
    window.matchMedia = (query) => {
      const result = original(query);
      if (query === "(display-mode: standalone)") Object.defineProperty(result, "matches", { value: true });
      return result;
    };
  });
  await second.goto("/");
  await unlockBrowserVault(second);
  await expect(second.getByRole("alert")).toContainText("already open");
  await second.close();

  await page.evaluate(() => {
    IDBObjectStore.prototype.put = () => { throw new DOMException("Storage full", "QuotaExceededError"); };
  });
  await page.getByRole("button", { name: "Add team member" }).click();
  await page.locator("#new-member-name").fill("Unsaved Browser Member");
  await page.locator("#new-member-state").selectOption({ label: "Florida" });
  await page.locator("#new-member-timezone").selectOption("America/New_York");
  await page.getByRole("button", { name: "Add member", exact: true }).click();
  await expect(page.getByRole("alert")).toContainText("Could not save your changes");
  await expect(page.getByText("Unsaved Browser Member", { exact: true }).first()).toBeVisible();
  await page.getByRole("button", { name: "Share snapshot" }).click();
  await page.getByLabel("Passphrase", { exact: true }).fill("snapshot backup passphrase");
  await page.getByLabel("Confirm passphrase").fill("snapshot backup passphrase");
  const download = page.waitForEvent("download");
  await page.getByRole("button", { name: "Download encrypted snapshot" }).click();
  expect((await download).suggestedFilename()).toBe("alignment-hub-snapshot.ahsnapshot");
});

test("importing a snapshot replaces encrypted browser data only after it is saved", async ({ page, context }) => {
  await prepareInstalledApp(page, context);
  const addMember = async (name: string) => {
    await page.getByRole("button", { name: "Add team member" }).click();
    await page.locator("#new-member-name").fill(name);
    await page.locator("#new-member-state").selectOption({ label: "Florida" });
    await page.locator("#new-member-timezone").selectOption("America/New_York");
    await page.getByRole("button", { name: "Add member", exact: true }).click();
    await expect(page.getByText(name, { exact: true }).first()).toBeVisible();
    await expect(page.getByText("Saving encrypted data…")).toHaveCount(0);
  };
  await addMember("Browser Backup Member");
  await page.getByRole("button", { name: "Share snapshot" }).click();
  await page.getByLabel("Passphrase", { exact: true }).fill("snapshot backup passphrase");
  await page.getByLabel("Confirm passphrase").fill("snapshot backup passphrase");
  const downloadPromise = page.waitForEvent("download");
  await page.getByRole("button", { name: "Download encrypted snapshot" }).click();
  const snapshot = await (await downloadPromise).path();
  await page.getByRole("button", { name: "Cancel", exact: true }).click();
  await addMember("Browser Later Member");
  await page.getByRole("button", { name: "Share snapshot" }).click();
  await page.getByRole("button", { name: "Import", exact: true }).click();
  await page.getByLabel("Snapshot file").setInputFiles(snapshot);
  await page.getByLabel("Passphrase", { exact: true }).fill("snapshot backup passphrase");
  await page.getByRole("button", { name: "Unlock snapshot" }).click();
  await page.getByRole("button", { name: "Replace current data" }).click();
  await unlockBrowserVault(page);
  await expect(page.getByText("Browser Backup Member", { exact: true }).first()).toBeVisible();
  await expect(page.getByText("Browser Later Member", { exact: true })).toHaveCount(0);
});

test("pending encrypted writes finish before the vault closes", async ({ page, context }) => {
  await prepareInstalledApp(page, context);
  await expect(page.getByText("Saving encrypted data…")).toHaveCount(0);
  await page.evaluate(() => {
    const encrypt = crypto.subtle.encrypt.bind(crypto.subtle);
    const gate = new Promise<void>((resolve) => window.addEventListener("test-release-save", () => resolve(), { once: true }));
    crypto.subtle.encrypt = async (...args) => { await gate; return encrypt(...args); };
  });
  await page.getByRole("button", { name: "Add team member" }).click();
  await page.locator("#new-member-name").fill("Pending Browser Member");
  await page.locator("#new-member-state").selectOption({ label: "Florida" });
  await page.locator("#new-member-timezone").selectOption("America/New_York");
  await page.getByRole("button", { name: "Add member", exact: true }).click();
  await expect(page.getByText("Saving encrypted data…")).toBeVisible();
  await page.evaluate(() => window.dispatchEvent(new Event("test-toggle-standalone")));
  await expect(page.getByText("Use the desktop app with Wi-Fi on or off.")).toBeVisible();
  await page.evaluate(() => window.dispatchEvent(new Event("test-release-save")));
  await expect.poll(() => page.evaluate(async () => (await navigator.locks.query()).held?.some((lock) => lock.name === "alignment-hub-browser-vault"))).toBe(false);
  await page.evaluate(() => window.dispatchEvent(new Event("test-toggle-standalone")));
  await unlockBrowserVault(page);
  await expect(page.getByText("Pending Browser Member", { exact: true }).first()).toBeVisible();
});

test("previous account data remains available offline", async ({ page, context }) => {
  await page.goto("/");
  await page.evaluate(() => {
    localStorage.setItem("capacity-members:old-account", JSON.stringify([{ id: "m1", name: "Existing Member", role: "Designated Support Engineer", state: "Florida", timezone: "America/New_York", quarterlyHours: {} }]));
    localStorage.setItem("capacity-customers:old-account", "[]");
  });
  await prepareInstalledApp(page, context);
  await expect(page.getByText("Existing Member", { exact: true }).first()).toBeVisible();
});

test("temperature migration is saved once and survives old and new snapshot imports", async ({ page, context }) => {
  const member = { id: "m1", name: "Scale Member", role: "Designated Support Engineer", state: "Florida", timezone: "America/New_York", quarterlyHours: {} };
  const customers = [1, 4, 5, 10].map((temperature) => ({
    id: `c${temperature}`, name: `Scale Customer ${temperature}`, image: "", memberId: "m1", temperature, tickets: {},
  }));
  await page.goto("/");
  await page.evaluate(({ member, customers }) => {
    localStorage.setItem("capacity-members", JSON.stringify([member]));
    localStorage.setItem("capacity-customers", JSON.stringify(customers));
  }, { member, customers });
  await prepareInstalledApp(page, context);
  const assertTemperatures = async () => {
    await expect(page.getByRole("heading", { name: "Scale Member" })).toBeVisible();
    if (await page.getByRole("button", { name: /Show customers for Scale Member/ }).count()) {
      await page.getByRole("button", { name: /Show customers for Scale Member/ }).click();
    }
    for (const [original, converted] of [[1, 1], [4, 2], [5, 3], [10, 5]]) {
      const slider = page.getByRole("slider", { name: `Scale Customer ${original} temperature` });
      await expect(slider).toHaveValue(String(converted));
      await expect(slider).toHaveAttribute("max", "5");
      await expect(slider).toHaveAttribute("aria-valuetext", `${converted} out of 5`);
    }
  };
  await assertTemperatures();
  await expect(page.locator(".member-card").getByRole("status").first()).toHaveText("11 / 10 pts");
  await page.getByRole("button", { name: "Settings", exact: true }).click();
  await expect(page.locator("#settings-estimate-min")).toHaveValue("1");
  await expect(page.locator("#settings-estimate-max")).toHaveValue("4");
  await page.locator("#settings-estimate-min").fill("2");
  await page.locator("#settings-estimate-max").fill("6");
  await page.getByRole("button", { name: "Save settings" }).click();
  await expect(page.getByText("Saving encrypted data…")).toHaveCount(0);
  await page.reload();
  await unlockBrowserVault(page);
  await assertTemperatures();
  await page.getByRole("button", { name: "Settings", exact: true }).click();
  await expect(page.locator("#settings-estimate-min")).toHaveValue("2");
  await expect(page.locator("#settings-estimate-max")).toHaveValue("6");
  await page.getByRole("button", { name: "Cancel", exact: true }).click();

  await page.getByRole("button", { name: "Generate email report" }).click();
  await page.getByRole("button", { name: "Generate report", exact: true }).click();
  await expect(page.frameLocator(".email-rich-preview").locator("body")).toContainText("Scale Customer 10 (0 tickets, temperature 5/5)");
  await page.getByRole("button", { name: "Close", exact: true }).click();

  const quarter = await page.locator("#planning-quarter").inputValue();
  const oldSnapshot = await encryptSnapshot({ version: 1, members: [member], customers, settings: defaultSettings, view: { quarter, portfolioOverrides: {} } }, "snapshot passphrase");
  await page.getByRole("button", { name: "Share snapshot" }).click();
  await page.getByRole("button", { name: "Import", exact: true }).click();
  await page.getByLabel("Snapshot file").setInputFiles({ name: "old.ahsnapshot", mimeType: "application/json", buffer: Buffer.from(oldSnapshot) });
  await page.getByLabel("Passphrase", { exact: true }).fill("snapshot passphrase");
  await page.getByRole("button", { name: "Unlock snapshot" }).click();
  await page.getByRole("button", { name: "Replace current data" }).click();
  await unlockBrowserVault(page);
  await assertTemperatures();
  await expect(page.getByText("Saving encrypted data…")).toHaveCount(0);
  await page.getByRole("button", { name: "Share snapshot" }).click();
  await page.getByLabel("Passphrase", { exact: true }).fill("snapshot passphrase");
  await page.getByLabel("Confirm passphrase").fill("snapshot passphrase");
  const download = page.waitForEvent("download");
  await page.getByRole("button", { name: "Download encrypted snapshot" }).click();
  const snapshot = await (await download).path();
  await page.getByRole("button", { name: "Import", exact: true }).click();
  await page.getByLabel("Snapshot file").setInputFiles(snapshot);
  await page.getByLabel("Passphrase", { exact: true }).fill("snapshot passphrase");
  await page.getByRole("button", { name: "Unlock snapshot" }).click();
  await page.getByRole("button", { name: "Replace current data" }).click();
  await unlockBrowserVault(page);
  await assertTemperatures();
  await page.getByRole("button", { name: "Add customer", exact: true }).click();
  await page.getByLabel("Customer name").fill("New Scale Customer");
  await page.getByRole("button", { name: "Add customer", exact: true }).last().click();
  await page.getByLabel("Align a Customer").selectOption({ label: "New Scale Customer" });
  await page.getByRole("button", { name: "Confirm alignment" }).click();
  await expect(page.getByRole("slider", { name: "New Scale Customer temperature" })).toHaveValue("3");
  await expect(page.getByText("Saving encrypted data…")).toHaveCount(0);
  await page.reload();
  await unlockBrowserVault(page);
  await assertTemperatures();
  await expect(page.getByRole("slider", { name: "New Scale Customer temperature" })).toHaveValue("3");
});

test("malformed legacy data is not replaced with an empty dashboard", async ({ page, context }) => {
  await page.goto("/");
  await page.evaluate(() => localStorage.setItem("capacity-members", "{invalid"));
  await prepareInstalledApp(page, context);
  await expect(page.getByRole("heading", { name: "Dashboard error" })).toBeVisible();
  expect(await page.evaluate(() => localStorage.getItem("capacity-members"))).toBe("{invalid");
});

test("multiple legacy datasets remain separately accessible", async ({ page, context }) => {
  await page.goto("/");
  await page.evaluate(() => {
    const member = (name: string) => JSON.stringify([{ id: name, name, role: "Designated Support Engineer", state: "Florida", timezone: "America/New_York", quarterlyHours: {} }]);
    localStorage.setItem("capacity-data-owner", "old-account");
    localStorage.setItem("capacity-members", member("Original Member"));
    localStorage.setItem("capacity-members:old-account", member("Account Member"));
    localStorage.setItem("capacity-members:other-account", member("Other Member"));
  });
  await page.reload();
  await expect(page.getByText("Original Member")).toHaveCount(0);
  await expect(page.getByText("Account Member")).toHaveCount(0);
  await prepareInstalledApp(page, context);
  await expect(page.getByRole("heading", { name: "Choose local data" })).toBeVisible();
  await page.getByRole("button", { name: "Original device data" }).click();
  await expect(page.getByText("Original Member", { exact: true }).first()).toBeVisible();
  await expect(page.getByText("Account Member")).toHaveCount(0);
  const preserved = await page.evaluate(() => [
    localStorage.getItem("capacity-members:old-account"),
    localStorage.getItem("capacity-members:other-account"),
  ]);
  expect(JSON.parse(preserved[0]!)[0].name).toBe("Account Member");
  expect(JSON.parse(preserved[1]!)[0].name).toBe("Other Member");
  await page.reload();
  await unlockBrowserVault(page);
  await page.getByRole("button", { name: "Account old-account" }).click();
  await expect(page.getByText("Account Member", { exact: true }).first()).toBeVisible();
});

test("encrypted PWA snapshots restore the dashboard in the desktop app", async ({ page, context }, testInfo) => {
  await page.goto("/");
  await page.evaluate(() => {
    localStorage.setItem("capacity-members", JSON.stringify([{ id: "m1", name: "Snapshot Member", role: "Designated Support Engineer", state: "Florida", timezone: "America/New_York", quarterlyHours: {} }]));
    localStorage.setItem("capacity-customers", JSON.stringify([{ id: "c1", name: "Snapshot Customer", image: "", memberId: "m1", temperature: 1, tickets: {} }]));
  });
  await prepareInstalledApp(page, context);
  await page.getByRole("button", { name: "Settings", exact: true }).click();
  await page.locator("#settings-capacity").fill("20");
  await page.getByRole("button", { name: "Save settings" }).click();
  const quarter = await page.locator("#planning-quarter option").first().evaluate((option: HTMLOptionElement) => option.value);
  await page.locator("#planning-quarter").selectOption(quarter);
  await page.getByRole("button", { name: /Show customers for Snapshot Member/ }).click();
  await page.getByRole("button", { name: "Share snapshot" }).click();
  await page.getByRole("button", { name: "Generate unique passphrase" }).click();
  expect((await page.getByLabel("Passphrase", { exact: true }).inputValue()).length).toBe(32);
  await page.getByLabel("Show passphrase").uncheck();
  await page.getByLabel("Passphrase", { exact: true }).fill("a strong shared passphrase");
  await page.getByLabel("Confirm passphrase").fill("a strong shared passphrase");
  const downloadPromise = page.waitForEvent("download");
  await page.getByRole("button", { name: "Download encrypted snapshot" }).click();
  const download = await downloadPromise;
  const snapshot = await readFile(await download.path());
  expect(snapshot.toString()).not.toContain("Snapshot Member");
  expect(snapshot.toString()).not.toContain("Snapshot Customer");

  const profile = testInfo.outputPath("desktop-profile");
  const desktop = await electron.launch({ args: [".", `--user-data-dir=${profile}`] });
  try {
    const app = await desktop.firstWindow();
    await expect(app.locator(".install-logo")).toHaveAttribute("src", "/website-icon.svg");
    await expect.poll(() => app.locator(".install-logo").evaluate((image: HTMLImageElement) => image.naturalWidth)).toBeGreaterThan(0);
    await app.getByLabel("App passphrase", { exact: true }).fill("desktop vault passphrase");
    await app.getByLabel("Confirm app passphrase").fill("desktop vault passphrase");
    await app.getByRole("button", { name: "Create encrypted vault" }).click();
    await expect(app.getByRole("button", { name: "Settings", exact: true })).toBeVisible();
    expect(await app.evaluate(() => navigator.onLine)).toBe(true);
    await app.getByRole("button", { name: "Add team member" }).click();
    await app.locator("#new-member-name").fill("Existing Desktop Member");
    await app.locator("#new-member-state").selectOption({ label: "Florida" });
    await app.locator("#new-member-timezone").selectOption("America/New_York");
    await app.getByRole("button", { name: "Add member", exact: true }).click();
    await app.getByRole("button", { name: "Share snapshot" }).click();
    await app.getByRole("button", { name: "Import", exact: true }).click();
    await app.getByLabel("Snapshot file").setInputFiles({ name: "snapshot.ahsnapshot", mimeType: "application/json", buffer: snapshot });
    await app.getByLabel("Passphrase", { exact: true }).fill("incorrect password");
    await app.getByRole("button", { name: "Unlock snapshot" }).click();
    await expect(app.getByRole("alert")).toContainText("password is incorrect");
    await expect(app.getByText("Existing Desktop Member", { exact: true }).first()).toBeVisible();

    const tampered = JSON.parse(snapshot.toString());
    tampered.ciphertext = `${tampered.ciphertext[0] === "A" ? "B" : "A"}${tampered.ciphertext.slice(1)}`;
    await app.getByLabel("Snapshot file").setInputFiles({ name: "tampered.ahsnapshot", mimeType: "application/json", buffer: Buffer.from(JSON.stringify(tampered)) });
    await app.getByLabel("Passphrase", { exact: true }).fill("a strong shared passphrase");
    await app.getByRole("button", { name: "Unlock snapshot" }).click();
    await expect(app.getByRole("alert")).toContainText("password is incorrect");
    await app.getByLabel("Snapshot file").setInputFiles({ name: "snapshot.ahsnapshot", mimeType: "application/json", buffer: snapshot });
    await app.getByRole("button", { name: "Unlock snapshot" }).click();
    await expect(app.getByRole("alert")).toContainText("replace this profile");
    await expect(app.getByText("Existing Desktop Member", { exact: true }).first()).toBeVisible();
    const vaultPath = `${profile}/alignment-vault.json`;
    const before = await readFile(vaultPath);
    if (process.platform !== "win32") {
      await chmod(profile, 0o500);
      try {
        await app.getByRole("button", { name: "Replace current data" }).click();
        await expect(app.getByText(/EACCES|permission denied/i)).toBeVisible();
        expect(await readFile(vaultPath)).toEqual(before);
      } finally {
        await chmod(profile, 0o700);
      }
    }
    await app.getByRole("button", { name: "Replace current data" }).click();
    await app.getByLabel("App passphrase", { exact: true }).fill("desktop vault passphrase");
    await app.getByRole("button", { name: "Unlock", exact: true }).click();
    await expect(app.getByText("Snapshot Member", { exact: true }).first()).toBeVisible();
    await expect(app.getByText("Existing Desktop Member")).toHaveCount(0);
    await expect(app.getByText("Snapshot Customer", { exact: true }).first()).toBeVisible();
    expect(await app.evaluate(() => localStorage.getItem("capacity-members"))).toBeNull();
    await expect(app.locator("#planning-quarter")).toHaveValue(quarter);
    await expect(app.locator(".capacity-track").first()).toHaveAttribute("aria-valuemax", "20");
    await app.reload();
    await app.getByLabel("App passphrase", { exact: true }).fill("wrong vault password");
    await app.getByRole("button", { name: "Unlock", exact: true }).click();
    await expect(app.getByRole("alert")).toContainText("passphrase is incorrect");
    await app.getByLabel("App passphrase", { exact: true }).fill("desktop vault passphrase");
    await app.getByRole("button", { name: "Unlock", exact: true }).click();
    await expect(app.getByText("Snapshot Customer", { exact: true }).first()).toBeVisible();
    await expect(app.locator("#planning-quarter")).toHaveValue(quarter);
    const vault = (await readFile(vaultPath)).toString();
    expect(vault).not.toContain("Snapshot Member");
    expect(vault).not.toContain("Snapshot Customer");
    await app.getByRole("button", { name: "Open team and customer map" }).click();
    await expect(app.locator(".team-map-canvas svg path").first()).toBeVisible();
    await app.getByRole("button", { name: "Close map" }).click();
    await app.getByRole("button", { name: "Generate email report" }).click();
    await app.getByRole("button", { name: "Generate report", exact: true }).click();
    await expect(app.getByRole("button", { name: "Download report" })).toBeVisible({ timeout: 45000 });
    await expect(app.frameLocator(".email-rich-preview").locator("body")).toContainText("Snapshot Member");
    await app.getByRole("button", { name: "Close", exact: true }).click();
    let requests = 0;
    const server = createServer((_request, response) => { requests++; response.end("unexpected"); });
    await new Promise<void>((resolve) => server.listen(0, "127.0.0.1", resolve));
    try {
      const address = server.address();
      if (!address || typeof address === "string") throw new Error("Could not start test server.");
      const connected = await app.evaluate(async (port) => {
        try { await fetch(`http://127.0.0.1:${port}/`); return true; } catch { return false; }
      }, address.port);
      expect(connected).toBe(false);
      expect(requests).toBe(0);
    } finally {
      await new Promise<void>((resolve, reject) => server.close((error) => error ? reject(error) : resolve()));
    }
    const exportPath = testInfo.outputPath("desktop-snapshot.ahsnapshot");
    await desktop.evaluate(({ session }, filename) => {
      session.defaultSession.on("will-download", (_event, item) => item.setSavePath(filename));
    }, exportPath);
    await app.getByRole("button", { name: "Share snapshot" }).click();
    await app.getByLabel("Passphrase", { exact: true }).fill("another secure passphrase");
    await app.getByLabel("Confirm passphrase").fill("another secure passphrase");
    await app.getByRole("button", { name: "Download encrypted snapshot" }).click();
    await expect.poll(async () => {
      try { return (await readFile(exportPath)).length > 0; } catch { return false; }
    }).toBe(true);
    expect((await readFile(exportPath)).toString()).not.toContain("Snapshot Member");
  } finally {
    await desktop.close();
  }
});

test("legacy desktop data is copied into an encrypted vault without deleting the original", async () => {
  const testInfo = test.info();
  const profile = testInfo.outputPath("legacy-profile");
  const desktop = await electron.launch({ args: [".", `--user-data-dir=${profile}`] });
  let originalVault: Buffer;
  try {
    const app = await desktop.firstWindow();
    await app.getByRole("heading", { name: "Protect Alignment Hub" }).waitFor();
    await app.evaluate(() => localStorage.setItem("capacity-members", JSON.stringify([{ id: "m1", name: "Legacy Desktop Member", role: "Designated Support Engineer", state: "Florida", timezone: "America/New_York", quarterlyHours: {} }])));
    await app.reload();
    await expect(app.getByRole("status")).toContainText("old unencrypted copy will remain");
    await app.getByLabel("App passphrase", { exact: true }).fill("legacy vault passphrase");
    await app.getByLabel("Confirm app passphrase").fill("legacy vault passphrase");
    await app.getByRole("button", { name: "Create encrypted vault" }).click();
    await expect(app.getByText("Legacy Desktop Member", { exact: true }).first()).toBeVisible();
    expect(await app.evaluate(() => localStorage.getItem("capacity-members"))).toContain("Legacy Desktop Member");
    originalVault = await readFile(`${profile}/alignment-vault.json`);
    expect(originalVault.toString()).not.toContain("Legacy Desktop Member");
  } finally {
    await desktop.close();
  }
  const damaged = JSON.parse(originalVault!.toString());
  damaged.ciphertext = `${damaged.ciphertext[0] === "A" ? "B" : "A"}${damaged.ciphertext.slice(1)}`;
  const vaultPath = `${profile}/alignment-vault.json`;
  const damagedBytes = Buffer.from(JSON.stringify(damaged));
  await writeFile(vaultPath, damagedBytes);
  const reopened = await electron.launch({ args: [".", `--user-data-dir=${profile}`] });
  try {
    const app = await reopened.firstWindow();
    await app.getByLabel("App passphrase", { exact: true }).fill("legacy vault passphrase");
    await app.getByRole("button", { name: "Unlock", exact: true }).click();
    await expect(app.getByRole("alert")).toContainText("vault is damaged");
    expect(await readFile(vaultPath)).toEqual(damagedBytes);
  } finally {
    await reopened.close();
  }
});
