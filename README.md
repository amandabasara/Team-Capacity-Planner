# Alignment Hub

Alignment Hub is an installable, offline capacity-planning app. The public website only presents installation instructions.

See the [changelog](CHANGELOG.md) for notable project changes.

## Install and use offline

1. Visit the site while online and wait for “Offline files are ready.” Choose **Install app** if offered, or use your browser's install option. On iPhone and iPad, use Safari's Share menu and choose **Add to Home Screen**.
2. Open the installed app while online and wait for its own “Offline files are ready” message, then disconnect from the internet. This matters on platforms where installed apps have separate storage from the browser. The dashboard is hidden while the browser reports an online connection and in ordinary browser tabs.
3. Keep the installation and its browser storage to retain your data. New installations start with empty member and customer lists. Existing local data is retained; if several older account datasets exist, choose the one to open. These local profiles are not authenticated.

Website links open outside the installed app where the platform supports it and require internet to load. Email drafts open the device's configured mail handler. Cloud-drive saving and online sign-in are disabled; reports can be downloaded locally. The offline U.S. map uses [U.S. Census geography from us-atlas](https://github.com/topojson/us-atlas).

**Privacy limits:** The offline/installed check is a convenience, not a security boundary. Browsers can misreport connectivity, and a user can inspect or modify the downloaded app and device storage, including while online. The public website necessarily distributes the app code, and previously downloaded copies cannot be revoked remotely. Do not rely on this design to protect data from someone with access to the device or browser profile. Email drafts and exported reports can expose data if you choose to share them.

Records and settings are stored in browser site storage, not synchronized across devices or automatically backed up. Clearing site data, removing the installation, using private browsing, or browser storage restrictions can delete or isolate this data. Do not treat browser storage as encrypted or as a substitute for backups.

## Dashboard

- Available points and percentage appear in the banner. The customer estimate assumes 3–6 workload points per customer by default.
- Settings customize accent and background colors, capacity points, customer-estimate range, ticket thresholds, the session-hours point threshold and goal, renewal warning period, and whether customer portfolios start expanded. Settings are saved for the current browser account.
- By default, per-member quarterly workload is customer ticket points + temperature points + session-hours points. Ticket counts of 1–9 are 1 point, 10–19 are 2, 20–30 are 3, and above 30 are 4. Each customer adds its temperature score; members add 1 session-hours point when the quarter exceeds 50 hours. Each member has 10 capacity points by default.
- Customers without imported or manually entered tickets start with zero ticket workload points. Session hours come from CSV or manual entry; the 0–100 bar marks the configurable goal, and customer ticket counts are shown by month.
- Ticket CSV rows add one ticket each to the unique existing customer with a best `Account Name` match of at least 50%. Add a `Date`, `Created Date`, `Opened Date`, or `Month` column to populate the monthly ticket chart; manual entry accepts multiple counts for months in the selected quarter.
- The offline U.S. map shows team members pinned in their state with their dashboard capacity avatar and available percentage. Close it or click outside to return.
- New team members must provide a state and choose from Eastern, Central, Mountain, Pacific, Alaska, and Hawaii timezones, in that order.
- Customer creation accepts an optional image upload (up to 2 MB) and renewal date. An upcoming renewal is highlighted from today through 89 days ahead; past dates are not flagged. Each assigned customer has a Salesforce sign-in action; set `VITE_SALESFORCE_SSO_URL` to your organization's HTTPS SSO landing URL for direct access.
- Reports can cover the full team, one member, or several separate member reports. Download report HTML locally or open an email draft. Formatted emails include timezone capacity and flagged-customer notes.
- Member timezones come from their selection, falling back to their state for older records.
- Customer and member lists open from the summary totals and allow editing or deletion. Delete actions require typing `delete`.
- Each member card has a named Customer Portfolio and Active Customer Engagements header with its alignment control. Customer lists start collapsed and can be expanded independently; report images include their customer details. Customer cards have protected delete and recycle-style move actions in the upper-right corner; the customer directory marks flagged names in red.
- Report a Problem opens a new issue in the project's GitHub repository and requires internet access and any applicable GitHub sign-in or repository permissions.

## Feature Demos

**Theme and planning settings**

![Changing dashboard theme and planning rules](public/demo-settings.gif)

**Customer portfolios**

![Expanding customer portfolios and flagging a customer](public/demo-portfolios.gif)

**Monthly ticket entry**

![Adding ticket counts for multiple months](public/demo-tickets.gif)

**Report generation**

![Generating a member report while offline](public/demo-offline-reports.gif)

## CSV formats

Ticket CSV requires `Account Name`; each matched row adds one ticket. `Date`, `Created Date`, or `Opened Date` values populate a month from the ticket date; a `Month` column accepts a full month name, month abbreviation, month number, or `YYYY-MM`. Optional `Quarter` defaults to the date's quarter when a full date is present, otherwise the selected quarter. Rows with an explicit quarter and date are included in the monthly chart only when both values refer to the same quarter.

```csv
Account Name,Date,Quarter
Bank,2026-10-04,2026-Q4
Bank,2026-11-18,2026-Q4
Hospital,2026-12-03,2026-Q4
```

Session-hour CSV requires `Member` and `Hours`. Rows for the same member and quarter are summed, then capped at 100. Optional `Quarter` defaults to the selected quarter.

```csv
Member,Hours,Quarter
Amanda,36,2026-Q4
Amanda,24,2026-Q4
```

## Publish

Deploy the contents of `dist/` to an HTTPS static host. Set `VITE_SALESFORCE_SSO_URL` at build time if needed. If Cloudflare Access was configured previously, remove its policy for this hostname to make installation public. Remove or restrict older deployments, which may still expose the previous dashboard and screenshots. This change does not alter existing cached copies or the repository and its history, including any publicly visible demo screenshots; review their visibility separately.

This repository does not include payment processing, licensing, or a paywall. Selling access requires a separate storefront and access-control arrangement; an installable PWA alone does not restrict redistribution. The repository is not a signed native desktop installer.

## Develop

```sh
npm install
npm run dev
npm run build
npm run lint
npx playwright install chromium
npm run test:e2e
```