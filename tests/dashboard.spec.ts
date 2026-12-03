import { expect, test, type BrowserContext, type Page } from "@playwright/test";

async function prepareInstalledApp(page: Page, context: BrowserContext) {
  await page.addInitScript(() => {
    const originalMatchMedia = window.matchMedia.bind(window);
    window.matchMedia = (query) => {
      const result = originalMatchMedia(query);
      if (query === "(display-mode: standalone)") Object.defineProperty(result, "matches", { value: true });
      return result;
    };
  });
  await page.goto("/");
  await expect(page.getByText("Disconnect from the internet")).toBeVisible();
  await expect(page.getByRole("status")).toHaveText("Offline files are ready on this device.");
  await page.reload();
  await expect.poll(() => page.evaluate(() => Boolean(navigator.serviceWorker.controller))).toBe(true);
  await context.setOffline(true);
}

test("the public website shows only installation information", async ({ page, context }) => {
  await page.goto("/");
  await expect(page.getByText("Install Alignment Hub")).toBeVisible();
  await expect(page.getByRole("button", { name: "Settings", exact: true })).toHaveCount(0);
  await expect(page.getByRole("status")).toHaveText("Offline files are ready on this device.");
  await page.reload();
  await context.setOffline(true);
  await page.reload();
  await expect(page.getByText("Install Alignment Hub")).toBeVisible();
  await expect(page.locator(".member-card")).toHaveCount(0);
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
  await page.reload();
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
  await expect(page.getByText("Disconnect from the internet")).toBeVisible();
  await expect(page.locator(".member-card")).toHaveCount(0);
  await context.setOffline(true);
  await expect(page.getByText("Test Member", { exact: true }).first()).toBeVisible();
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
  await page.getByRole("button", { name: "Account old-account" }).click();
  await expect(page.getByText("Account Member", { exact: true }).first()).toBeVisible();
});
