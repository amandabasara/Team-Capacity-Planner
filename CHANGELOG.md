# Changelog

Notable changes are grouped by date because the project has no tagged releases.

## Unreleased

## 2026-11-12

### Added

- Installable progressive web app with an offline planning core, locally bundled fonts, and an installable app icon.
- Dashboard settings for theme colors, capacity and ticket rules, session goals, renewal warnings, forecast assumptions, and portfolio defaults.
- Report a Problem link to the repository's issue form and offline notices for network-dependent services.
- Optional customer renewal dates, approaching-renewal notices, and configurable Salesforce sign-in links.
- Customer and team-member editing from their dashboard directories, including customer counts and availability in the team list.
- Manual ticket entries for multiple months within the selected quarter.
- Browser tests for planning settings, offline CSV imports, and report generation, plus four animated README demos.

### Changed

- Collapsed customer portfolios by default, with independent expand controls; report captures continue to include customer details.
- Unified each member's profile, capacity, session-hours meters, and customer portfolio controls into a cohesive top section.
- Updated dashboard branding and replaced the uploadable banner icon with a larger fixed workload icon.

## 2026-11-10

### Added

- Quarterly session hours, permanent and temporary customer alignment, support programs, and CSV import workflows.
- Customer ticket counts by month, manual ticket and session-hour entry, and per-customer workload calculations.
- Team and member reports, formatted email previews, protected deletion, customer moves, and flagged-customer indicators.
- Optional Supabase authentication and Google Drive or OneDrive report storage.
- State-based team map markers with availability percentages and team and customer directories.

### Changed

- Renamed the dashboard to Alignment Hub and refined member capacity, temperature, ticket, and session-hours displays.
- Made authentication opt-in and set customer ticket workload to zero when no tickets have been entered.
- Removed customer markers and timezone capacity overlays from the team map.

## 2026-11-07

### Added

- Initial team capacity planner application and repository documentation.