# Changelog

Changes are grouped by date and commit because the project has no tagged releases. Entries describe the application at that point in its history; later entries may replace earlier behavior.

## Unreleased

- Darkened the default background, made team member cards stationary with distinct borders, and added dashboard Edit buttons for members and customers (delete now lives only in the directories).
- Added multi-member customer alignment, Expired and Undetermined renewal notices, customer photos in the directory, optional employee status, and snapshot import adaptation.
- Expanded the changelog into a complete, commit-by-commit development history.

## 2026-11-12

### `4bfb9e4` - Project changelog

- Added the initial dated changelog and linked it from the README.

### `e93fcfe` - Settings and offline installation

- Added dashboard settings for accent and background colors, capacity points, ticket thresholds, session-hours rules and goals, renewal warnings, customer-estimate assumptions, and default portfolio expansion.
- Added a Report a Problem link to the repository's GitHub issue form.
- Made the dashboard an installable progressive web app with a service worker, install icons, locally bundled fonts, and an offline planning core.
- Added offline indicators and handling for network-dependent maps, Salesforce sign-in, GitHub issues, authentication, and cloud-drive actions.
- Added browser tests for settings, planning calculations, offline CSV imports, and report generation; replaced README screenshots with four animated feature demos.
- Documented HTTPS deployment, browser-local data storage, offline limitations, and the absence of built-in payments or licensing.

### `a7a4fe4` - Collapsible portfolios

- Collapsed each member's customer portfolio by default and added independent, keyboard-accessible expand and collapse controls.
- Kept customer details in generated report images by temporarily expanding the relevant portfolios during capture.

### `98cb5c5` - Portfolio labels and Salesforce actions

- Moved the customer portfolio and alignment header into each member's shared top section.
- Changed the portfolio label to include the member's name and shortened the engagement heading.
- Displayed the Salesforce sign-in action under every assigned customer's name.

### `d9173ea` - Salesforce and member overview

- Added Salesforce sign-in links beside approaching-renewal notices, with an optional organization-specific HTTPS SSO URL.
- Combined member details, capacity used, and quarterly session hours into one stylized overview.
- Removed the custom dashboard-icon upload control and enlarged the fixed workload icon.

### `d172ffe` - Capacity and session meter styling

- Restyled the capacity-used and session-hours sections with consistent spacing, value labels, and dividers.
- Adjusted the session goal label to avoid overlap on narrow screens while retaining the goal marker and tooltip.

### `e91585a` - Member header styling

- Restyled member card headers to match the customer portfolio section while preserving availability, avatar fill, location, customer count, and protected deletion.

### `19bd5f4` - Directory editing and monthly ticket entries

- Added customer and team-member edit actions beside delete actions in the dashboard directories.
- Preserved existing assignments, ticket history, session hours, and other fields when editing records; retained edited starter names after reload.
- Changed manual ticket entry to start without a preselected member or customer and accept multiple counts for months in the selected quarter.
- Replaced the default dashboard mark with a team-workload icon and unified the portfolio heading with its alignment control.

### `882145b` - Customer details and renewal tracking

- Added an optional renewal date and a warning for renewals from the current day through 89 days ahead.
- Added customer counts beside member names in the team directory and moved the optional customer photo upload beside the name field.
- Made the alignment control more prominent and preserved zero ticket workload when aligning a customer with no tickets.

## 2026-11-10

### `5a7580f` - Zero-ticket defaults and dashboard icon upload

- Set new and starter customers to zero ticket workload when no ticket data is supplied.
- Replaced the global timezone picker with ordered U.S. timezone choices from Eastern through Hawaii.
- Added a browser-saved, center-cropped custom dashboard icon upload; this control was removed in `d9173ea`.

### `b40cca0` - Workload calculation clarification

- Made the member workload formula explicit: customer ticket points plus customer temperature points plus the session-hours point.
- Documented ticket-point boundaries and the default session-hours threshold.

### `16b83c0` - Monthly ticket charts

- Replaced the quarterly ticket scale with a monthly bar chart, using matching customer CSV rows with dates or months.
- Preserved quarterly totals for manual entries and rows without usable monthly dates.
- Added each member's available-capacity percentage to the team directory and named engagement headings for each member.
- Updated the dashboard mark and added directory and ticket-chart documentation images.

### `0f90a9d` - Alignment Hub branding

- Renamed the dashboard to Alignment Hub and updated its description and browser metadata.
- Changed the capacity-used fill to a green-to-red gradient, thickened the customer temperature track, and changed the customer move icon to a loop.
- Removed login screenshots from the README and refreshed the remaining dashboard and report screenshots.

### `0ad329d` - Member map and customer cards

- Removed customer map markers and timezone-capacity overlays, retaining member state markers with avatar fills and availability percentages.
- Restyled the capacity-used and ticket scales, enlarged the temperature track, and organized customer engagements with their alignment control.
- Added the flagged-customer indicator to the customer directory and changed the move action to a recycle-style icon.

### `04578df` - Customer moves and state-based map

- Added state selection for team members and used state locations for map markers and timezones.
- Refined customer move and protected-delete controls, customer image uploads, session-hours meters, and the map presentation.
- Updated starter locations and the map and dashboard documentation.

### `26cc376` - Optional authentication by default

- Disabled login by default; enabling it now requires `VITE_AUTH_ENABLED=true` and the Supabase configuration.
- Preserved browser-local dashboard data and the optional authenticated, drive-backed report workflow.

### `d80c673` - Secure access and drive-backed reports

- Added Supabase email/password authentication, account creation, and an eight-hour session limit.
- Added Google and Microsoft OAuth drive connections and report saving to Google Drive or OneDrive.
- Separated browser-local dashboard records by signed-in account and documented required provider configuration.

### `fe02156` - Scoped reports and map details

- Added report scope choices for the full team, a single member, or several separate member reports.
- Added formatted email previews, individual report downloads and drafts, timezone capacity summaries and map overlays, and flagged-customer notes.
- Added optional customer image upload with initials fallback and documented manual-entry workflows.

### `fe431f9` - Capacity dashboard and global map

- Refined the capacity forecast, session-hours meter, customer temperature controls, and dashboard layout.
- Added a global map for team and customer locations; its markers and overlays were simplified in `0ad329d`.
- Updated the starter roster, manual ticket-count entry, and dashboard documentation.

### `98d60a5` - Reporting and protected actions

- Added team and customer directories, red customer flags, and protected deletion requiring the word `delete`.
- Added an email-ready HTML report with a team screenshot, member images, and written updates.
- Added manual ticket and session-hour entry, capacity estimates, modal roster and customer forms, and action feedback.

### `9959ee0` - Support programs and CSV workflows

- Added the five customer programs and support-designation checklists for customer alignment.
- Added backup-coverage timezone selection and searchable timezone choices for team members.
- Changed ticket import to count matching `Account Name` rows against a unique existing customer, skipping ambiguous or below-threshold matches.
- Summed session-hour CSV rows per member and quarter, capped displayed hours at 100, and made the hours scale read-only.

### `2bf3a03` - Measurement controls

- Added available-capacity percentages above member avatars, with color thresholds for low availability.
- Added a 0-100 session-hours scale with an 80-hour goal marker and a 0-30+ ticket scale.
- Changed customer temperature to a horizontal cool-to-hot scale and removed the image URL editor from customer panels.

### `dedb13e` - Session hours and coverage alignment

- Added quarterly session-hour records and a separate session-hours CSV import.
- Added permanent customer alignment and temporary coverage for another team member, with a confirmation prompt.
- Added roster and customer-management panels and persisted their changes in browser storage.

### `a1ed5f0` - Quarterly planner enhancements

- Refined the quarterly dashboard, customer ownership, local persistence, temperature control, and ticket-point calculation.
- Added a five-person starter roster with varied roles and six sample customers, along with planner documentation and static deployment instructions.

### `a7aad31` - Initial quarterly capacity planner

- Expanded the original weekly view into a quarterly planner with members, customers, ticket counts, temperatures, and capacity calculations.
- Added browser-local persistence, customer reassignment, member and customer creation, and an initial `customer`/`tickets` CSV import format.

## 2026-11-07

### `e6bfbbc` - Repository access check

- Recorded a Git access check in the repository documentation.

### `ff6fb7d` - README conflict resolution

- Resolved the README merge conflict between the initial repository histories.

### `9edcdaa` - Repository setup update

- Added the `Team-Capacity-Planner` repository entry.

### `8d81b66` - Repository initialization

- Added the initial repository README.

### `7b87a50` - Initial app

- Added the initial React, TypeScript, and Vite application: a weekly team-capacity overview with sample people, planned hours, and availability status.
- Added the starter styles, configuration, and development documentation.