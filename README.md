# Team Capacity Planner

Quarterly dashboard for team capacity, customer workload, support coverage, and reports. Data is saved in this browser's local storage.

## Dashboard

- Available points and percentage appear in the banner. The customer estimate assumes 3–6 workload points per customer.
- Member workload is ticket points + temperature + 1 point when quarterly session hours exceed 50. Each member has 10 capacity points.
- Session hours come from CSV or manual entry. The 0–100 bar is read-only and marks the 80-hour KPI.
- Ticket CSV rows add one ticket each to the unique existing customer with a best `Account Name` match of at least 50%. Manual entry accepts a ticket count.
- The map labels available points and percentage for each member timezone; customer pins use their owner's or backup timezone. Close it or click outside to return.
- Customer creation accepts an optional image upload (up to 2 MB) and falls back to initials.
- Reports can cover the full team, one member, or several separate member reports. Each selected member report can be downloaded or opened as an email draft; the team report also includes the consolidated screenshot. Formatted emails include timezone capacity and flagged-customer notes.
- Customer and member lists open from the summary totals. Delete actions require typing `delete`.

## Screenshots

![Dashboard overview](public/planner-overview.png)

![Available capacity percentage, map button, summary totals, and action buttons](public/capacity-forecast.png)

![Global map with timezone capacity labels](public/global-map.png)

![Session-hours scale with the 80-hour KPI](public/session-hours-scale.png)

![Manual ticket count entry](public/manual-ticket-entry.png)

![Manual session-hour entry](public/manual-session-hours.png)

![Customer image upload and initials fallback](public/customer-image-upload.png)

![Customer marked with a bright red flag](public/flagged-customer.png)

![Report scope selection](public/report-scope-options.png)

![Formatted email report preview](public/email-report-preview.png)

![Separate reports for selected team members](public/several-reports.png)

## CSV formats

Ticket CSV requires `Account Name`; each non-empty row adds one ticket. Optional `Quarter` defaults to the selected quarter.

```csv
Account Name,Quarter
Bank,2026-Q4
Hospital,2026-Q4
```

Session-hour CSV requires `Member` and `Hours`. Rows for the same member and quarter are summed, then capped at 100. Optional `Quarter` defaults to the selected quarter.

```csv
Member,Hours,Quarter
Amanda,36,2026-Q4
Amanda,24,2026-Q4
```

## Run locally

```sh
npm install
npm run dev
npm run build
```