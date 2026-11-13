import { expect, test } from "@playwright/test";

test("settings change planning calculations and persist", async ({ page }) => {
  await page.goto("/");
  await page.getByRole("button", { name: "Settings", exact: true }).click();
  await page.locator("#settings-capacity").fill("20");
  await page.locator("#settings-estimate-min").fill("4");
  await page.locator("#settings-estimate-max").fill("8");
  await page.locator("#settings-session-point").fill("90");
  await page.locator("#settings-session-goal").fill("65");
  await page.locator("#settings-ticket-two").fill("5");
  await page.locator("#settings-ticket-three").fill("4");
  await expect(page.getByRole("button", { name: "Save settings" })).toBeDisabled();
  await page.locator("#settings-ticket-three").fill("10");
  await page.locator("#settings-ticket-four").fill("15");
  await page.locator("#settings-accent").fill("#126b65");
  await page.locator("#settings-background").fill("#1a1b1e");
  await page.getByLabel("Expand customer portfolios by default").check();
  await page.getByRole("button", { name: "Save settings" }).click();

  await page.getByRole("button", { name: "+ Manual tickets" }).click();
  await page.locator("#manual-ticket-member").selectOption({ label: "Amanda" });
  await page.locator("#manual-ticket-customer").selectOption({ label: "Bank" });
  await page.locator("#manual-ticket-count-0").fill("6");
  const firstMonth = await page.locator("#manual-ticket-month-0").getAttribute("min");
  await page.locator("#manual-ticket-month-0").fill(firstMonth!);
  await page.getByRole("button", { name: "Add tickets", exact: true }).click();

  await expect(page.locator(".ticket-points").first()).toHaveText("2 workload pts");
  await expect(page.locator(".capacity-used-field output").first()).toHaveText("10 / 20 pts");
  await page.reload();
  await expect(page.locator(".capacity-track").first()).toHaveAttribute("aria-valuemax", "20");
  await expect(page.locator(".capacity-insight")).toContainText("at 4–8 pts each");
  await expect(page.locator(".hours-range").first()).toHaveAttribute("aria-valuetext", "82 hours; 65-hour goal");
  await expect(page.locator(".portfolio-toggle").first()).toHaveAttribute("aria-expanded", "true");
  await expect(page.locator(".app")).toHaveCSS("--purple", "#126b65");
  await expect(page.locator(".section-heading h2")).toHaveCSS("color", "rgb(255, 255, 255)");
  await expect(page.locator(".app-footer")).toHaveCSS("color", "rgb(238, 238, 238)");
  await expect(page.locator(".member-info h3").first()).toHaveCSS("color", "rgb(23, 21, 27)");
  await expect(page.getByRole("link", { name: /Report a Problem/ })).toHaveAttribute("href", "https://github.com/amandabasara/Team-Capacity-Planner/issues/new");
  await page.getByRole("button", { name: "Generate email report" }).click();
  await page.getByLabel("Single team member").check();
  await page.locator("#report-single-member").selectOption({ label: "Amanda" });
  await page.getByRole("button", { name: "Generate report", exact: true }).click();
  await expect(page.frameLocator(".email-rich-preview").locator("body")).toContainText("10/20 workload points", { timeout: 45000 });
});

test("installed app reloads, imports, and generates a report offline", async ({ page, context }) => {
  await page.goto("/");
  await page.evaluate(() => navigator.serviceWorker.ready);
  await page.reload();
  await expect.poll(() => page.evaluate(() => Boolean(navigator.serviceWorker.controller))).toBe(true);
  await context.setOffline(true);
  try {
    await page.reload();
    await expect(page.locator(".offline-notice")).toBeVisible();
    await expect(page.locator(".map-launch")).toBeDisabled();
    await expect(page.getByRole("link", { name: /Report a Problem/ })).toHaveAttribute("aria-disabled", "true");
    await page.getByRole("link", { name: /Report a Problem/ }).dispatchEvent("click");
    await expect(page.locator(".action-feedback")).toContainText("Issue reporting requires an internet connection");
    const quarter = await page.locator("#planning-quarter").inputValue();
    const month = `${quarter.slice(0, 4)}-${String((Number(quarter.slice(-1)) - 1) * 3 + 1).padStart(2, "0")}`;
    await page.locator('input[aria-label="Import customer tickets CSV"]').setInputFiles({
      name: "tickets.csv",
      mimeType: "text/csv",
      buffer: Buffer.from(`Account Name,Date,Quarter\nBank,${month}-04,${quarter}\n`),
    });
    await expect(page.locator(".import-notice")).toContainText("1 ticket row imported");
    await page.getByRole("button", { name: "Show customers for Amanda" }).click();
    await expect(page.locator("#portfolio-customers-m1 .monthly-ticket-chart").first()).toHaveAttribute("aria-label", /Oct 1|Jan 1|Apr 1|Jul 1/);
    await expect(page.locator(".salesforce-link").first()).toHaveAttribute("aria-disabled", "true");
    await page.getByRole("button", { name: "Settings", exact: true }).click();
    await page.locator("#settings-capacity").fill("20");
    await page.getByRole("button", { name: "Save settings" }).click();
    await expect(page.locator(".capacity-track").first()).toHaveAttribute("aria-valuemax", "20");
    await page.getByRole("button", { name: "Generate email report" }).click();
    await page.getByRole("button", { name: "Generate report", exact: true }).click();
    await expect(page.getByRole("button", { name: "Download report" })).toBeVisible({ timeout: 45000 });
    await expect.poll(() => page.locator(".report-team-image").evaluate((image: HTMLImageElement) => image.naturalWidth)).toBeGreaterThan(0);
  } finally {
    await context.setOffline(false);
  }
});