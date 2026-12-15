import { _electron as electron, expect, test, type BrowserContext, type Page } from "@playwright/test";
import { chmod, readFile, writeFile } from "node:fs/promises";
import { createServer } from "node:http";
import { defaultSettings } from "../src/settings";
import { decryptSnapshot, encryptSnapshot } from "../src/snapshot";

async function prepareInstalledApp(page: Page, context: BrowserContext, verifyPassphraseVisibility = false) {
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
  if (verifyPassphraseVisibility) {
    const passphrase = page.getByLabel("App passphrase", { exact: true });
    const confirmation = page.getByLabel("Confirm app passphrase");
    await expect(passphrase).toHaveAttribute("type", "password");
    await expect(confirmation).toHaveAttribute("type", "password");
    await page.getByLabel("Show passphrase").check();
    await expect(passphrase).toHaveAttribute("type", "text");
    await expect(confirmation).toHaveAttribute("type", "text");
    await expect(passphrase).toHaveValue("browser vault passphrase");
    await page.getByLabel("Show passphrase").uncheck();
    await expect(passphrase).toHaveAttribute("type", "password");
    await expect(confirmation).toHaveAttribute("type", "password");
  }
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
  await expect(page.getByText("Plan your team’s capacity", { exact: false })).toBeVisible();
  await expect(page.locator(".install-logo")).toHaveAttribute("src", "/website-icon.svg");
  await expect(page.locator('link[rel="icon"]')).toHaveAttribute("href", "/website-icon.svg");
  await expect.poll(() => page.locator(".install-logo").evaluate((image: HTMLImageElement) => image.naturalWidth)).toBeGreaterThan(0);
  await expect(page.getByRole("button", { name: "Settings", exact: true })).toHaveCount(0);
  await expect(page.getByText("Your data is encrypted locally", { exact: false })).toBeVisible();
  await expect(page.getByText("File → Add to Dock", { exact: false })).toBeVisible();
  await expect(page.getByRole("link", { name: "Read the guide on GitHub" })).toHaveAttribute("href", "https://github.com/amandabasara/Team-Capacity-Planner#readme");
  await expect(page.getByRole("link", { name: /Download for (macOS|Windows)/ })).toHaveCount(0);
  await expect(page.getByRole("button", { name: "Install browser app" })).toHaveCount(0);
  expect(await page.evaluate(() => {
    const event = Object.assign(new Event("beforeinstallprompt", { cancelable: true }), {
      prompt: () => Promise.reject(new Error("Unavailable")),
      userChoice: Promise.resolve({ outcome: "dismissed" }),
    });
    window.dispatchEvent(event);
    return event.defaultPrevented;
  })).toBe(true);
  await expect(page.getByRole("status")).toHaveText("Offline files are ready on this device.");
  await page.getByRole("button", { name: "Install browser app" }).click();
  await expect(page.getByRole("alert")).toContainText("Installation could not be started");
  await page.reload();
  await context.setOffline(true);
  await page.reload();
  await expect(page.getByText("Plan your team’s capacity", { exact: false })).toBeVisible();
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

test("customer notes persist, copy, export, and survive snapshots", async ({ page, context }) => {
  await page.goto("/");
  await page.evaluate(() => {
    localStorage.setItem("capacity-members", JSON.stringify([{ id: "m1", name: "Notes Member", role: "Designated Support Engineer", quarterlyHours: {} }]));
    localStorage.setItem("capacity-customers", JSON.stringify([
      { id: "c1", name: "Assigned Example", image: "", memberId: "m1", temperature: 2, temperatureScale: 5, tickets: {} },
      { id: "c2", name: "Unassigned Example", image: "", memberId: "", temperature: 2, temperatureScale: 5, tickets: {} },
    ]));
  });
  await prepareInstalledApp(page, context);
  await page.evaluate(() => {
    Object.defineProperty(navigator, "clipboard", { configurable: true, value: {
      writeText: (text: string) => { (window as Window & { copiedNote?: string }).copiedNote = text; return Promise.resolve(); },
    } });
  });
  await expect(page.getByRole("button", { name: "Export all customer notes (.txt)" })).toBeDisabled();
  await page.getByRole("button", { name: "Show customers for Notes Member" }).click();
  await expect(page.getByRole("link", { name: /Salesforce/i })).toHaveCount(0);
  await expect(page.getByRole("link", { name: "Report a Problem" })).toBeVisible();
  await page.getByRole("button", { name: "Notes for Assigned Example" }).click();
  let dialog = page.getByRole("dialog", { name: "Assigned Example" });
  await dialog.getByLabel("New note").fill("First note\nSecond line");
  await dialog.getByRole("button", { name: "Add note" }).click();
  await dialog.getByLabel("New note").fill("Another note");
  await dialog.getByRole("button", { name: "Add note" }).click();
  await expect(dialog.locator("time")).toHaveCount(2);
  await dialog.getByRole("button", { name: "Edit note 1" }).click();
  await dialog.getByLabel("Edit note", { exact: true }).fill("Edited note");
  await dialog.getByRole("button", { name: "Edit note 2" }).click();
  await expect(dialog.getByRole("alert")).toContainText("Save or cancel");
  await dialog.getByRole("button", { name: "Close", exact: true }).click();
  await expect(dialog.getByRole("alert").last()).toContainText("Discard the unsaved note?");
  await dialog.getByRole("button", { name: "Save changes" }).click();
  await expect(dialog.getByText("Edited note", { exact: true })).toBeVisible();
  await dialog.getByRole("button", { name: "Copy note 1" }).click();
  expect(await page.evaluate(() => (window as Window & { copiedNote?: string }).copiedNote)).toBe("Edited note");
  await dialog.getByRole("button", { name: "Copy all notes" }).click();
  expect(await page.evaluate(() => (window as Window & { copiedNote?: string }).copiedNote)).toContain("First note\nSecond line");
  await page.evaluate(() => {
    Object.defineProperty(navigator, "clipboard", { configurable: true, value: { writeText: () => Promise.reject(new Error("blocked")) } });
  });
  await dialog.getByRole("button", { name: "Copy note 1" }).click();
  await expect(dialog.getByRole("alert")).toContainText("Could not copy");
  const oneDownload = page.waitForEvent("download");
  await dialog.getByRole("button", { name: "Export customer notes (.txt)" }).click();
  const oneFile = await oneDownload;
  expect(oneFile.suggestedFilename()).toBe("assigned-example-notes.txt");
  expect(await readFile(await oneFile.path(), "utf8")).toContain("Edited note");
  await dialog.getByRole("button", { name: "Close", exact: true }).click();

  await page.getByRole("button", { name: /CUSTOMERS/ }).click();
  const directory = page.getByRole("dialog", { name: /Customers/ });
  await directory.getByRole("button", { name: "Notes for Unassigned Example" }).click();
  dialog = page.getByRole("dialog", { name: "Unassigned Example" });
  await dialog.getByLabel("New note").fill("Unassigned note");
  await dialog.getByRole("button", { name: "Add note" }).click();
  await dialog.getByRole("button", { name: "Close", exact: true }).click();
  await expect(directory).toBeVisible();
  await directory.getByRole("button", { name: "Close", exact: true }).click();
  const allDownload = page.waitForEvent("download");
  await page.getByRole("button", { name: "Export all customer notes (.txt)" }).click();
  const allText = await readFile(await (await allDownload).path(), "utf8");
  expect(allText).toContain("Edited note");
  expect(allText).toContain("Unassigned note");
  await expect(page.getByText("Saving encrypted data…")).toHaveCount(0);
  await page.reload();
  await unlockBrowserVault(page);
  await page.getByRole("button", { name: "Notes for Assigned Example" }).click();
  dialog = page.getByRole("dialog", { name: "Assigned Example" });
  await expect(dialog.getByText("Edited note", { exact: true })).toBeVisible();
  await dialog.getByRole("button", { name: "Delete note 2" }).click();
  await dialog.getByRole("button", { name: "Cancel delete" }).click();
  await expect(dialog.getByText("First note", { exact: false })).toBeVisible();
  await dialog.getByRole("button", { name: "Delete note 2" }).click();
  await dialog.getByRole("button", { name: "Delete permanently" }).click();
  await expect(dialog.getByText("First note", { exact: false })).toHaveCount(0);
  await dialog.getByRole("button", { name: "Close", exact: true }).click();
  await expect(page.getByText("Saving encrypted data…")).toHaveCount(0);

  const snapshots: Record<string, Buffer> = {};
  for (const scope of ["full", "customers", "members"]) {
    await page.getByRole("button", { name: "Share snapshot" }).click();
    if (scope !== "full") await page.getByRole("radio", { name: scope === "customers" ? /Customer data only/ : /Team member data only/ }).check();
    await page.getByLabel("Passphrase", { exact: true }).fill("snapshot passphrase");
    await page.getByLabel("Confirm passphrase").fill("snapshot passphrase");
    const file = page.waitForEvent("download");
    await page.getByRole("button", { name: "Download encrypted snapshot" }).click();
    snapshots[scope] = await readFile(await (await file).path());
    expect(snapshots[scope].toString()).not.toContain("Edited note");
    const decoded = await decryptSnapshot(snapshots[scope].toString(), "snapshot passphrase");
    if (decoded.version === 1 || decoded.kind === "customers") {
      expect(decoded.customers.find((customer) => customer.id === "c1")?.notes?.[0].content).toBe("Edited note");
      expect(decoded.customers.find((customer) => customer.id === "c2")?.notes?.[0].content).toBe("Unassigned note");
    } else {
      expect(JSON.stringify(decoded)).not.toContain("note");
    }
    await page.getByRole("dialog", { name: "Share a snapshot" }).getByRole("button", { name: "Close", exact: true }).click();
  }
  for (const scope of ["customers", "full"]) {
    await page.getByRole("button", { name: "Share snapshot" }).click();
    await page.getByRole("button", { name: "Import", exact: true }).click();
    await page.getByLabel("Snapshot file").setInputFiles({ name: "notes.ahsnapshot", mimeType: "application/json", buffer: snapshots[scope] });
    await page.getByLabel("Passphrase", { exact: true }).fill("snapshot passphrase");
    await page.getByRole("button", { name: "Unlock snapshot" }).click();
    await page.getByRole("button", { name: "Replace current data" }).click();
    await unlockBrowserVault(page);
    await page.getByRole("button", { name: /CUSTOMERS/ }).click();
    await page.getByRole("dialog", { name: /Customers/ }).getByRole("button", { name: "Notes for Unassigned Example" }).click();
    await expect(page.getByRole("dialog", { name: "Unassigned Example" }).getByText("Unassigned note")).toBeVisible();
    await page.getByRole("dialog", { name: "Unassigned Example" }).getByRole("button", { name: "Close", exact: true }).click();
    await page.getByRole("dialog", { name: /Customers/ }).getByRole("button", { name: "Close", exact: true }).click();
  }
  await page.evaluate(() => {
    URL.createObjectURL = () => { throw new Error("Download unavailable"); };
  });
  await page.getByRole("button", { name: "Notes for Assigned Example" }).click();
  dialog = page.getByRole("dialog", { name: "Assigned Example" });
  await dialog.getByRole("button", { name: "Export customer notes (.txt)" }).click();
  await expect(dialog.getByRole("alert")).toContainText("Could not export");
  await dialog.getByRole("button", { name: "Close", exact: true }).click();
  await page.getByRole("button", { name: "Export all customer notes (.txt)" }).click();
  await expect(page.getByRole("alert")).toContainText("Could not export");
  await page.evaluate(() => {
    IDBObjectStore.prototype.put = () => { throw new DOMException("Storage full", "QuotaExceededError"); };
  });
  await page.getByRole("button", { name: "Notes for Assigned Example" }).click();
  dialog = page.getByRole("dialog", { name: "Assigned Example" });
  await dialog.getByLabel("New note").fill("Unsaved note");
  await dialog.getByRole("button", { name: "Add note" }).click();
  await expect(dialog.getByRole("alert")).toContainText("Could not save your changes");
  await expect(dialog.getByRole("alert")).toContainText("export an encrypted snapshot");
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
  await expect(member.getByRole("status").first()).toHaveText("1.25 / 25 pts");
  await expect(member).toContainText("95% available");
  await expect(page.getByRole("meter", { name: "Available team capacity" })).toHaveAttribute("aria-valuenow", "23.75");

  const editMember = async () => {
    await page.getByRole("button", { name: /TEAM MEMBERS/ }).click();
    await page.getByRole("button", { name: "Edit Responsibility Member" }).click();
  };
  await page.locator("#planning-quarter").selectOption(otherQuarter);
  await expect(member.getByRole("status").first()).toHaveText("1 / 25 pts");
  await editMember();
  await expect(page.getByRole("checkbox", { name: /Backline/ })).toBeChecked();
  await expect(page.getByRole("checkbox", { name: /Special project or working group/ })).not.toBeChecked();
  await page.getByRole("checkbox", { name: /Team lead/ }).uncheck();
  await page.getByRole("button", { name: "Save changes" }).click();
  await page.getByRole("button", { name: "Close", exact: true }).click();
  await expect(member.getByRole("status").first()).toHaveText("0.75 / 25 pts");
  await page.locator("#planning-quarter").selectOption(quarter);
  await expect(member.getByRole("status").first()).toHaveText("1 / 25 pts");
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
  await expect(member.getByRole("status").first()).toHaveText("0.28 / 7 pts");
  await expect(page.getByRole("region", { name: "Team capacity forecast" })).toContainText("6.72 / 7 pts");
  await page.getByRole("button", { name: "Generate email report" }).click();
  await page.getByRole("button", { name: "Generate report", exact: true }).click();
  await expect(page.frameLocator(".email-rich-preview").locator("body")).toContainText("responsibilities: On-call (automatic), Backline, Peer backup, Special project or working group");
  await expect(page.frameLocator(".email-rich-preview").locator("body")).toContainText("6.72 of 7 team points available");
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
  await expect(member.getByRole("status").first()).toHaveText("0.28 / 7 pts");
  await page.locator("#planning-quarter").selectOption(quarter);
  await expect(member.getByRole("status").first()).toHaveText("0.21 / 7 pts");
  await expect(member).toContainText("97% available");
  await expect(page.getByRole("region", { name: "Team capacity forecast" })).toContainText("6.79 / 7 pts");
  await editMember();
  await page.getByRole("checkbox", { name: /Peer backup/ }).uncheck();
  await page.getByRole("button", { name: "Save changes" }).click();
  await page.getByRole("button", { name: "Close", exact: true }).click();
  await expect(member.getByRole("status").first()).toHaveText("0.14 / 7 pts");
  await expect(member).toContainText("98% available");
  await editMember();
  await page.getByRole("checkbox", { name: /Backline/ }).uncheck();
  await page.getByRole("button", { name: "Save changes" }).click();
  await page.getByRole("button", { name: "Close", exact: true }).click();
  await expect(member.getByRole("status").first()).toHaveText("0.07 / 7 pts");
  await expect(member).toContainText("99% available");
  await page.locator("#planning-quarter").selectOption(otherQuarter);
  await expect(member.getByRole("status").first()).toHaveText("0.14 / 7 pts");
});

test("session hours reserve an additional point at 80 hours", async ({ page, context }) => {
  await page.goto("/");
  await page.evaluate(() => {
    localStorage.setItem("capacity-members", JSON.stringify([{ id: "m1", name: "Session Member", role: "Designated Support Engineer", quarterlyHours: {} }]));
  });
  await prepareInstalledApp(page, context);
  const member = page.locator(".member-card").filter({ hasText: "Session Member" });
  const setHours = async (hours: string, workload: string) => {
    await member.getByRole("button", { name: "Edit session hours for Session Member" }).click();
    const dialog = page.getByRole("dialog", { name: "Edit session hours" });
    await dialog.getByLabel("Quarterly session hours").fill(hours);
    await dialog.getByRole("button", { name: "Save hours" }).click();
    await expect(member.getByRole("status").first()).toHaveText(`${workload} / 25 pts`);
  };
  await setHours("50", "0.25");
  await setHours("50.01", "1.25");
  await setHours("79.99", "1.25");
  await setHours("80", "2.25");
  await expect(page.getByRole("meter", { name: "Available team capacity" })).toHaveAttribute("aria-valuenow", "22.75");
  await setHours("100", "2.25");

  await page.getByRole("button", { name: "Settings", exact: true }).click();
  await page.locator("#settings-session-point").fill("90");
  await page.locator("#settings-session-goal").fill("95");
  await page.getByRole("button", { name: "Save settings" }).click();
  await setHours("80", "1.25");
  await setHours("90", "1.25");
  await setHours("90.01", "2.25");
  await expect(page.getByText("Saving encrypted data…")).toHaveCount(0);
  await page.reload();
  await unlockBrowserVault(page);
  await expect(member.getByRole("status").first()).toHaveText("2.25 / 25 pts");
  await page.getByRole("button", { name: "Generate email report" }).click();
  await page.getByRole("button", { name: "Generate report", exact: true }).click();
  await expect(page.frameLocator(".email-rich-preview").locator("body")).toContainText("2.25/25 workload points");
  await expect(page.frameLocator(".email-rich-preview").locator("body")).toContainText("22.75 of 25 team points available");
});

test("ticket thresholds use whole-point tiers and on-call applies to existing members", async ({ page, context }) => {
  await page.goto("/");
  await page.evaluate(() => {
    const now = new Date();
    const quarter = `${now.getFullYear()}-Q${Math.floor(now.getMonth() / 3) + 1}`;
    localStorage.setItem("capacity-members", JSON.stringify([{ id: "m1", name: "Ticket Member", role: "Designated Support Engineer", state: "Florida", timezone: "America/New_York", quarterlyHours: {} }]));
    localStorage.setItem("capacity-customers", JSON.stringify([0, 1, 9, 10, 19, 20, 29, 30, 39, 40, 41].map((tickets) => ({
      id: `c${tickets}`, name: `Tickets ${tickets}`, image: "", memberId: "m1", temperature: 1, temperatureScale: 5, tickets: { [quarter]: tickets },
    }))));
  });
  await prepareInstalledApp(page, context);
  const member = page.locator(".member-card").filter({ hasText: "Ticket Member" });
  await expect(member.getByRole("status").first()).toHaveText("41.25 / 25 pts");
  await expect(member).toContainText("Responsibilities (1% reserved): On-call (automatic)");
  await page.getByRole("button", { name: "Show customers for Ticket Member" }).click();
  for (const [tickets, points] of [[0, 0], [1, 1], [9, 1], [10, 2], [19, 2], [20, 3], [29, 3], [30, 4], [39, 4], [40, 5], [41, 5]]) {
    await expect(member.locator(".customer").filter({ has: page.getByText(`Tickets ${tickets}`, { exact: true }) }).locator(".ticket-points")).toHaveText(`${points} workload pts`);
  }
  await page.getByRole("button", { name: "Settings", exact: true }).click();
  await page.getByLabel("2 points starting at tickets", { exact: true }).fill("8");
  await page.getByLabel("3 points starting at tickets", { exact: true }).fill("18");
  await page.getByLabel("4 points starting at tickets", { exact: true }).fill("28");
  await page.getByLabel("5 points starting at tickets", { exact: true }).fill("38");
  await page.getByRole("button", { name: "Save settings" }).click();
  for (const [tickets, points] of [[9, 2], [19, 3], [30, 4], [39, 5]]) {
    await expect(member.locator(".customer").filter({ has: page.getByText(`Tickets ${tickets}`, { exact: true }) }).locator(".ticket-points")).toHaveText(`${points} workload pts`);
  }
  await expect(page.getByText("Saving encrypted data…")).toHaveCount(0);
  await page.reload();
  await unlockBrowserVault(page);
  await expect(member).toContainText("Responsibilities (1% reserved): On-call (automatic)");
  await page.getByRole("button", { name: "Settings", exact: true }).click();
  await expect(page.getByLabel("2 points starting at tickets", { exact: true })).toHaveValue("8");
  await expect(page.getByLabel("5 points starting at tickets", { exact: true })).toHaveValue("38");
});

test("customer Slack and Salesforce links can be added, edited, removed, and restored", async ({ page, context }) => {
  await page.goto("/");
  await page.evaluate(() => {
    localStorage.setItem("capacity-members", JSON.stringify([{ id: "m1", name: "Link Member", role: "Designated Support Engineer", quarterlyHours: {} }]));
  });
  await prepareInstalledApp(page, context);
  await page.getByRole("button", { name: "Add customer", exact: true }).click();
  let dialog = page.getByRole("dialog", { name: "Add customer" });
  await dialog.getByLabel("Customer name").fill("Link Customer");
  await dialog.getByLabel("Slack channel URL (optional)").fill("http://example.slack.com/archives/C123");
  await dialog.getByRole("button", { name: "Add customer", exact: true }).click();
  await expect(dialog.getByRole("alert")).toContainText("valid HTTPS URL");
  await dialog.getByLabel("Slack channel URL (optional)").fill("https://example.slack.com/archives/C123");
  await dialog.getByLabel("Salesforce URL (optional)").fill("http://example.salesforce.com/account/123");
  await dialog.getByRole("button", { name: "Add customer", exact: true }).click();
  await expect(dialog.getByRole("alert")).toContainText("valid HTTPS URL");
  await dialog.getByLabel("Salesforce URL (optional)").fill("https://example.salesforce.com/account/123");
  await dialog.getByRole("button", { name: "Add customer", exact: true }).click();
  await page.getByLabel("Align a Customer").selectOption({ label: "Link Customer" });
  await page.getByRole("button", { name: "Confirm alignment", exact: true }).click();
  await page.getByRole("button", { name: "Show customers for Link Member" }).click();
  const link = page.getByRole("link", { name: "Open Slack channel for Link Customer" });
  const salesforce = page.getByRole("link", { name: "Open Salesforce for Link Customer" });
  await expect(link).toHaveAttribute("href", "https://example.slack.com/archives/C123");
  await expect(link).toHaveAttribute("target", "_blank");
  await expect(link).toHaveAttribute("rel", "noopener noreferrer");
  await expect(salesforce).toHaveAttribute("href", "https://example.salesforce.com/account/123");
  await expect(salesforce).toHaveAttribute("target", "_blank");
  await expect(salesforce).toHaveAttribute("rel", "noopener noreferrer");
  for (const width of [1280, 421, 390, 320]) {
    await page.setViewportSize({ width, height: 900 });
    const slack = await link.boundingBox();
    const salesforceBox = await salesforce.boundingBox();
    const notes = await page.getByRole("button", { name: "Notes for Link Customer" }).boundingBox();
    expect(slack).not.toBeNull();
    expect(salesforceBox).not.toBeNull();
    expect(notes).not.toBeNull();
    if (!slack || !salesforceBox || !notes) throw new Error("Customer shortcuts are not visible.");
    expect(Math.abs(slack.y - salesforceBox.y)).toBeLessThan(1);
    expect(Math.abs(salesforceBox.y - notes.y)).toBeLessThan(1);
    expect(salesforceBox.x).toBeGreaterThanOrEqual(slack.x + slack.width);
    expect(notes.x).toBeGreaterThanOrEqual(salesforceBox.x + salesforceBox.width);
  }
  await page.setViewportSize({ width: 1280, height: 720 });

  const editCustomer = async () => {
    await page.getByRole("button", { name: /CUSTOMERS/ }).click();
    await page.getByRole("dialog", { name: /Customers/ }).getByRole("button", { name: "Edit Link Customer" }).click();
    return page.getByRole("dialog", { name: "Edit customer" });
  };
  dialog = await editCustomer();
  await expect(dialog.getByLabel("Slack channel URL (optional)")).toHaveValue("https://example.slack.com/archives/C123");
  await expect(dialog.getByLabel("Salesforce URL (optional)")).toHaveValue("https://example.salesforce.com/account/123");
  await dialog.getByLabel("Slack channel URL (optional)").fill("https://user:pass@example.slack.com/archives/C456");
  await dialog.getByRole("button", { name: "Save changes" }).click();
  await expect(dialog.getByRole("alert")).toContainText("without embedded credentials");
  await dialog.getByLabel("Slack channel URL (optional)").fill("https://app.slack.com/client/T123/C456");
  await dialog.getByLabel("Salesforce URL (optional)").fill("https://user:pass@example.salesforce.com/account/456");
  await dialog.getByRole("button", { name: "Save changes" }).click();
  await expect(dialog.getByRole("alert")).toContainText("without embedded credentials");
  await dialog.getByLabel("Salesforce URL (optional)").fill("https://example.salesforce.com/account/456");
  await dialog.getByRole("button", { name: "Save changes" }).click();
  await page.getByRole("dialog", { name: /Customers/ }).getByRole("button", { name: "Close", exact: true }).click();
  await expect(link).toHaveAttribute("href", "https://app.slack.com/client/T123/C456");
  await expect(salesforce).toHaveAttribute("href", "https://example.salesforce.com/account/456");
  await expect(page.getByText("Saving encrypted data…")).toHaveCount(0);
  await page.reload();
  await unlockBrowserVault(page);
  await expect(link).toHaveAttribute("href", "https://app.slack.com/client/T123/C456");
  await expect(salesforce).toHaveAttribute("href", "https://example.salesforce.com/account/456");

  await page.getByRole("button", { name: "Share snapshot" }).click();
  await page.getByRole("radio", { name: /Customer data only/ }).check();
  await page.getByLabel("Passphrase", { exact: true }).fill("snapshot passphrase");
  await page.getByLabel("Confirm passphrase").fill("snapshot passphrase");
  const download = page.waitForEvent("download");
  await page.getByRole("button", { name: "Download encrypted snapshot" }).click();
  const snapshot = await readFile(await (await download).path());
  expect(snapshot.toString()).not.toContain("C456");
  const data = await decryptSnapshot(snapshot.toString(), "snapshot passphrase");
  if (data.version !== 2 || data.kind !== "customers") throw new Error("Expected customer data.");
  expect(data.customers[0].slackUrl).toBe("https://app.slack.com/client/T123/C456");
  expect(data.customers[0].salesforceUrl).toBe("https://example.salesforce.com/account/456");
  await page.getByRole("dialog", { name: "Share a snapshot" }).getByRole("button", { name: "Close", exact: true }).click();
  dialog = await editCustomer();
  await dialog.getByLabel("Slack channel URL (optional)").clear();
  await dialog.getByLabel("Salesforce URL (optional)").clear();
  await dialog.getByRole("button", { name: "Save changes" }).click();
  await page.getByRole("dialog", { name: /Customers/ }).getByRole("button", { name: "Close", exact: true }).click();
  await expect(link).toHaveCount(0);
  await expect(salesforce).toHaveCount(0);
  await expect(page.getByText("Saving encrypted data…")).toHaveCount(0);
  await page.getByRole("button", { name: "Share snapshot" }).click();
  await page.getByRole("button", { name: "Import", exact: true }).click();
  await page.getByLabel("Snapshot file").setInputFiles({ name: "customers.ahsnapshot", mimeType: "application/json", buffer: snapshot });
  await page.getByLabel("Passphrase", { exact: true }).fill("snapshot passphrase");
  await page.getByRole("button", { name: "Unlock snapshot" }).click();
  await page.getByRole("button", { name: "Replace current data" }).click();
  await unlockBrowserVault(page);
  await expect(link).toHaveAttribute("href", "https://app.slack.com/client/T123/C456");
  await expect(salesforce).toHaveAttribute("href", "https://example.salesforce.com/account/456");
  const unsafe = await encryptSnapshot({ ...data, customers: [{ ...data.customers[0], slackUrl: "javascript:alert(1)", salesforceUrl: "javascript:alert(1)" }] }, "snapshot passphrase");
  await page.getByRole("button", { name: "Share snapshot" }).click();
  await page.getByRole("button", { name: "Import", exact: true }).click();
  await page.getByLabel("Snapshot file").setInputFiles({ name: "unsafe.ahsnapshot", mimeType: "application/json", buffer: Buffer.from(unsafe) });
  await page.getByLabel("Passphrase", { exact: true }).fill("snapshot passphrase");
  await page.getByRole("button", { name: "Unlock snapshot" }).click();
  await page.getByRole("button", { name: "Replace current data" }).click();
  await unlockBrowserVault(page);
  await expect(link).toHaveCount(0);
  await expect(salesforce).toHaveCount(0);
  await expect(page.getByText("Invalid Slack channel URL. Edit this customer to fix it.")).toBeVisible();
  await expect(page.getByText("Invalid Salesforce URL. Edit this customer to fix it.")).toBeVisible();
});

test("quarterly session hours and ticket counts can be edited and reset on dashboard cards", async ({ page, context }) => {
  const date = new Date();
  const quarterNumber = Math.floor(date.getMonth() / 3) + 1;
  const quarter = `${date.getFullYear()}-Q${quarterNumber}`;
  const otherQuarter = `${date.getFullYear()}-Q${quarterNumber === 1 ? 2 : 1}`;
  const monthKeys = [1, 2, 3].map((offset) => `${date.getFullYear()}-${String((quarterNumber - 1) * 3 + offset).padStart(2, "0")}`);
  const otherMonth = `${date.getFullYear()}-${otherQuarter.endsWith("Q1") ? "01" : "04"}`;
  await page.goto("/");
  await page.evaluate(({ quarter, otherQuarter, monthKeys, otherMonth }) => {
    localStorage.setItem("capacity-members", JSON.stringify([
      { id: "m1", name: "Edit Member", role: "Designated Support Engineer", quarterlyHours: { [quarter]: 25, [otherQuarter]: 7 } },
    ]));
    localStorage.setItem("capacity-customers", JSON.stringify([
      { id: "c1", name: "Edit Customer", image: "", memberId: "m1", temperature: 1, temperatureScale: 5, tickets: { [quarter]: 10, [otherQuarter]: 8 }, ticketMonths: { [monthKeys[0]]: 3, [otherMonth]: 8 } },
    ]));
  }, { quarter, otherQuarter, monthKeys, otherMonth });
  await prepareInstalledApp(page, context);
  const member = page.locator(".member-card").filter({ hasText: "Edit Member" });
  await page.getByLabel("Import session hours CSV").setInputFiles({
    name: "hours.csv", mimeType: "text/csv", buffer: Buffer.from(`Member,Hours,Quarter\nEdit Member,15.5,${quarter}`),
  });
  await page.getByLabel("Import customer tickets CSV").setInputFiles({
    name: "tickets.csv", mimeType: "text/csv", buffer: Buffer.from(`Account Name,Date,Quarter\nEdit Customer,${monthKeys[0]}-05,${quarter}\nEdit Customer,,${quarter}`),
  });
  await page.getByRole("button", { name: "+ Manual hours" }).click();
  await page.getByLabel("Hours to add").fill("4");
  await page.getByRole("button", { name: "Add hours", exact: true }).click();
  await page.getByRole("button", { name: "+ Manual tickets" }).click();
  await page.getByLabel("Team member", { exact: true }).selectOption("m1");
  await page.getByLabel("Customer", { exact: true }).selectOption("c1");
  await page.getByLabel("Ticket count", { exact: true }).fill("2");
  await page.getByLabel("Month", { exact: true }).fill(monthKeys[1]);
  await page.getByRole("button", { name: "Add tickets", exact: true }).click();
  await expect(member.getByRole("meter", { name: "Edit Member session hours this quarter" })).toHaveAttribute("aria-valuenow", "19.5");
  await page.getByRole("button", { name: "Show customers for Edit Member" }).click();
  const customer = member.locator(".customer").filter({ hasText: "Edit Customer" });
  await expect(customer).toContainText("Total: 14");

  await member.getByRole("button", { name: "Edit session hours for Edit Member" }).click();
  let dialog = page.getByRole("dialog", { name: "Edit session hours" });
  await expect(dialog.getByText("includes both manual entries and CSV imports", { exact: false })).toBeVisible();
  await expect(dialog.getByLabel("Quarterly session hours")).toHaveValue("19.5");
  await dialog.getByLabel("Quarterly session hours").fill("51.5");
  await dialog.getByRole("button", { name: "Save hours" }).click();
  await expect(member.getByRole("meter", { name: "Edit Member session hours this quarter" })).toHaveAttribute("aria-valuenow", "51.5");
  await customer.getByRole("button", { name: "Edit ticket counts for Edit Customer" }).click();
  dialog = page.getByRole("dialog", { name: "Edit ticket counts" });
  await expect(dialog.getByLabel("Quarter total")).toHaveValue("14");
  await expect(dialog.locator(`#edit-ticket-${monthKeys[0]}`)).toHaveValue("4");
  await expect(dialog.locator(`#edit-ticket-${monthKeys[1]}`)).toHaveValue("2");
  await dialog.getByLabel("Quarter total").fill("5");
  await dialog.getByRole("button", { name: "Save tickets" }).click();
  await expect(dialog.getByRole("alert")).toContainText("monthly counts cannot exceed");
  await dialog.getByLabel("Quarter total").fill("20");
  await dialog.locator(`#edit-ticket-${monthKeys[0]}`).fill("8");
  await expect(dialog.getByLabel("Quarter total")).toHaveValue("24");
  await dialog.locator(`#edit-ticket-${monthKeys[0]}`).clear();
  await expect(dialog.getByLabel("Quarter total")).toHaveValue("16");
  await dialog.locator(`#edit-ticket-${monthKeys[0]}`).fill("8");
  await dialog.locator(`#edit-ticket-${monthKeys[1]}`).fill("1");
  await expect(dialog.getByLabel("Quarter total")).toHaveValue("23");
  await dialog.locator(`#edit-ticket-${monthKeys[1]}`).fill("2");
  await dialog.locator(`#edit-ticket-${monthKeys[2]}`).fill("3");
  await expect(dialog.getByLabel("Quarter total")).toHaveValue("27");
  await dialog.locator(`#edit-ticket-${monthKeys[2]}`).fill("0");
  await dialog.getByLabel("Quarter total").fill("20");
  await dialog.locator(`#edit-ticket-${monthKeys[0]}`).fill("9");
  await expect(dialog.getByLabel("Quarter total")).toHaveValue("21");
  await dialog.locator(`#edit-ticket-${monthKeys[0]}`).fill("8");
  await expect(dialog.getByLabel("Quarter total")).toHaveValue("20");
  await dialog.getByLabel("Quarter total").fill("10");
  await dialog.locator(`#edit-ticket-${monthKeys[0]}`).fill("9");
  await expect(dialog.getByLabel("Quarter total")).toHaveValue("11");
  await dialog.locator(`#edit-ticket-${monthKeys[0]}`).fill("8");
  await dialog.getByLabel("Quarter total").fill("20");
  await dialog.getByRole("button", { name: "Save tickets" }).click();
  await expect(customer).toContainText("Total: 20");
  await expect(customer.locator(".ticket-points")).toHaveText("3 workload pts");
  await expect(page.getByText("Saving encrypted data…")).toHaveCount(0);
  await page.reload();
  await unlockBrowserVault(page);
  await expect(member.getByRole("meter", { name: "Edit Member session hours this quarter" })).toHaveAttribute("aria-valuenow", "51.5");
  await expect(customer).toContainText("Total: 20");

  await member.getByRole("button", { name: "Edit session hours for Edit Member" }).click();
  dialog = page.getByRole("dialog", { name: "Edit session hours" });
  await dialog.getByRole("button", { name: "Reset hours" }).click();
  await dialog.getByRole("button", { name: "Cancel reset" }).click();
  await expect(dialog.getByLabel("Quarterly session hours")).toHaveValue("51.5");
  await dialog.getByRole("button", { name: "Reset hours" }).click();
  await dialog.getByRole("button", { name: "Confirm reset" }).click();
  await expect(member.getByRole("meter", { name: "Edit Member session hours this quarter" })).toHaveAttribute("aria-valuenow", "0");
  await customer.getByRole("button", { name: "Edit ticket counts for Edit Customer" }).click();
  dialog = page.getByRole("dialog", { name: "Edit ticket counts" });
  await expect(dialog.getByLabel("Quarter total")).toHaveValue("20");
  await expect(dialog.locator(`#edit-ticket-${monthKeys[0]}`)).toHaveValue("8");
  await expect(dialog.locator(`#edit-ticket-${monthKeys[1]}`)).toHaveValue("2");
  await dialog.getByRole("button", { name: "Reset tickets" }).click();
  await expect(dialog.getByRole("alert")).toContainText("including imported tickets");
  await dialog.getByRole("button", { name: "Confirm reset" }).click();
  await expect(customer).toContainText("Total: 0");
  await expect(customer.locator(".ticket-points")).toHaveText("0 workload pts");
  await expect(page.getByText("Saving encrypted data…")).toHaveCount(0);
  await page.reload();
  await unlockBrowserVault(page);
  await expect(member.getByRole("meter", { name: "Edit Member session hours this quarter" })).toHaveAttribute("aria-valuenow", "0");
  await expect(customer).toContainText("Total: 0");
  await page.getByRole("button", { name: "Share snapshot" }).click();
  await page.getByLabel("Passphrase", { exact: true }).fill("snapshot passphrase");
  await page.getByLabel("Confirm passphrase").fill("snapshot passphrase");
  const download = page.waitForEvent("download");
  await page.getByRole("button", { name: "Download encrypted snapshot" }).click();
  const snapshot = await decryptSnapshot(await readFile(await (await download).path(), "utf8"), "snapshot passphrase");
  if (snapshot.version !== 1) throw new Error("Expected a full snapshot.");
  expect(snapshot.members[0].quarterlyHours).toMatchObject({ [quarter]: 0, [otherQuarter]: 7 });
  expect(snapshot.customers[0].tickets).toMatchObject({ [quarter]: 0, [otherQuarter]: 8 });
  expect(snapshot.customers[0].ticketMonths).toMatchObject({ [monthKeys[0]]: 0, [monthKeys[1]]: 0, [monthKeys[2]]: 0, [otherMonth]: 8 });
});

test("legacy settings and snapshots preserve capacity and migrate ticket thresholds", async ({ page, context }) => {
  const legacySettings: Partial<typeof defaultSettings> = {
    ...defaultSettings, capacityPoints: 10, ticketTwoStarts: 8, ticketThreeStarts: 18, ticketFourStarts: 10000,
  };
  delete legacySettings.ticketFiveStarts;
  await page.goto("/");
  await page.evaluate((settings) => localStorage.setItem("capacity-settings", JSON.stringify(settings)), legacySettings);
  await prepareInstalledApp(page, context);
  await page.getByRole("button", { name: "Settings", exact: true }).click();
  await expect(page.locator("#settings-capacity")).toHaveValue("10");
  await expect(page.locator("#settings-ticket-four")).toHaveValue("10000");
  await expect(page.locator("#settings-ticket-five")).toHaveValue("10001");
  await page.locator("#settings-ticket-five").fill("10000");
  await expect(page.getByRole("button", { name: "Save settings" })).toBeDisabled();
  await page.locator("#settings-ticket-five").fill("10001");
  await page.getByRole("button", { name: "Save settings" }).click();
  await expect(page.getByText("Saving encrypted data…")).toHaveCount(0);
  await page.getByRole("button", { name: "Share snapshot" }).click();
  await page.getByLabel("Passphrase", { exact: true }).fill("snapshot passphrase");
  await page.getByLabel("Confirm passphrase").fill("snapshot passphrase");
  const download = page.waitForEvent("download");
  await page.getByRole("button", { name: "Download encrypted snapshot" }).click();
  const exported = await decryptSnapshot(await readFile(await (await download).path(), "utf8"), "snapshot passphrase");
  if (exported.version !== 1) throw new Error("Expected a full snapshot.");
  expect(exported.settings.capacityPoints).toBe(10);
  expect(exported.settings.ticketFiveStarts).toBe(10001);
  await page.getByRole("dialog", { name: "Share a snapshot" }).getByRole("button", { name: "Close", exact: true }).click();

  const quarter = await page.locator("#planning-quarter").inputValue();
  const oldSettings = { ...legacySettings, ticketTwoStarts: 10, ticketThreeStarts: 20, ticketFourStarts: 31 };
  const payload = JSON.stringify({ version: 1, members: [], customers: [], settings: oldSettings, view: { quarter, portfolioOverrides: {} } });
  const password = "snapshot passphrase";
  const salt = crypto.getRandomValues(new Uint8Array(16));
  const iv = crypto.getRandomValues(new Uint8Array(12));
  const keyMaterial = await crypto.subtle.importKey("raw", new TextEncoder().encode(password), "PBKDF2", false, ["deriveKey"]);
  const key = await crypto.subtle.deriveKey({ name: "PBKDF2", salt, iterations: 600000, hash: "SHA-256" }, keyMaterial, { name: "AES-GCM", length: 256 }, false, ["encrypt"]);
  const ciphertext = await crypto.subtle.encrypt({ name: "AES-GCM", iv, additionalData: new TextEncoder().encode("alignment-hub-snapshot-v1") }, key, new TextEncoder().encode(payload));
  const legacySnapshot = JSON.stringify({
    format: "alignment-hub-snapshot", version: 1, iterations: 600000,
    salt: Buffer.from(salt).toString("base64"), iv: Buffer.from(iv).toString("base64"), ciphertext: Buffer.from(ciphertext).toString("base64"),
  });
  await page.getByRole("button", { name: "Share snapshot" }).click();
  await page.getByRole("button", { name: "Import", exact: true }).click();
  await page.getByLabel("Snapshot file").setInputFiles({ name: "legacy.ahsnapshot", mimeType: "application/json", buffer: Buffer.from(legacySnapshot) });
  await page.getByLabel("Passphrase", { exact: true }).fill(password);
  await page.getByRole("button", { name: "Unlock snapshot" }).click();
  await page.getByRole("button", { name: "Replace current data" }).click();
  await unlockBrowserVault(page);
  await page.getByRole("button", { name: "Settings", exact: true }).click();
  await expect(page.locator("#settings-capacity")).toHaveValue("10");
  await expect(page.locator("#settings-ticket-four")).toHaveValue("30");
  await expect(page.locator("#settings-ticket-five")).toHaveValue("40");
});

test("browser vault encrypts local data, locks on reload, and blocks outgoing requests", async ({ page, context }) => {
  await prepareInstalledApp(page, context, true);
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
  await expect(page.getByLabel("App passphrase", { exact: true })).toHaveAttribute("type", "password");
  await expect(page.getByLabel("Show passphrase")).not.toBeChecked();
  await page.getByLabel("Show passphrase").check();
  await expect(page.getByLabel("App passphrase", { exact: true })).toHaveAttribute("type", "text");
  await page.getByLabel("Show passphrase").uncheck();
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
  await page.getByRole("dialog", { name: "Share a snapshot" }).getByRole("button", { name: "Close", exact: true }).click();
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

for (const kind of ["customers", "members"] as const) {
  test(`partial ${kind} snapshots export only selected data and support merge and replace`, async ({ page, context }) => {
    const members = [
      { id: "m1", name: "Original Member", role: "Designated Support Engineer", state: "Florida", timezone: "America/New_York", quarterlyHours: {} },
      { id: "m2", name: "Other Member", role: "Designated Support Engineer", state: "Florida", timezone: "America/New_York", quarterlyHours: {} },
    ];
    const customers = [
      { id: "c1", name: "Original Customer", image: "", memberId: "m1", temperature: 2, temperatureScale: 5 as const, tickets: {}, salesforceUrl: "https://example.salesforce.com/account/123" },
      { id: "c2", name: "Other Customer", image: "", memberId: "m2", temperature: 2, temperatureScale: 5 as const, tickets: {}, alignmentType: "temporary" as const, coverageForMemberId: "m1" },
    ];
    await page.goto("/");
    await page.evaluate(({ members, customers }) => {
      localStorage.setItem("capacity-members", JSON.stringify(members));
      localStorage.setItem("capacity-customers", JSON.stringify(customers));
    }, { members, customers });
    await prepareInstalledApp(page, context);
    const originalQuarter = await page.locator("#planning-quarter").inputValue();

    await page.getByRole("button", { name: "Share snapshot" }).click();
    await expect(page.getByRole("button", { name: "Export", exact: true })).toHaveAttribute("aria-pressed", "true");
    await expect(page.getByRole("button", { name: "Import", exact: true })).toHaveAttribute("aria-pressed", "false");
    await page.getByRole("radio", { name: kind === "customers" ? /Customer data only/ : /Team member data only/ }).check();
    await page.getByLabel("Passphrase", { exact: true }).fill("snapshot passphrase");
    await page.getByLabel("Confirm passphrase").fill("snapshot passphrase");
    const download = page.waitForEvent("download");
    await page.getByRole("button", { name: "Download encrypted snapshot" }).click();
    const exported = await download;
    expect(exported.suggestedFilename()).toBe(`alignment-hub-${kind}.ahsnapshot`);
    const contents = await readFile(await exported.path(), "utf8");
    expect(contents).not.toContain("Original Member");
    expect(contents).not.toContain("Original Customer");
    const decoded = await decryptSnapshot(contents, "snapshot passphrase");
    expect(decoded.version).toBe(2);
    expect(Object.keys(decoded).sort()).toEqual(["kind", kind, "version"].sort());
    if (decoded.version === 2 && decoded.kind === "customers") {
      expect(decoded.customers[0].salesforceUrl).toBe("https://example.salesforce.com/account/123");
    }
    await page.getByRole("dialog", { name: "Share a snapshot" }).getByRole("button", { name: "Close", exact: true }).click();

    const incoming = kind === "members"
      ? { version: 2 as const, kind, members: [{ ...members[0], name: "Updated Member" }, { ...members[1], id: "m3", name: "New Member" }] }
      : { version: 2 as const, kind, customers: [
        { ...customers[0], name: "Updated Customer" },
        { ...customers[0], id: "c3", name: "New Customer", memberId: "missing-member" },
        { ...customers[1], id: "c4", name: "Coverage Customer", coverageForMemberId: "missing-member" },
      ] };
    const encrypted = await encryptSnapshot(incoming, "snapshot passphrase");
    const importData = async (mode: "merge" | "replace") => {
      await page.getByRole("button", { name: "Share snapshot" }).click();
      await page.getByRole("button", { name: "Import", exact: true }).click();
      await expect(page.getByRole("button", { name: "Import", exact: true })).toHaveAttribute("aria-pressed", "true");
      await page.getByLabel("Snapshot file").setInputFiles({ name: "partial.ahsnapshot", mimeType: "application/json", buffer: Buffer.from(encrypted) });
      await page.getByLabel("Passphrase", { exact: true }).fill("snapshot passphrase");
      await page.getByRole("button", { name: "Unlock snapshot" }).click();
      if (mode === "merge") await page.getByRole("radio", { name: /Merge/ }).check();
      if (kind === "customers" || mode === "replace") {
        await expect(page.getByRole("alert")).toContainText("1 customer assignment will become unassigned");
      } else {
        await expect(page.getByRole("alert")).not.toContainText("will become unassigned");
      }
      if (kind === "customers" || mode === "replace") await expect(page.getByRole("alert")).toContainText("1 temporary coverage link will be cleared");
      await page.getByRole("button", { name: mode === "merge" ? "Merge data" : "Replace current data" }).click();
      await unlockBrowserVault(page);
      await expect(page.getByRole("button", { name: "Settings", exact: true })).toBeVisible();
    };
    const exportFull = async () => {
      await expect(page.getByText("Saving encrypted data…")).toHaveCount(0);
      await page.getByRole("button", { name: "Share snapshot" }).click();
      await page.getByLabel("Passphrase", { exact: true }).fill("snapshot passphrase");
      await page.getByLabel("Confirm passphrase").fill("snapshot passphrase");
      const file = page.waitForEvent("download");
      await page.getByRole("button", { name: "Download encrypted snapshot" }).click();
      const data = await decryptSnapshot(await readFile(await (await file).path(), "utf8"), "snapshot passphrase");
      await page.getByRole("dialog", { name: "Share a snapshot" }).getByRole("button", { name: "Close", exact: true }).click();
      if (data.version !== 1) throw new Error("Expected a full snapshot.");
      return data;
    };

    await importData("merge");
    const merged = await exportFull();
    expect(merged.settings.capacityPoints).toBe(25);
    expect(merged.view.quarter).toBe(originalQuarter);
    expect(merged.customers.find((item) => item.id === "c1")?.salesforceUrl).toBe("https://example.salesforce.com/account/123");
    if (kind === "members") {
      expect(merged.members.map((item) => item.name)).toEqual(["Updated Member", "Other Member", "New Member"]);
      expect(merged.customers.find((item) => item.id === "c2")?.memberId).toBe("m2");
    } else {
      expect(merged.members.map((item) => item.name)).toEqual(["Original Member", "Other Member"]);
      expect(merged.customers.map((item) => item.name)).toEqual(["Updated Customer", "Other Customer", "New Customer", "Coverage Customer"]);
      expect(merged.customers.find((item) => item.id === "c3")?.memberId).toBe("");
      expect(merged.customers.find((item) => item.id === "c4")?.coverageForMemberId).toBeUndefined();
      expect(merged.customers.find((item) => item.id === "c4")?.alignmentType).toBe("permanent");
    }

    await importData("replace");
    const replaced = await exportFull();
    expect(replaced.settings.capacityPoints).toBe(25);
    expect(replaced.view.quarter).toBe(originalQuarter);
    if (kind === "members") {
      expect(replaced.members.map((item) => item.name)).toEqual(["Updated Member", "New Member"]);
      expect(replaced.customers.find((item) => item.id === "c2")?.memberId).toBe("");
      expect(replaced.customers.find((item) => item.id === "c2")?.coverageForMemberId).toBeUndefined();
    } else {
      expect(replaced.members.map((item) => item.name)).toEqual(["Original Member", "Other Member"]);
      expect(replaced.customers.map((item) => item.name)).toEqual(["Updated Customer", "New Customer", "Coverage Customer"]);
      expect(replaced.customers.find((item) => item.id === "c3")?.memberId).toBe("");
    }
  });
}

test("a failed partial snapshot import keeps the current dashboard open", async ({ page, context }) => {
  await prepareInstalledApp(page, context);
  await page.getByRole("button", { name: "Add team member" }).click();
  await page.locator("#new-member-name").fill("Existing Import Member");
  await page.locator("#new-member-state").selectOption({ label: "Florida" });
  await page.locator("#new-member-timezone").selectOption("America/New_York");
  await page.getByRole("button", { name: "Add member", exact: true }).click();
  await expect(page.getByText("Saving encrypted data…")).toHaveCount(0);
  const contents = await encryptSnapshot({ version: 2, kind: "members", members: [] }, "snapshot passphrase");
  await page.getByRole("button", { name: "Share snapshot" }).click();
  await page.getByRole("button", { name: "Import", exact: true }).click();
  await page.getByLabel("Snapshot file").setInputFiles({ name: "partial.ahsnapshot", mimeType: "application/json", buffer: Buffer.from(contents) });
  await page.getByLabel("Passphrase", { exact: true }).fill("snapshot passphrase");
  await page.getByRole("button", { name: "Unlock snapshot" }).click();
  await page.evaluate(() => { IDBObjectStore.prototype.put = () => { throw new DOMException("Storage full", "QuotaExceededError"); }; });
  await page.getByRole("button", { name: "Replace current data" }).click();
  await expect(page.getByRole("dialog", { name: "Share a snapshot" }).getByText("Storage full")).toBeVisible();
  await page.getByRole("dialog", { name: "Share a snapshot" }).getByRole("button", { name: "Close", exact: true }).click();
  await expect(page.getByText("Existing Import Member", { exact: true }).first()).toBeVisible();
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
  await expect(page.getByText("Plan your team’s capacity", { exact: false })).toBeVisible();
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
  await expect(page.locator(".member-card").getByRole("status").first()).toHaveText("11.25 / 25 pts");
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
  await page.getByRole("button", { name: "Notes for Snapshot Customer" }).click();
  await page.getByLabel("New note").fill("Portable customer note");
  await page.getByRole("button", { name: "Add note" }).click();
  await page.getByRole("dialog", { name: "Snapshot Customer" }).getByRole("button", { name: "Close", exact: true }).click();
  await expect(page.getByText("Saving encrypted data…")).toHaveCount(0);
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
  expect(snapshot.toString()).not.toContain("Portable customer note");

  const profile = testInfo.outputPath("desktop-profile");
  const desktop = await electron.launch({ args: [".", `--user-data-dir=${profile}`] });
  try {
    const app = await desktop.firstWindow();
    await expect(app.locator(".install-logo")).toHaveAttribute("src", "/website-icon.svg");
    await expect.poll(() => app.locator(".install-logo").evaluate((image: HTMLImageElement) => image.naturalWidth)).toBeGreaterThan(0);
    await app.getByLabel("App passphrase", { exact: true }).fill("desktop vault passphrase");
    await app.getByLabel("Confirm app passphrase").fill("desktop vault passphrase");
    await expect(app.getByLabel("App passphrase", { exact: true })).toHaveAttribute("type", "password");
    await app.getByLabel("Show passphrase").check();
    await expect(app.getByLabel("App passphrase", { exact: true })).toHaveAttribute("type", "text");
    await expect(app.getByLabel("Confirm app passphrase")).toHaveAttribute("type", "text");
    await app.getByLabel("Show passphrase").uncheck();
    await expect(app.getByLabel("Confirm app passphrase")).toHaveAttribute("type", "password");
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
    await app.getByRole("button", { name: "Notes for Snapshot Customer" }).click();
    const notes = app.getByRole("dialog", { name: "Snapshot Customer" });
    await expect(notes.getByText("Portable customer note")).toBeVisible();
    await app.evaluate(() => {
      Object.defineProperty(navigator, "clipboard", { configurable: true, value: {
        writeText: (text: string) => { (window as Window & { copiedNote?: string }).copiedNote = text; return Promise.resolve(); },
      } });
    });
    await notes.getByRole("button", { name: "Copy note 1" }).click();
    expect(await app.evaluate(() => (window as Window & { copiedNote?: string }).copiedNote)).toBe("Portable customer note");
    await notes.getByRole("button", { name: "Close", exact: true }).click();
    expect(await app.evaluate(() => localStorage.getItem("capacity-members"))).toBeNull();
    await expect(app.locator("#planning-quarter")).toHaveValue(quarter);
    await expect(app.locator(".capacity-track").first()).toHaveAttribute("aria-valuemax", "20");
    await app.reload();
    await expect(app.getByLabel("Show passphrase")).not.toBeChecked();
    await expect(app.getByLabel("App passphrase", { exact: true })).toHaveAttribute("type", "password");
    await app.getByLabel("Show passphrase").check();
    await expect(app.getByLabel("App passphrase", { exact: true })).toHaveAttribute("type", "text");
    await app.getByLabel("Show passphrase").uncheck();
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
    const partial = await encryptSnapshot({
      version: 2, kind: "customers",
      customers: [{ id: "c2", name: "Desktop Added Customer", image: "", memberId: "m1", temperature: 2, temperatureScale: 5, tickets: {} }],
    }, "snapshot passphrase");
    await app.getByRole("dialog", { name: "Share a snapshot" }).getByRole("button", { name: "Close", exact: true }).click();
    await app.getByRole("button", { name: "Share snapshot" }).click();
    await app.getByRole("button", { name: "Import", exact: true }).click();
    await app.getByLabel("Snapshot file").setInputFiles({ name: "customers.ahsnapshot", mimeType: "application/json", buffer: Buffer.from(partial) });
    await app.getByLabel("Passphrase", { exact: true }).fill("snapshot passphrase");
    await app.getByRole("button", { name: "Unlock snapshot" }).click();
    await app.getByRole("radio", { name: /Merge/ }).check();
    await app.getByRole("button", { name: "Merge data" }).click();
    await app.getByLabel("App passphrase", { exact: true }).fill("desktop vault passphrase");
    await app.getByRole("button", { name: "Unlock", exact: true }).click();
    await expect(app.getByText("Snapshot Customer", { exact: true }).first()).toBeVisible();
    await expect(app.getByText("Desktop Added Customer", { exact: true }).first()).toBeVisible();
    await expect(app.locator(".capacity-track").first()).toHaveAttribute("aria-valuemax", "20");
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

test("dashboard edit buttons, multiple member alignment, renewal states, and employee status", async ({ page, context }) => {
  await page.goto("/");
  await page.evaluate(() => {
    localStorage.setItem("capacity-members", JSON.stringify([
      { id: "m1", name: "Alpha Member", role: "Designated Support Engineer", quarterlyHours: {}, status: "active" },
      { id: "m2", name: "Beta Member", role: "Designated Support Engineer", quarterlyHours: {} },
    ]));
    localStorage.setItem("capacity-customers", JSON.stringify([
      { id: "c1", name: "Expired Customer", image: "", memberId: "m1", additionalMemberIds: ["m2"], temperature: 3, temperatureScale: 5, tickets: {}, renewalDate: "2020-01-01" },
      { id: "c2", name: "Undated Customer", image: "", memberId: "m1", temperature: 3, temperatureScale: 5, tickets: {} },
    ]));
  });
  await prepareInstalledApp(page, context);
  await page.getByRole("button", { name: "Show customers for Alpha Member" }).click();
  await page.getByRole("button", { name: "Show customers for Beta Member" }).click();
  await expect(page.locator(".renewal-notice-expired")).toHaveCount(2);
  await expect(page.locator(".renewal-notice-expired").first()).toContainText("Expired");
  await expect(page.locator(".renewal-notice-undetermined")).toHaveText("Undetermined");
  await expect(page.locator(".member-card").nth(1).getByText("Expired Customer")).toBeVisible();
  await expect(page.locator(".employee-status-active")).toHaveText("Active");
  await expect(page.getByRole("button", { name: /^Delete / })).toHaveCount(0);
  await page.getByRole("button", { name: "Edit Alpha Member" }).click();
  const dialog = page.getByRole("dialog", { name: "Edit team member" });
  await dialog.getByLabel("Employee status (optional)").selectOption("inactive");
  await dialog.getByLabel("State").selectOption("Ohio");
  await dialog.getByLabel("US time zone").selectOption("America/New_York");
  await dialog.getByRole("button", { name: "Save changes" }).click();
  await expect(page.locator(".employee-status-inactive")).toHaveText("Inactive");
  await expect(page.getByRole("dialog", { name: /Team members/ })).toHaveCount(0);
  await page.getByRole("button", { name: "Edit Undated Customer" }).click();
  await expect(page.getByRole("dialog", { name: "Edit customer" })).toBeVisible();
});
