# Scouter competition readiness

Audit date: 2026-12-04. All database, browser, and native simulator testing used a disposable local Firebase emulator with synthetic accounts and reports. No live scouting data, live Firebase settings, or deployed app was changed.

## Reliability fixes

- Match and pit submissions are saved to device storage first. The form is not cleared if that save fails. A visible pending-report panel offers retry, details, and a copy for recovery. Uploads resume on reconnect, sign-in, foreground entry, and a periodic check.
- Queue storage operations and uploader runs are serialized independently; saving during an upload cannot erase another report. Existing queued reports are migrated with stable submission IDs. Uploads only belong to the original signed-in account.
- Firestore transactions atomically create match reports and their team record. Retries are idempotent; conflicts remain on the device for review, rather than silently overwriting or discarding reports. Newer pit edits are protected from older queued submissions.
- Profile, event list, event access, match schedule, and scouter assignments have account-scoped last-confirmed caches. The server still checks current access when a report uploads.
- Fixed REBUILT fuel batches being dropped when editing a later shift, traversal being excluded from scores, malformed defaults, negative fuel scores, and invalid empty-team averages. Added visible fuel-passing totals/correction controls and a missing-capacity warning.
- Added safeguards on leaving unsaved forms, repeat submission, incorrect route/account/team/match combinations, loading failures, and registration or event creation failures.
- Unfinished signed-in match reports autosave to device storage, survive an app restart, and can be resumed or discarded from the event page. One unfinished match per account/event prevents accidentally overwriting observations. The draft ID is reused for submission retries.
- Native scouting screens use a compact team/match/page header, smaller phase cards, accessible fuel batch controls, and a clear finish/edit/remove workflow. Improved form touch targets and keyboard handling; Android manual match dialogs scroll above the keypad. Removed native startup warnings caused by module cycles, deprecated safe-area views, and requesting production push tokens in Expo Go or the Firebase emulator.
- Admin report subscriptions retain the correct team when rankings update, preserve match metadata when loading pit data, and sort matches numerically.
- Firestore rules now protect existing user roles/team membership, completed match reports, and other users' profiles from ordinary client edits. Legacy client-side enrollment remains a separate security-design issue.

## Verification

Run from the monorepo root:

```sh
bun run scouter:check
```

This typechecks Scouter and both shared packages, runs ESLint, and executes 39 regression tests (zero failures), including the account-free demo and the PWA shell and offline storage tests.

Integration tests can run against **only an isolated local demo Firebase project** with the repository's Firestore rules:

```sh
GCLOUD_PROJECT=demo-scouter-audit \
FIRESTORE_EMULATOR_HOST=127.0.0.1:14744 \
FIREBASE_AUTH_EMULATOR_HOST=127.0.0.1:19099 \
bun tests/scouter-emulator.integration.ts
```

The test creates synthetic local users and an event, verifies normal enrollment, match/team transactions, stable retries, concurrent duplicate protection, practice isolation, inactive/closed-event handling, protection of existing reports and user profiles, and pit updates.

Observed during the browser walkthrough:
- Signed in as the seeded scouter and opened the 2026 schedule.
- Entered fuel batches across two shifts and navigated backward; earlier batches were retained.
- Walked all seven pages and submitted a qualification report. Verified the stored report in Firestore (including traversal level and autonomous climb).
- Submitted a synthetic pit report with browser network set to offline. The pending-report panel displayed one waiting report. Reconnection cleared the panel, and the emulator contained the submitted numeric capacity.
- Signed in as team admin and opened event rankings and Team 4744. The dashboard displayed 19 reports instead of the original 18; the team had four qualification reports.

Observed during native testing using Expo Go (SDK 56) against the isolated Firebase Auth/Firestore demo project:
- iPhone 17 (iOS 26.5) and Medium Phone Android emulator (API 37.1): signed in, loaded events and schedules, chose teams and match numbers, entered 75%/one-miss autonomous fuel batches, passed ten fuel, and recorded an autonomous climb.
- Force-stopped both apps mid-match, relaunched, opened the event, and resumed the saved observations. Walked all seven REBUILT pages on each platform, entered a second 50% fuel batch and selected Level 2 traversal. Also exercised iOS Save & exit, resume, and discard on a separate scheduled match draft; the recorded fuel passing total survived leaving the form.
- iOS qualification report (Team 4744, qualification 11) arrived in the local database with both batches, fuel passing, autonomous climb, and traversal intact.
- Android practice report (Team 1690, practice 12): disabled Wi-Fi and mobile data, submitted while disconnected, reopened the app and event while still offline, and observed the saved-report panel. Firestore did not contain the report. Re-enabled networking; the report uploaded automatically with all recorded observations and the panel cleared.
- Android pit report (Team 2630) stored a numeric hopper capacity of 42. iOS pit reports stored the trench capability toggle (Team 1574) and the exact numeric hopper capacity of 36 (Team 3339). The iOS keypad dismissed on dragging the pit form.
- Android team-admin dashboard showed 6 teams and exactly 19 qualification games (18 seeded + 1 submitted); practice data was excluded. Team 4744 showed 4 games and its detail screen rendered the corresponding metrics.

## Before using this build at the event

- [ ] Build/install the updated app on **both actual iOS and Android scouting devices**. The native walkthrough used Expo Go, not a signed release build; it does not replace physical device testing.
- [ ] Verify the production event, participating teams, practice/qualification schedules, scouter accounts, assignments, and event activation. Open the event once online on each device to populate its offline cache.
- [ ] On each device, disable its internet connection, complete a test report in a **test event**, close/reopen the app, reconnect, and confirm in the admin dashboard that exactly one report arrived. A report is durable after tapping Submit. Signed-in match and new pit forms also autosave unfinished observations (resume from the event page). Existing admin pit edits require loading the server report first.
- [ ] Verify the correct season/game scoring model and pit hopper capacities with the strategy lead. REBUILT fuel estimates depend on those capacities; they are not official match scores.
- [ ] Audit the remaining legacy registration-code flow: it needs server-side invite verification and migration of existing enrollment codes before the codes can be considered a security boundary. The local rule changes must be reviewed and deliberately deployed with the app; confirm registration and existing user roles against a staging environment first.
- [ ] Verify real The Blue Alliance/Nexus data and push notifications with the competition's configuration. These external services were not contacted during this audit.
- [ ] Check the pending-report panel at breaks and at the end of the event. Do not uninstall, clear storage or switch accounts before exporting/recovering any unresolved reports.

No EAS update, app-store submission, or production Firebase deployment was performed.

For the PWA fallback, see [offline web deployment and device preparation](scouter-pwa.md).
