# VoltStop AI · Final handoff

**December 13, 2026 · Windows PowerShell · Local rehearsal**

**Use the local build for the corrected screens.** The published Phase 10.2 run below predates these changes. See [manual results and local evidence](EVIDENCE_PACK.md#manual-visit-and-local-regressions).

1. Enter a future local departure such as `2026-12-14 09:00 AM` or `2026-12-14 09:00`. Recheck availability. Match the short visit ID on Driver, Café and the separate Operator window using **Current & upcoming**. **Visit history** opens older stops without deleting them.
2. Order Garden thali before charging. Delay prep once as Operator. Leave Copilot collapsed and show the amber warning. The 37-minute meal and walks overrun a 36-minute charge by **one minute**. With five minutes of safety buffer the margin is **−6 minutes**.
3. Select **Switch to takeaway** to review the 15-minute recovery. Nothing changes until **Confirm action**. Point out the new **+9 minute** margin. Earlier Copilot assessments remain in the conversation.
4. Start charging. At 36×, each second after charge completion adds 36 simulated seconds of idle time. Confirm **Resume journey** after returning to freeze the total visit clock.

Private repository [loki-gif/voltstop-ai](https://github.com/loki-gif/voltstop-ai) · `master` · [f13770c0423c083883eee487f2f5e74d2d8b826b](https://github.com/loki-gif/voltstop-ai/commit/f13770c0423c083883eee487f2f5e74d2d8b826b)

**Presenter cue.** Open the [Phase 10.2 release run](https://github.com/loki-gif/voltstop-ai/actions/runs/48997722869). The first clean install exposed missing menus. Seeding menus after restaurants restored **58/58 hosted integration tests in 67.18 s**. Six of seven jobs passed. The workflow failed because the enforced Trivy high-severity gate blocked the backend image. Show the [job breakdown](../../SCORING_MATRIX.md#hosted-ci-results).

Smart Stop Planner fits a meal into an EV charge, then revises the schedule when reality changes. Charging, menus and food orders are simulated. PostgreSQL, MongoDB, Redis, Debezium, Redpanda, WebSockets and live Groq were exercised locally.

## Open before presenting

[Shell](http://127.0.0.1:5173/) · [Planner](http://127.0.0.1:5174/) · [Driver](http://127.0.0.1:5175/) · [Café](http://127.0.0.1:5176/) · [Swagger](http://127.0.0.1:8000/docs) · [OpenAPI](http://127.0.0.1:8000/openapi.json)

[Overview](http://127.0.0.1:3000/d/volt-overview) · [Technical](http://127.0.0.1:3000/d/volt-technical) · [Targets](http://127.0.0.1:9090/targets) · [Alerts](http://127.0.0.1:9090/alerts) · [Alertmanager](http://127.0.0.1:9093/). Loopback monitoring, Grafana anonymous viewer.

Use the existing servers first. For a fresh checkout follow [README backend setup](../../README.md#run-the-phase-2-backend) for local secret generation, build and one-time setup, then run `npm.cmd ci` and `npm.cmd run build`. On the prepared laptop restart only if needed from the repo root:

```powershell
docker compose up -d --no-build --wait db redis mongo broker connect core worker bff
docker compose --profile monitoring up -d --wait prometheus alertmanager grafana
node serve.mjs
```

Phone on trusted Wi-Fi only. In a second terminal run the following if Metro is stopped. Use Expo Go with Metro's current exp:// address. Verify the active Wi-Fi IPv4 against EXPO_PUBLIC_API_URL in ignored apps/mobile/.env.local before starting. Use http:// followed by that address and port 8000. The client derives /api/v1/events over ws. The phone must reach ports 8000 and 8081.

```powershell
powershell.exe -NoProfile -ExecutionPolicy Bypass -File ./mobile-lan.ps1
node verify-lan.mjs
Set-Location apps/mobile
npx.cmd expo start --lan --port 8081
```

## Five minutes · two windows

| Time | Action |
|---|---|
| 0:00 | Shell as **Asha**, standalone Driver as **Operator**. Show the shared phone planner if connected. Use **2026-12-14 09:00 IST**, Oak → Bay, 60 kWh, 40% → 80%, vegetarian, ₹300, 15 min dining, 5 min buffer. |
| 0:35 | Plan my stop → River A60 + Garden. Arrival 09:45 at 20%, charge 36 kWh for ₹720 until 10:21. Lunch takes 31 minutes including walks. Exactly five minutes left for safety. **31 minutes saved** on the original plan. |
| 1:05 | Ask Volt “Plan Oak to Bay current 40% target 80% at Garden A60.” Expand tool results and name the displayed mode. Review a booking proposal and explicitly confirm once. In Café match the visit ID, add Garden thali ₹250 and confirm the simulated order separately. |
| 1:55 | Operator selects that visit → Delay prep +6 min. Show the driver's conflict without reloading. Confirm Switch to takeaway as Asha. Start simulated charge at 36×. Show battery and meal status. |
| 2:25 | While charging, show the separate app origins, Swagger, cache and dashboard. After charging and the return walk, confirm Resume journey. Show actual revised savings from the summary. |
| 3:30 | With the port idle run `node monitoring/verify.mjs` on a fresh synthetic booking. Watch Prometheus fire, Alertmanager receive and Operator record firing then resolved. The command resets the simulated fault. |
| 4:20 | Use [evidence and diagrams 1–10](EVIDENCE_PACK.md#diagram-inventory). Show the security gate, then explain single-writer failover and lost SOAP receipts. AWS and ERP are designs only. |

**Safe retake.** A December 13 planner check found December 14 departures at 09:00, 13:00 and 14:00 IST available for A60. Skip 11:00 because the 11:45 arrival overlaps an existing booking. Recheck before confirmation. Use a different unused future time for every retake. On a fault, select the matching visit as Operator and confirm Reset demo controls. It restores port health and preserves history. Finish an active session before starting another. Never delete claims, regenerate existing secrets or remove volumes.

## Evidence at the terminal

[Copy-ready SQL, MongoDB, connector, group and cache commands](DEMO_SEQUENCE.md#live-proof-commands) · [Full scoring record](../../SCORING_MATRIX.md) · [Diagram directory](../architecture/diagrams/). Expected: active slot, RUNNING connector and task, stable group, nonzero counts and a second HIT. Sample after tests: 114 reservations, 70 visits, 1,155 events, 3,263 telemetry samples, 134 traces. Counts grow. For one sanitized reservation and actual scanner results:

```powershell
docker compose exec -T db psql -U postgres -d voltstop -c "select charger,start_at,end_at from reservations order by created_at desc limit 1"
node security/scan.mjs secrets
docker compose --profile monitoring ps
```

## Local release checks · Phase 10.1

| Check | Observation |
|---|---|
| Python | Setup container Ruff format, lint and mypy passed on 15 files. Live BFF suite 57 passed and one offline-only skip. Temporary offline BFF full suite **58 passed in 71.16 s**. Live configuration restored. Race 201/409. Direct tariff WAL voltstop.public.chargers:0:73, LSN 33931712 matched socket. |
| Clients | Node 26.15.0. TypeScript, ESLint and 2 source Vitest tests passed excluding tmp copies. All four independent production builds passed. Planner 577.23 kB warning. Android and iOS Hermes exports 4.3 MB each. Both Metro manifests, LAN API and authenticated socket passed from laptop. Fresh physical-device run pending. |
| Browser | verify.mjs passed standalone origins, booking and competing browser invalidation. verify-visit.mjs passed order, delay, conflict, takeaway, charge, pause/resume, ETA change and departure. verify-copilot.mjs timed out twice expecting only dining. Test now checks either supported status tool plus scheduled meal and positive charging and dining times. Passed live with propose_booking, propose_order and charging. |
| Operations | 12 healthy containers, 7 targets up, [32 populated panels](release-panels.json). [Live Groq and fault evidence](release-alert.json) shows requirements + itinerary, target 80. UTC fault 16:08:15, socket 16:08:19, Prometheus and Alertmanager 16:08:31, receiver firing 16:08:32, gauge zero 16:08:36, resolved 16:08:37. |
| Security | Fresh Gitleaks policy, working tree, index and history clean. [Retained scan inventory](SECURITY_FINDINGS.md) and [remediation](../../SECURITY.md). Image gate blocked: 0 critical, 47 high rows across 11 Debian CVEs, 59 medium, 68 low, 16 unknown. Two low Dockerfile findings and five moderate JS advisories. Phase 8 Bandit test-marker false positive. Monitoring images outside that image scan. |

**Recovery.** If previews fail, check ports and restart `node serve.mjs` only if stopped. For missing push inspect `docker compose exec -T connect curl -fsS localhost:8083/connectors/voltstop/status` and `docker compose exec -T broker rpk group describe voltstop-audit-v1`. Restart a stalled worker with `docker compose restart worker`, wait for readiness and reload. For provider failure use manual planning or labelled deterministic mode and the captured live evidence. Use [screenshots](EVIDENCE_PACK.md#screenshot-selection) during connectivity loss.

## Publication checklist

- [ ] Reconfirm phone launch, fresh departure and clean recording without tokens. Rehearse the five-minute cut.
- [ ] Check `git status --short`, `git log -1`, `git remote -v` and secret scan. Keep the high gate enabled and disclose its failure.
- [x] Published the release to the private repository and reviewed all seven Actions jobs and four security artifacts.
- [ ] Verify judge access to repository, deck, video and evidence links before the December 13 deadline. Confirm organizer cutoff and time zone.
