# Team Capacity Planner

A browser-based quarterly planner for reviewing team workload and customer ownership. It includes a starter roster of Amanda, Julie, Misti, Sam, and Darrell, with six sample customer accounts.

## What it does

- View team capacity, assigned customers, and workload for the selected quarter.
- Edit each person's session hours for the selected quarter and each customer's quarterly ticket count.
- Track customer temperature on a 1–10 vertical scale, from cool blue to hot red.
- Align customers permanently or assign temporary coverage for another team member.
- Import customer ticket data or team session hours from separate CSV files.
- Add team members and customer accounts from the roster and portfolio panels near the import controls.
- Save changes in the current browser using local storage.

Workload is calculated as ticket points plus temperature points. Ticket counts below 10 are worth 1 point, 10–19 are worth 2, 20–30 are worth 3, and more than 30 are worth 4. A member's planning capacity is 10 points. The capacity indicator is capped visually at 100%; available capacity cannot fall below 0%.

## CSV import

Customer ticket CSV files must include `customer` and `tickets` columns. The optional `quarter` column selects the period for a row; if omitted, the currently selected quarter is used. The optional `image` column supplies a customer image URL.

```csv
customer,tickets,quarter,image
Bank,12,2026-Q4,https://example.com/bank.jpg
Hospital,7,2026-Q4,
```

Rows update matching customer accounts by name, or create a new account assigned to the first team member. Ticket counts are stored by quarter.

Session-hour CSV files must include `member` and `hours` columns. The optional `quarter` column selects the period; if omitted, the selected quarter is used. `team member` or `name` can be used instead of `member`, and `session hours` can be used instead of `hours`. Member names are matched case-insensitively against the roster. Invalid rows and rows for unknown members are skipped and reported.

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
