# Alignment Hub

Capacity planning for team members designated to specific customers for proactive and reactive support. Alignment Hub is an installable progressive web app (PWA); login is disabled by default and planning data is stored on the current device.

See the [changelog](CHANGELOG.md) for notable project changes.

## Install And Offline

Visit the deployed HTTPS site once while online, then use your browser's Install app option. On iPhone or iPad, use Safari's Share menu and choose Add to Home Screen. Supported browsers can also show an Install button in the dashboard. No terminal is needed for users.

After the initial online visit, the app shell, locally stored customer and member records, settings, CSV imports, and downloadable HTML reports work offline. The dashboard identifies offline mode; maps, Salesforce sign-in, GitHub issue reporting, cloud drives, and online authentication require a connection. With optional authentication enabled, signing in and connecting a drive require internet access; offline access depends on an existing valid session.

Records and settings are stored in browser site storage, not synchronized across devices or automatically backed up. Clearing site data, removing the installation, using private browsing, or browser storage restrictions can delete or isolate this data. Do not treat browser storage as encrypted or as a substitute for backups.

## Dashboard

- Available points and percentage appear in the banner. The customer estimate assumes 3–6 workload points per customer by default.
- Settings customize accent and background colors, capacity points, customer-estimate range, ticket thresholds, the session-hours point threshold and goal, renewal warning period, and whether customer portfolios start expanded. Settings are saved for the current browser account.
- By default, per-member quarterly workload is customer ticket points + temperature points + session-hours points. Ticket counts of 1–9 are 1 point, 10–19 are 2, 20–30 are 3, and above 30 are 4. Each customer adds its temperature score; members add 1 session-hours point when the quarter exceeds 50 hours. Each member has 10 capacity points by default.
- Customers without imported or manually entered tickets start with zero ticket workload points. Session hours come from CSV or manual entry; the 0–100 bar marks the configurable goal, and customer ticket counts are shown by month.
- Ticket CSV rows add one ticket each to the unique existing customer with a best `Account Name` match of at least 50%. Add a `Date`, `Created Date`, `Opened Date`, or `Month` column to populate the monthly ticket chart; manual entry accepts multiple counts for months in the selected quarter.
- The map shows only team members, pinned in their state with their dashboard capacity avatar and available percentage. Close it or click outside to return.
- Starter locations are Amanda (Florida), Julie (North Carolina), Misti (Washington), Sam (Oregon), and Nathan (New York). New team members must provide a state and choose from Eastern, Central, Mountain, Pacific, Alaska, and Hawaii timezones, in that order.
- Customer creation accepts an optional image upload (up to 2 MB) and renewal date. An upcoming renewal is highlighted from today through 89 days ahead; past dates are not flagged. Each assigned customer has a Salesforce sign-in action; set `VITE_SALESFORCE_SSO_URL` to your organization's HTTPS SSO landing URL for direct access.
- Reports can cover the full team, one member, or several separate member reports. Email drafts default to the signed-in address; report HTML can be saved to the connected drive. Formatted emails include timezone capacity and flagged-customer notes.
- When optional login is enabled, sessions expire after eight hours. Passwords and drive tokens are not stored by the app. Member timezones come from their selection, falling back to their state for older records.
- Customer and member lists open from the summary totals and allow editing or deletion. Delete actions require typing `delete`.
- Each member card has a named Customer Portfolio and Active Customer Engagements header with its alignment control. Customer lists start collapsed and can be expanded independently; report images include their customer details. Customer cards have protected delete and recycle-style move actions in the upper-right corner; the customer directory marks flagged names in red.
- Report a Problem opens a new issue in the project's GitHub repository and requires internet access and any applicable GitHub sign-in or repository permissions.

## Optional secure access

Authentication is disabled by default. To enable it, set `VITE_AUTH_ENABLED=true` as well as the Supabase variables below.

1. Create a Supabase project and enable email/password authentication.
2. In Supabase, enable Google and Azure OAuth providers and configure their OAuth client credentials. Configure Google Drive with the `drive.file` scope and Microsoft Graph with `Files.ReadWrite.AppFolder` and `User.Read` delegated scopes.
3. Copy `.env.example` to `.env.local` and set `VITE_SUPABASE_URL` and `VITE_SUPABASE_ANON_KEY`. Add the deployed app URL to Supabase's allowed redirect URLs and set the same environment variables in the hosting provider.
4. Run `npm run dev`. New users choose a drive and authorize it before entering the dashboard. Email confirmation may be required by the Supabase project settings.

Google Drive reports are created in the user's Drive. OneDrive reports are saved in the app folder. Customer/team records remain in browser storage, separated by signed-in account; they are not automatically uploaded to the drive.

## Feature Demos

**Theme and planning settings**

![Changing dashboard theme and planning rules](public/demo-settings.gif)

**Customer portfolios**

![Expanding customer portfolios and flagging a customer](public/demo-portfolios.gif)

**Monthly ticket entry**

![Adding ticket counts for multiple months](public/demo-tickets.gif)

**Offline reporting**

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

Build the app and deploy the contents of `dist/` at the root of an HTTPS origin on a static web host. The site must serve the generated manifest, service worker, and assets; users must visit it online once before using it offline. Configure `VITE_SALESFORCE_SSO_URL` and any optional authentication variables at build time as needed. Localhost is suitable for testing but is not a distributable deployment.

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