**Please DO NOT upload snapshots to this repo. Store them securely on your device or company trusted file storage option.**

# Alignment Hub

Alignment Hub is a local capacity planner. The installed browser app works with Wi-Fi on or off and stores dashboard data locally in a passphrase-protected vault.

![Dashboard showing six fictional team members and their customer portfolios](docs/screenshots/desktop-dashboard.png)

## Install Alignment Hub

![Browser app installation page](docs/screenshots/install-page.png)

The install button is shown here with a simulated browser prompt; its availability varies by browser.

1. Visit [alignmenthub.app](https://alignmenthub.app) while online and wait for **Offline files are ready on this device**.
2. Select **Install browser app** if shown. Otherwise use the browser's install menu; on macOS Safari, choose **File → Add to Dock**. Availability varies by browser and version.
3. Open the installed app and create an app passphrase of at least 12 characters. Select **Show passphrase** if you need to check what you typed; make sure no one else can see your screen. The dashboard works with Wi-Fi on or off. Wait for saving to finish before closing it and export an encrypted snapshot as a backup.

![Browser vault setup screen](docs/screenshots/browser-vault.png)

Vault setup shown with installed mode simulated in a browser.

The app can only be open in one window at a time. Its data is separate from other browsers and devices, so use a snapshot to move or share it. Clearing browser site data or uninstalling may remove the vault. If you forget your app passphrase, the vault cannot be recovered without a separate snapshot.

## Share or restore a snapshot

1. Select **Share snapshot → Export**, then choose a full snapshot, customer data only, or team member data only. Choose **Generate unique passphrase**, or enter a strong, unique passphrase twice, then download the file.
2. Send the snapshot to the recipient and the passphrase through a separate trusted channel. Confirm the sender's identity separately; sharing a password does not prove who created a snapshot.
3. The recipient selects **Share snapshot → Import**, chooses the file, and enters its passphrase. A full snapshot replaces the current profile after confirmation. For a customer-only or team-member-only snapshot, choose **Replace** or **Merge**.

Full snapshots include members, customers and their notes, images, planning settings, the selected quarter, and expanded or collapsed portfolios. Customer-only snapshots include customer records, notes, and assignment IDs, but no member details; member-only snapshots include member records, but no customers or customer notes. Partial snapshots do not change settings or the dashboard view. They require a version of the app that supports partial snapshots; older full snapshots still work. Snapshots do not include open dialogs or unsaved form entries. Imported files are limited to 32 MiB.

For a partial import, **Replace** replaces the selected record type; **Merge** updates records with matching IDs, adds new records, and retains other records. Either option may unassign customers or clear temporary coverage links if the referenced team member is missing; the app warns before making those changes. Export a full backup before importing.

![Exporting an encrypted snapshot](docs/screenshots/encrypted-snapshot.png)

## Privacy and backups

- Use a trusted device and browser, protect your device account, and keep encrypted snapshot backups. Data is accessible while the app is unlocked.
- The app stores planning data locally and does not send passphrases to a server. App files and updates can be fetched from the website; external links and email drafts open in other apps.
- Reports, email drafts, copied notes, screenshots, and exported text files can contain unencrypted data. Share and store them carefully.
- If you used an older browser version, its unencrypted data is copied into the vault but **not deleted**. Verify your data and export a snapshot before addressing the old copy. Do not clear all site data, which can also delete the vault.

## Dashboard

- View team capacity, customer workload, session hours, renewal warnings, and an offline U.S. map based on [U.S. Census geography from us-atlas](https://github.com/topojson/us-atlas).
- Adjust colors, capacity points, ticket thresholds, session goals, renewal warnings, and portfolio defaults in **Settings**.
- Add or edit members and customers, flag customers, manage alignments, and import ticket or session-hour CSV files.
- Add optional HTTPS Slack channel and Salesforce URLs when creating or editing a customer. Their shortcuts appear side by side with **Notes** on the customer's dashboard card. You can edit or remove the URLs later. Opening them requires internet and the appropriate account permissions. These URLs are included in full and customer-only snapshots.
- Use **Edit** beside a team member's session hours or a customer's ticket chart to correct the selected quarter's values or reset them to zero. Changing a monthly ticket count automatically updates the quarter total while preserving tickets without a month. The monthly counts cannot exceed the total. Confirm a reset before it takes effect; other quarters are unchanged. Manual entries and imports are combined, so edits and resets affect both.
- Add dated customer notes using **Notes** on a customer card or in the customer directory, including for unassigned customers. View, edit, delete, or copy individual notes, copy all notes for a customer, and export one customer's notes or all customer notes as text. Save a draft before copying or exporting it.
- Team member cards keep their position once added (new members join the end of the board), have a distinct accent border, and include an **Edit** button. Customer cards also have an **Edit** button. Deleting team members or customers is only available from the team and customer directories.
- A customer can be aligned with multiple team members; it counts toward each member's workload. Customers with no renewal date show a grey **Undetermined** notice, and past renewal dates show a red **Expired** notice.
- Team members have an optional **Employee Status** (Active or Inactive) shown beside their name. The customer directory shows each customer's photo (or initials) beside their name.
- Imported snapshots are adapted to these features: aligned members that no longer exist are dropped, and older snapshots without statuses or multiple alignments remain valid. The default background color is darker; saved custom colors are unchanged.
- Generate and download HTML reports locally or open an email draft. Cloud-drive saving and online sign-in are disabled.

Notes are stored in the encrypted vault and included in full and customer-only encrypted snapshots. Copied notes and exported `.txt` files are **not encrypted**; protect and share them carefully.

On-call automatically reserves 1% of every member's total capacity each quarter. When adding or editing a team member, select any additional responsibilities. Backline, peer backup, and team lead apply across quarters until changed; special project or working group participation applies only to the selected planning quarter. Each selection reserves another 1% of total capacity and is included in workload, available capacity, and reports. Older snapshots without responsibilities remain valid, but older app versions do not include these reservations in their calculations.

### How member capacity is calculated

For the selected quarter, the app adds up each member's workload:

1. **Customer tickets:** For each assigned customer, the default is 0 points for 0 tickets, 1 for 1–9, 2 for 10–19, 3 for 20–29, 4 for 30–39, and 5 for 40 or more.
2. **Customer temperature:** Add each assigned customer's temperature (1–5 points).
3. **Session hours:** Add 1 point if the member has more than 50 hours that quarter (or exceeds the threshold set in **Settings**). Add another point at 80 hours or more, regardless of the first threshold or session goal. This applies to existing dashboards too; older app versions calculate session workload differently.
4. **On-call and additional responsibilities:** Add 1% of total capacity for on-call, plus 1% for each selected responsibility.

Available capacity is total capacity minus workload, shown as a percentage rounded to the nearest whole number. It cannot fall below 0%. The default total is 25 points per member for new dashboards; existing saved capacity settings stay unchanged. Ticket thresholds, the session-hour threshold, and total capacity can be changed in **Settings**.

**Example:** With 25 total points, one customer with 12 tickets (2 points) and a temperature of 2 (2 points), 60 session hours (1 point), on-call (0.25 points), and two additional responsibilities (0.5 points), the workload is **5.75 points**. That leaves **19.25 points, or 77% available**.

Ticket points change workload calculations for existing dashboards. Previous default ticket cutoffs are updated to the new ranges; other saved cutoffs are retained, and the new 5-point cutoff is at least 40 tickets and above the 4-point cutoff. Older app versions use a different ticket scale, so update all installations before sharing snapshots between them.

New settings default to 1–4 points per estimated customer; existing saved settings are unchanged. Customer temperature uses a 1–5 scale. Existing 1–10 temperatures are converted once by dividing by two and rounding up at half points (for example, 5 becomes 3 and 10 becomes 5). This also applies when importing older snapshots. The converted values change workload calculations. Older app versions use the 1–10 scale, so update all installations before sharing snapshots between them.

Ticket CSV requires `Account Name`; each matching row adds one ticket. Optional `Date`, `Created Date`, `Opened Date`, or `Month` columns populate the monthly chart; optional `Quarter` selects the period.

```csv
Account Name,Date,Quarter
Example Retail,2026-10-04,2026-Q4
Example Retail,2026-11-18,2026-Q4
```

Session-hour CSV requires `Member` and `Hours`. Rows for a member and quarter are summed and capped at 100. Optional `Quarter` defaults to the selected quarter.

```csv
Member,Hours,Quarter
Maya Example,36,2026-Q4
Maya Example,24,2026-Q4
```

Screenshots use fictional data.
