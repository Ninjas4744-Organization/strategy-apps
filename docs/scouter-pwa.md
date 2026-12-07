# Ninja Scouter PWA

The PWA is an installable, offline-first **scouting client** from the same Expo app as iOS and Android. It is a fallback if native distribution is delayed, and uses the same Firebase project (when configured for that project) and report format as the native app.

## Export and preview

From the repository root:

```sh
cd apps/scouter
bun run export-web
bun run serve-web
```

The export creates `dist/` containing the Expo SPA, app manifest, Ninja Scouter icons and a versioned service worker. Use the production Firebase client environment variables for the real deployment, or the emulator variables for isolated tests. Never expose private server credentials in the browser bundle.

The preview listens on `http://127.0.0.1:8080`. Loopback is a secure context for local development; a LAN HTTP address is not. A device on Android can access the preview and local Firebase emulators over USB via ADB reverse. On a physical iPhone, use a trusted HTTPS staging URL rather than installing an untrusted certificate.

## Production hosting and GitHub deployments

Production origin: **https://scouting.davinci4744.com**. The dedicated
`davinci4744-scouter` Worker is configured in `apps/scouter/wrangler.toml`.
It serves the Expo SPA as static assets, with routing for dynamic Expo Router
links and no redirect for `/index.html` (the offline worker precaches this exact
file). The existing Firebase project, `scouting-app-3e18a`, remains the backend;
the separate Nexus notifier Worker is unchanged.

The `.github/workflows/scouter-pwa.yml` workflow runs on Scouter-related changes
to `master` and can also be manually dispatched from `master`. It installs the
locked workspace dependencies, runs `scouter:check`, exports the app with a fresh
Metro cache, verifies the embedded Firebase project/web client configuration,
deploys only the Scouter Worker, and checks the live service worker, deep-link
routing, event lookup authorization and all precached asset hashes.

The GitHub environment is named `scouter-production` and allows only the
`master` branch. Store the following **environment secrets** (not in Git):

- `CLOUDFLARE_ACCOUNT_ID` and a scoped `CLOUDFLARE_API_TOKEN` with Workers deployment permissions.
- `EXPO_PUBLIC_FIREBASE_API_KEY`, `EXPO_PUBLIC_FIREBASE_AUTH_DOMAIN`,
  `EXPO_PUBLIC_FIREBASE_PROJECT_ID`, `EXPO_PUBLIC_FIREBASE_STORAGE_BUCKET`,
  `EXPO_PUBLIC_FIREBASE_MESSAGING_SENDER_ID`, `EXPO_PUBLIC_FIREBASE_APP_ID`,
  and optional `EXPO_PUBLIC_FIREBASE_MEASUREMENT_ID` from the existing web app's public client config.

**Do not add a TBA API key or a Firebase service account to GitHub build
variables.** The Worker receives `TBA_API_KEY` and `FIREBASE_WEB_API_KEY` as
Cloudflare runtime secrets; subsequent deployments preserve them. It accepts
only the event listing and team-key lookup routes, checks the Firebase session
and app-admin role, rate-limits lookups and forwards the TBA key only to the
Blue Alliance. TBA lookups require internet access. New native builds also use
this endpoint; rotate any old client-bundled TBA credential after migrating
installed native clients.

### Manual deployment / recovery

From the root, run `bun run scouter:check`. From `apps/scouter`, supply the
authorized Firebase **public client variables**, then:

```sh
bun run export-web:production
npx --yes wrangler@4.165.0 deploy --config wrangler.toml --strict
bun run verify-web:deployment
```

The production exporter fails closed on missing configuration, the emulator
flag or the wrong project. It clears the bundler cache and checks the actual
export, so a previous demo/emulator build cannot be uploaded accidentally.
The Worker keeps the same HTTPS hostname. Avoid zone-level cache rules or
transformations that change app-shell bytes or prevent `/sw.js` from
revalidating. No Firebase rules or data are deployed by this workflow.

The prior `firebase.pwa.json` remains an optional hosting configuration;
do not deploy it to the production hostname. If testing locally with
`serve-web`, TBA lookups are disabled in the emulator and production TBA
lookups require the online Worker and an authorized app-admin session.

## Scout setup (while connected)

1. Visit the HTTPS link. On iOS, use Safari's Share → Add to Home Screen → Open as Web App. On Android, use Chrome's install option.
2. **Open the installed app and sign in there**. Safari and its installed app may have separate storage.
3. Wait for **Offline app ready** and open the competition event. Wait for **Ready for offline scouting**. The latter means the app shell, profile, event/access, schedule and assignments have been persisted.
4. Open Offline storage details and Prepare offline storage to request persistent browser storage where supported. A browser can still remove data; avoid private browsing, clearing site data, uninstalling, or rapidly switching among multiple tabs/installed copies.
5. Turn off the connection, reopen the installed app, enter and submit a test report, reconnect and verify the pending-report count clears and the report is in the test event.

## Offline behavior

- **Try our app** opens an account-free demo with a bundled synthetic REBUILT event, matches, scouters, sample analytics and pit data. Both the admin and scouter views work without Firebase access. Demo edits and submissions stay in memory for the current session; reopening after a cold reload starts with the sample data again. No demo accounts or reports are created in Firebase.

- The service worker precaches the application shell, JavaScript, fonts, images, manifest and icons; a deep link or cold start can load the SPA without reaching the website.
- Firebase/auth and live API requests are never cached by the service worker. The data layer persists confirmed profile, event, schedule and assignments snapshots for the signed-in scout, plus unfinished match/pit drafts in account-scoped storage.
- Both qualification/practice and pit reports can be started and submitted without a connection after the setup above. They are saved locally first and retried automatically when the app is open/foregrounded and connectivity returns. The queue is idempotent; supported browsers coordinate writes and upload runs across tabs using Web Locks.
- On restart, resume drafts from the event page, or reload the existing form route. The Pending reports panel lists queued reports and offers retry and an export via Copy reports for recovery.
- A newly downloaded PWA version waits for old app windows to close (no forced reload during a match). Failed/incomplete installs cannot replace a previous working service worker. Apply updates between matches, with connectivity.
- Offline mode is not offline registration or first sign-in. Live event updates, remote admin mutations, TBA/Nexus services and native push notifications require connectivity; web push for queue alerts is not implemented. Keep the app open at breaks until pending reports have synchronized.

## Scouting assignments and availability

Event administrators can open **Active scouters** to mark which members of their
own team are available for that event. The assignment draw uses only available
scouters, balances workloads and leaves existing assignments in place. A preview
shows new assignments and any robots left uncovered before saving.

**Export / share** exports saved assignments as PDF, text or CSV. The PDF includes
tables by match and by scouter, repeated headers and page numbers. Its bundled
Hebrew font is included in the offline app shell.

The installed native runtime `0.6` does not include ExpoSharing. Updates detect
that capability before loading the module: iOS uses its built-in file share
sheet, while older Android builds offer **Export from website**. Direct native
file sharing on Android becomes available in a new build containing ExpoSharing.
Publishing an OTA update alone does not add that native capability.

## Verification

See [competition readiness](scouter-competition-readiness.md).

```sh
bun run scouter:check
```

PWA-specific regression tests verify deterministic versioning, install metadata, integrity-checked atomic cache installs, deep-route and scoped-font offline loading, and network-only treatment of API/writes. Draft and queue tests include cross-window locks, pit recovery and stable submission IDs.

### Mobile device results (December 4, 2026)

All testing used a separate local Firebase project with synthetic reports. No live data or production hosting was changed.

| Device | Verified |
| --- | --- |
| iPhone 17 simulator, iOS 26.5 | Installed from Safari as a standalone home-screen app; loaded the shell and data cache; force-closed and cold-launched with web host, auth and Firestore unavailable. Recovered Team 2630's unfinished pit report (capacity 43), submitted it offline, and force-closed/reopened again with the saved report still visible. After reconnect, capacity 43 was present in Firestore. |
| Physical Pixel 7, Android Chrome | Chrome recognized the manifest with zero installability errors. Signed in and prepared the competition event; reloaded a deep match route with browser networking disabled and the local services unavailable; restored autonomous fuel batch (75%, one miss, 10 passed), entered a second 50% batch, walked all seven pages, set Level 2 traversal and submitted practice 17. A second offline reload retained the pending report and reconnect uploaded all exact observations. |
| Updated PWA, both platforms | Verified a new worker waited while the old app was open, then activated after leaving/reopening. The corrected iOS build rendered its fonts/icons even when the web server was unavailable. Started a new qualification report (Team 1574, match 18, Level 1) offline on Pixel and a new pit report (Team 1943, capacity 54) offline inside the iOS home-screen app; both queued and subsequently synchronized to the local Firestore emulator. |

The Pixel's network radios and power state were not changed; only its isolated test browser tab was set offline, then restored. The connected iPhone 14 Pro was not modified: its browser would need a trusted HTTPS staging URL analogous to the eventual production link for a physical PWA test. The actual iOS home-screen workflow was exercised in the dedicated simulator.
