# Team Capacity Planner

A browser-based quarterly planner for reviewing team workload and customer ownership. It includes a starter roster of Amanda, Julie, Misti, Sam, and Darrell, with six sample customer accounts.

## What it does

- View team capacity, assigned customers, and workload for the selected quarter.
- Set each person's session hours for the selected quarter on a 0–100 scale, with an 80-hour goal marker.
- Review each customer's total tickets on a 0–30+ scale and adjust customer temperature on a horizontal 1–10 scale, from cool blue to hot red.
- See available capacity above each team member avatar; values below 25% are red and values at or above 25% are green.
- Align customers permanently or assign temporary coverage for another team member.
- Import customer ticket data or team session hours from separate CSV files.
- Add team members and customer accounts from the roster and portfolio panels near the import controls.
- Save changes in the current browser using local storage.

Workload is calculated as ticket points plus temperature points. Ticket counts below 10 are worth 1 point, 10–19 are worth 2, 20–30 are worth 3, and more than 30 are worth 4. A member's planning capacity is 10 points. The capacity indicator is capped visually at 100%; available capacity cannot fall below 0%.

## Screenshots

The dashboard overview shows the session-hour goal, available-capacity bubbles, and customer controls. The customer image URL editor has been removed; existing account images remain visible.

![Team capacity dashboard overview](public/planner-overview.png)

Available capacity appears above each member bubble. Red indicates less than 25% available; green indicates 25% or more.

![Available capacity thresholds and member bubbles](public/availability-thresholds.png)

Session hours run from 0 to 100, with the 80-hour goal line called out on the scale.

![Session hours scale and 80-hour goal](public/session-hours-scale.png)

Customer temperature remains on the existing cool-blue to hot-red scale, now horizontal. Ticket volume runs from 0 to 30+, without an image URL editor in the customer panel.

![Horizontal customer temperature and ticket scales](public/customer-scales.png)

## CSV import

Customer ticket CSV files must include `customer` and `tickets` columns. The optional `quarter` column selects the period for a row; if omitted, the currently selected quarter is used. The optional `image` column supplies a customer image URL.

```csv
customer,tickets,quarter,image
Bank,12,2026-Q4,https://example.com/bank.jpg
Hospital,7,2026-Q4,
```

Rows update matching customer accounts by name, or create a new account assigned to the first team member. Ticket counts are stored by quarter.

Session-hour CSV files must include `member` and `hours` columns. The optional `quarter` column selects the period; if omitted, the selected quarter is used. `team member` or `name` can be used instead of `member`, and `session hours` can be used instead of `hours`. Member names are matched case-insensitively against the roster. Values above 100 are capped at 100; invalid rows and rows for unknown members are skipped and reported.

```csv
member,hours,quarter
Amanda,120,2026-Q4
Julie,96,2026-Q4
```

## Customer alignment

Choose a customer in a team member's **Align a Customer** menu to open a confirmation prompt. A permanent alignment moves the customer to that member. Temporary coverage also records which other team member the coverage is for. Confirming the prompt applies and saves the alignment; canceling leaves the current assignment unchanged.

## Run locally

Requirements: Node.js and npm.

```sh
npm install
npm run dev
```

To check a production build:

```sh
npm run build
npm run preview
```

The static production output is written to `dist/` and can be deployed to Vercel or another static hosting service. Imported data and edits remain in the browser where they were made; local storage is not shared across browsers or devices.
