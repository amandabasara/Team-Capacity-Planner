# Team Capacity Planner

A browser-based quarterly planner for tracking session hours, customer tickets, support designations, and team ownership. The starter roster includes Amanda, Julie, Misti, Sam, and Darrell, all with the title Designated Support Engineer.

## What it does

- View team capacity, assigned customers, and workload for the selected quarter.
- See available team points in the banner and an estimated range of new customers the team could support. The estimate assumes 3–6 workload points per customer and is based on the existing 10-point capacity per member.
- Import each person's quarterly session hours from CSV. The 0–100 scale is read-only and marks the 80-hour goal.
- Import ticket rows from CSV. Each matched row adds one ticket to one customer; matching uses the `Account Name` column and requires an unambiguous 50% or better name match.
- Add one or more ticket IDs manually for a selected member and customer; each unique ID counts as one ticket. Manual session hours add to the selected quarter and cap at 100.
- Review each customer's total opened tickets on a 0–30+ scale and adjust customer temperature on a horizontal 1–10 scale, from cool blue to hot red.
- See available capacity above each team member avatar; values below 25% are red and values at or above 25% are green.
- Search and select from a curated list of major business timezones when adding a team member.
- Assign customer programs and alignment support designations with multi-select checklists.
- Align customers permanently or provide temporary coverage for another team member. Backup Coverage also requires a timezone.
- Click team-member or customer totals to open their directories. Customer flags toggle a red follow-up marker.
- Add roster members and customers from modal forms; new members appear first in the board. Deletion requires entering `delete`; removing a member leaves their customers unassigned.
- Generate an email-ready HTML report with a full-team screenshot, an individual image for every member, and written per-member updates. The email draft opens with the report summary; download the HTML report and attach it to the message.
- Completed dashboard actions show a green confirmation toast.
- Use separate ticket and session-hour CSV import buttons; session hours use a stop-clock icon.
- Save changes in the current browser using local storage.

Workload is calculated as ticket points plus temperature points. Ticket counts below 10 are worth 1 point, 10–19 are worth 2, 20–30 are worth 3, and more than 30 are worth 4. A member's planning capacity is 10 points. The capacity indicator is capped visually at 100%; available capacity cannot fall below 0%.

## Screenshots

The dashboard overview shows the scale illustration, CSV import controls, member timezones, session-hour scales, and customer controls. Customer photos remain visible without an image URL editor.

![Team capacity dashboard overview](public/planner-overview.png)

Available capacity appears above each member bubble. Red indicates less than 25% available; green indicates 25% or more.

![Available capacity thresholds and member bubbles](public/availability-thresholds.png)

The roster and portfolio launch buttons open modal forms. The member form has a searchable business-timezone list; the customer form has a checklist for the five selectable programs.

![Searchable team timezone and customer program options](public/team-timezone-programs.png)

Session hours are CSV-controlled from 0 to 100, with the 80-hour goal line called out on the scale.

![Session hours scale and 80-hour goal](public/session-hours-scale.png)

Customer temperature keeps its cool-blue to hot-red colors on the wider horizontal scale. Ticket volume runs from 0 to 30+.

![Horizontal customer temperature and ticket scales](public/customer-scales.png)

The dashboard header also includes manual-entry and report controls, alongside the estimated customer capacity.

![Capacity forecast and manual dashboard actions](public/capacity-forecast.png)

## CSV import

Ticket CSV files must include an `Account Name` column. Each non-empty account row contributes exactly one ticket to a single dashboard customer. Names are normalized and compared with edit-distance similarity; exact names take priority, and contained account-name fragments receive a strong match score. Rows below 50% similarity or with tied best matches are skipped; they are never assigned to multiple customers. An optional `quarter` column selects the period; if omitted, the selected quarter is used.

```csv
Account Name,Quarter
Bank,2026-Q4
Bank - Downtown,2026-Q4
Hospital,2026-Q4
```

Ticket import only updates existing dashboard customers. Each matched row increments that customer's ticket total by one for the row's quarter.

Session-hour CSV files must include `member` and `hours` columns. The optional `quarter` column selects the period; if omitted, the selected quarter is used. `team member` or `name` can be used instead of `member`, and `session hours` can be used instead of `hours`. Member names are matched case-insensitively. Hours from multiple rows for the same member and quarter are summed, then capped at 100 for the scale. Invalid rows and rows for unknown members are skipped and reported.

```csv
member,hours,quarter
Amanda,120,2026-Q4
Julie,96,2026-Q4
```

## Customer programs and alignment

When adding a customer, check any applicable program: Legacy Gold SLA, Legacy Platinum SLA, Base SLO, Advanced SLO, and Platinum SLO.

Choose a customer in a team member's **Align a Customer** menu to open the confirmation prompt. Choose Permanent or Temporary Coverage, then select any applicable support designation: Legacy Designated Support Engineer (DSE), Advanced Support Focal (ASF), Platinum Support Experience Engineer (PSEE), or Backup Coverage. Temporary Coverage also asks which teammate is being covered. Selecting Backup Coverage requires a searchable global timezone. Confirming saves the alignment and selections; canceling leaves the assignment unchanged.

New team members must be assigned a timezone from the searchable global timezone list. The team role is set to Designated Support Engineer.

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
