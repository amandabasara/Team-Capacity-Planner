# Alignment Hub

Alignment Hub is a local capacity planner for macOS and Windows. The installed browser app and desktop app work with Wi-Fi on or off and store dashboard data locally in passphrase-protected vaults.

![Desktop dashboard with fictional team and customer data](docs/screenshots/desktop-dashboard.png)

## Install Alignment Hub

The desktop app works with Wi-Fi on or off. The free desktop downloads are unsigned and not notarized: operating systems may warn or block them, and they cannot verify the publisher. Only open files whose source you trust.

![Installation page with example desktop download links](docs/screenshots/install-page.png)

*Installation page shown with example links for demonstration; this does not indicate that releases are published.*

### macOS desktop

1. Visit [alignmenthub.app](https://alignmenthub.app) and select **Download for macOS**. The universal build supports Apple Silicon and Intel Macs.
2. Open the downloaded ZIP and drag **Alignment Hub** into **Applications**. Open it from Applications.
3. Create an app passphrase as described below. Keep Wi-Fi on or off as you prefer.

macOS may block this unsigned, unnotarized app. See [Apple's safety guidance](https://support.apple.com/en-us/102445); do not override a warning unless you are certain of the source and accept the risk.

### Windows desktop

1. Visit [alignmenthub.app](https://alignmenthub.app) and select **Download for Windows**. The portable ZIP targets 64-bit Windows.
2. Extract the entire ZIP to a folder, then open **Alignment Hub.exe** from that folder. Keep the other extracted files alongside it.
3. Create an app passphrase as described below. Keep Wi-Fi on or off as you prefer.

Windows may warn or block an unsigned app. The current Windows ZIP has not yet been tested on Windows; platform installation screens have not been captured.

### Installed browser app

1. Visit [alignmenthub.app](https://alignmenthub.app) while online and wait for **Offline files are ready on this device**.
2. Select **Install browser app** if shown. Otherwise use the browser's install menu; on macOS Safari, choose **File → Add to Dock**. Availability varies by browser and version.
3. Open the installed app and create an app passphrase of at least 12 characters. The dashboard works with Wi-Fi on or off. Wait for saving to finish before closing it and export an encrypted snapshot as a backup.

![Browser vault setup screen](docs/screenshots/browser-vault.png)

Vault setup shown with installed mode simulated in a browser.

The browser app requires HTTPS, local browser storage, Web Crypto, service workers, and Web Locks. It can only be open in one window at a time. Browser storage is separate from the desktop app and from other browsers and devices. Clearing site data or uninstalling can remove the vault. If the passphrase is forgotten, its contents cannot be recovered without a separate snapshot.

Existing installed icons may take time to refresh, depending on the browser and operating system. Do not clear site data or uninstall solely to refresh the icon; either can remove the vault.

### Set up the desktop vault

1. Create an app passphrase of at least 12 characters. Use a long, unique passphrase from a password manager.
2. Add team members and customers. The app unlocks using the same passphrase whenever its window is reopened or reloaded.
3. Export an encrypted snapshot as a backup. If you forget the app passphrase, the vault cannot be recovered; there is no password reset.

![Creating the encrypted desktop vault](docs/screenshots/desktop-vault.png)

The desktop app has no individual user accounts or automatic updates. Anyone with the app passphrase and access to the unlocked device can use the data. Check your trusted download source for security updates and install them manually.

To restore a snapshot after losing the vault passphrase, close the app and move `alignment-vault.json` from its app data folder to a safe backup location. Reopen the app, create a new vault, and import the snapshot. The restored data is only as recent as that snapshot; keep the old vault in case its passphrase is recovered.

## Share or restore a snapshot

1. Select **Share snapshot → Export**. Choose **Generate unique passphrase**, or enter a strong, unique passphrase twice, then download the file.
2. Send the snapshot to the recipient and the passphrase through a separate trusted channel. Confirm the sender's identity separately; sharing a password does not prove who created a snapshot.
3. The recipient selects **Share snapshot → Import**, chooses the file, and enters its passphrase. Import replaces their current data only after confirmation; export a backup first.

Snapshots include members, customers, images, planning settings, the selected quarter, and expanded or collapsed portfolios. They do not include open dialogs or unsaved form entries. Imported files are limited to 32 MiB.

![Exporting an encrypted snapshot](docs/screenshots/encrypted-snapshot.png)

## Security and privacy

- The desktop vault and snapshots use AES-256-GCM and PBKDF2-SHA-256 with 600,000 iterations and random salts and IVs. The app does not send passphrases to a server. Encryption protects stored files, not a compromised or unlocked device.
- The installed browser app uses an encrypted IndexedDB vault with the same algorithms and iteration count. Its content security policy blocks application network connections; app files and updates can still be fetched from the website, and external links and email drafts use other apps. Installed-mode detection is not a security boundary: anyone can inspect or change downloaded code, and a compromised browser or website can expose unlocked data. Use a trusted browser and device.
- Enable **FileVault** on macOS or **BitLocker/device encryption** on Windows, protect your operating-system account, and keep encrypted backups. Data is accessible in memory while the app is unlocked; reports, email drafts, screenshots, system swap, and backups may contain plaintext.
- The desktop renderer blocks HTTP, HTTPS, and WebSocket requests. External links open in the system browser; email drafts open in the configured mail app. Those programs may use the network and expose information you choose to share.
- Snapshots authenticate their contents against modification, but do not identify their sender. A recipient who knows the passphrase can create another valid snapshot. Share passphrases separately and verify the sender using a trusted channel.
- Older desktop versions stored data unencrypted. When a vault is first created, their data is copied into it **without deleting the old copy**. After verifying the vault and an encrypted backup, close the app and review the old `Local Storage/leveldb` directory under the app data folder (`~/Library/Application Support/team-capacity` on macOS or `%APPDATA%\team-capacity` on Windows). Removing that legacy directory does not guarantee secure erasure from disks, backups, or copies.
- When a browser vault is created, legacy browser datasets are copied into it **without deleting their unencrypted originals**. Verify each dataset and export an encrypted snapshot before addressing those originals. Do not clear all site data to remove the originals: that can also delete the encrypted vault and offline app.

## Migrate from the legacy PWA

Open the installed PWA online and allow it to update. Create a browser vault to copy existing local datasets, select the desired profile, export a snapshot, and import it into the desktop app. The browser and desktop apps have separate storage; multiple profiles must be exported separately. The original unencrypted data remains in browser storage until you address it separately.

## Dashboard

- View team capacity, customer workload, session hours, renewal warnings, and an offline U.S. map based on [U.S. Census geography from us-atlas](https://github.com/topojson/us-atlas).
- Adjust colors, capacity points, ticket thresholds, session goals, renewal warnings, and portfolio defaults in **Settings**.
- Add or edit members and customers, flag customers, manage alignments, and import ticket or session-hour CSV files.
- Generate and download HTML reports locally or open an email draft. Cloud-drive saving and online sign-in are disabled.

When adding or editing a team member, select any additional responsibilities. Backline, peer backup, and team lead apply across quarters until changed; special project or working group participation applies only to the selected planning quarter. Each selection reserves 1% of that member's total capacity and is included in workload, available capacity, and reports. Older snapshots without responsibilities remain valid, but older app versions do not include these reservations in their calculations.

### How member capacity is calculated

For the selected quarter, the app adds up each member's workload:

1. **Customer tickets:** For each assigned customer, the default is 0 points for 0 tickets, 1 for 1–9, 2 for 10–19, 3 for 20–30, and 4 for 31 or more.
2. **Customer temperature:** Add each assigned customer's temperature (1–5 points).
3. **Session hours:** Add 1 point if the member has more than 50 hours that quarter; otherwise add 0.
4. **Additional responsibilities:** Add 1% of the member's total capacity for each selected responsibility.

Available capacity is total capacity minus workload, shown as a percentage rounded to the nearest whole number. It cannot fall below 0%. The default total is 10 points per member; ticket thresholds, the session-hour threshold, and total capacity can be changed in **Settings**.

**Example:** With 10 total points, one customer with 12 tickets (2 points) and a temperature of 2 (2 points), 60 session hours (1 point), and two responsibilities (0.2 points), the workload is **5.2 points**. That leaves **4.8 points, or 48% available**.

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

## Build and publish

Use Node.js 22.12 or newer. `npm run desktop:dist` builds DMG/ZIP files on macOS or a Windows installer on Windows into `release/`. The manual **Build desktop applications** GitHub Actions workflow builds macOS universal and Windows x64 artifacts. It does not publish them.

### Publish free unsigned downloads

The local ZIP builds in `release/` are unsigned; the Windows build has not been tested on Windows. Test it on Windows before relying on it. Signing is strongly recommended for future releases. The [Hobby plan](https://vercel.com/docs/plans/hobby) is free for eligible personal, non-commercial use; [Blob limits](https://vercel.com/docs/vercel-blob/usage-and-pricing) include 1 GB storage and 10 GB transfer. Downloads may stop if limits are reached.

1. On Vercel, create a **public** Blob store connected to the website project. Upload only application archives, never snapshots or planning data: files in this store are publicly accessible by URL.
2. From a computer with the verified ZIP files, install the [Vercel CLI](https://vercel.com/docs/cli), sign in, link this directory to the website project and pull the project environment. Upload each versioned archive to the public store:

   ```sh
   vercel link
   vercel env pull
   vercel blob put "release/Alignment Hub-0.2.0-universal-mac.zip" --access public
   vercel blob put "release/Alignment Hub-0.2.0-win.zip" --access public
   ```

   The CLI's multipart upload is appropriate for large files. Copy each resulting public HTTPS URL; do not overwrite a previous version while it is still linked.
3. In the Vercel project's production environment, set `VITE_DESKTOP_MAC_URL` to the macOS ZIP URL and `VITE_DESKTOP_WINDOWS_URL` to the Windows ZIP URL. These are public build-time values, **not secrets**. `VITE_DESKTOP_DOWNLOAD_URL` optionally links to an additional HTTPS downloads page for backward compatibility. Set `VITE_SALESFORCE_SSO_URL` if needed. Redeploy the website so the values are baked into the static build.
4. Open the deployed site in a fresh browser session and verify both download links retrieve the expected archives. Install and launch them on macOS and Windows. For subsequent releases, repeat verification, upload versioned files, update the URLs, and redeploy; the app has no automatic updater.

### Optional signed releases

Obtain an Apple Developer ID Application certificate and notarization credentials and a Windows code-signing solution; costs and provider requirements apply. The workflow's `release-signing` environment expects the Apple secrets `MAC_CSC_LINK`, `MAC_CSC_KEY_PASSWORD`, `APPLE_ID`, `APPLE_APP_SPECIFIC_PASSWORD`, `APPLE_TEAM_ID`, plus file-based `WIN_CSC_LINK` and `WIN_CSC_KEY_PASSWORD`. Windows hardware or cloud signing requires workflow changes. Restrict signing environments and never commit credentials. See [electron-builder signing documentation](https://www.electron.build/docs/features/code-signing/).

If Cloudflare Access was previously enabled, review its policy before making installation public. Restrict obsolete deployments and review repository screenshots and history separately; publishing this revision does not remove previously accessible copies.

Dependabot is configured to propose weekly npm and GitHub Actions updates. The build workflow rejects high-severity audit findings. The build-only `tar` dependency is overridden to version 8 to address its previous high-severity advisories; recheck compatibility and remove the override when upstream dependencies support a fixed version. Moderate build-tool advisories may remain and should be reviewed.

## Development

```sh
npm ci
npm run build
npm run lint
npm run desktop
npx playwright install chromium
npm run test:e2e
```

The desktop integration test launches Electron and needs a graphical desktop session. The screenshots above use fictional data. See the [changelog](CHANGELOG.md) for previous changes.
