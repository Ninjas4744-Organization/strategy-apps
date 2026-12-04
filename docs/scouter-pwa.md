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

## Hosting

Host the entire generated `dist/` directory on **HTTPS at the root of a stable origin** (for example, a dedicated scouting subdomain). Configure the SPA fallback for client-side routes to `/index.html`, and allow the browser to revalidate `/sw.js`, `/index.html`, and `/manifest.webmanifest`. Do not let a CDN modify or minify the generated asset bytes: the service worker verifies each file before installing the shell.

Firebase Hosting is one option. The separate `firebase.pwa.json` targets only the Scouter website, not the Firestore rules or any other website. When ready to deploy, bind the `scouter` hosting target to the intended Firebase Hosting site and deploy using that explicit config and project. This requires a site set up on the correct project; **no hosting deployment has been performed**.

```sh
# After choosing the actual Firebase project and Hosting site:
firebase target:apply hosting scouter YOUR_HOSTING_SITE_ID --project YOUR_FIREBASE_PROJECT
firebase deploy --config firebase.pwa.json --only hosting:scouter --project YOUR_FIREBASE_PROJECT
```

Do not use the isolated emulator export for production. Use a separate staging origin for testing before the event.

## Scout setup (while connected)

1. Visit the HTTPS link. On iOS, use Safari's Share → Add to Home Screen → Open as Web App. On Android, use Chrome's install option.
2. **Open the installed app and sign in there**. Safari and its installed app may have separate storage.
3. Wait for **Offline app ready** and open the competition event. Wait for **Ready for offline scouting**. The latter means the app shell, profile, event/access, schedule and assignments have been persisted.
4. Open Offline storage details and Prepare offline storage to request persistent browser storage where supported. A browser can still remove data; avoid private browsing, clearing site data, uninstalling, or rapidly switching among multiple tabs/installed copies.
5. Turn off the connection, reopen the installed app, enter and submit a test report, reconnect and verify the pending-report count clears and the report is in the test event.

## Offline behavior

- The service worker precaches the application shell, JavaScript, fonts, images, manifest and icons; a deep link or cold start can load the SPA without reaching the website.
- Firebase/auth and live API requests are never cached by the service worker. The data layer persists confirmed profile, event, schedule and assignments snapshots for the signed-in scout, plus unfinished match/pit drafts in account-scoped storage.
- Both qualification/practice and pit reports can be started and submitted without a connection after the setup above. They are saved locally first and retried automatically when the app is open/foregrounded and connectivity returns. The queue is idempotent; supported browsers coordinate writes and upload runs across tabs using Web Locks.
- On restart, resume drafts from the event page, or reload the existing form route. The Pending reports panel lists queued reports and offers retry and an export via Copy reports for recovery.
- A newly downloaded PWA version waits for old app windows to close (no forced reload during a match). Failed/incomplete installs cannot replace a previous working service worker. Apply updates between matches, with connectivity.
- Offline mode is not offline registration or first sign-in. Live event updates, remote admin mutations, TBA/Nexus services and native push notifications require connectivity; web push for queue alerts is not implemented. Keep the app open at breaks until pending reports have synchronized.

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
