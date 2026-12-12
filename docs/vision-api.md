# Private video scouting integration

API origin: <https://vision-scorer.davinci4744.com>

Set `EXPO_PUBLIC_VISION_API_URL` to the deployed vision Worker HTTPS origin
when exporting Scouter. This is a public URL, never an upload token. The PWA
workflow reads it from the GitHub Actions repository variable of the same name.
The Worker must allow the Scouter web origin in ALLOWED_ORIGINS and validate
tokens from the same Firebase project as Scouter.

An app administrator opens **Events → Video analysis access** (visibility icon)
and explicitly approves each staff member's Firebase user ID, including their
own ID if they want to read analyses. The server checks app_admin independently
of this screen. Team/profile registration does not confer access.

Per-team Detailed View → Games shows human and video fuel estimates separately,
their separate averages and sample counts, and paths on demand. Qualification
video matches without a human report are also listed. Human totals including
climb are never compared to vision fuel-only points. Existing human report,
ranking and scoring collections/calculations are unchanged.

Results are refreshed every minute while the Games screen is focused. Summary
caches are scoped to user, API origin, event and robot. They remain readable
offline, show when saved, and are removed on logout or a server access denial.
Offline data cannot learn of a revocation until the device reconnects.

For the Worker, durable producer, contract and deployment instructions see
the sibling frc-vision-scorer repo's `docs/cloud-scouting-api.md`.

Checks: `bun run scouter:check`; focused client/cache/semantic tests:
`bun test tests/scouter-vision.test.ts`.
