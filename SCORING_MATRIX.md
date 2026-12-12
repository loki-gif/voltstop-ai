# Judging checklist

Ten criteria worth 10 points each. The table summarizes the supplied rubric. Detailed historical results and original acceptance goals follow it. No score is claimed.

## Hosted CI results

Phase 10.2 published `master` to the private repository [loki-gif/voltstop-ai](https://github.com/loki-gif/voltstop-ai). The [Phase 10.2 release run](https://github.com/loki-gif/voltstop-ai/actions/runs/48997722869) tested [f13770c0423c083883eee487f2f5e74d2d8b826b](https://github.com/loki-gif/voltstop-ai/commit/f13770c0423c083883eee487f2f5e74d2d8b826b).

The [first push](https://github.com/loki-gif/voltstop-ai/actions/runs/48997242627) passed 55 tests and failed three. Migration 003 ran before restaurant seeding, so a fresh database had no menu items. The [seed correction](backend/seed.sql) inserts missing items after restaurants and preserves existing items on repeat setup.

**Six of seven jobs passed. The overall workflow failed at the enforced Trivy gate.**

| Hosted job | Conclusion | Evidence |
|---|---|---|
| Python | Passed | Ruff lint, format and mypy |
| Frontend | Passed | Type checking, lint, unit tests and builds |
| Integration | Passed | Fresh stack, **58/58 tests in 67.18 s**, including CDC and consent |
| Scan secrets | Passed | Zero policy, working tree, index or history findings |
| Scan static | Passed | Semgrep clean, one low Bandit finding on the test marker |
| Scan dependencies | Passed with findings | pip-audit clean. npm and Trivy each reported five moderate or medium JavaScript findings |
| Scan infra | Failed | Compose checks clean, two low configuration findings. Backend image had 0 critical, 47 high, 59 medium, 68 low and 16 unknown rows |

Trivy reported no fixed versions for the 47 high rows across 11 Debian CVEs. The [advisory inventory](docs/presentation/SECURITY_FINDINGS.md) retains the outstanding findings. Monitoring images remain outside the backend image scan.

## Submission review

[Evidence and exported diagrams](docs/presentation/EVIDENCE_PACK.md) · [Timed demonstration and commands](docs/presentation/DEMO_SEQUENCE.md). Phase 9 spot checks at bdb4d06 confirmed the shell, 12 healthy services, 7 scrape targets, database counts, cache and streaming health. Local results retain their original phase labels.

| # · Requirement | Implementation or proposed design | Evidence | Show the judge | Verification and limit |
|---|---|---|---|---|
| 1 · Shared Web, Android, iOS | React Native, Expo, TypeScript | [Native imports](apps/mobile/index.tsx), Phase 3–6 exports | Open the planner on web and phone | Both platform bundles built. One user-reported Expo Go launch, device OS unspecified. Full two-device flow pending. |
| 2 · Micro frontends and dedicated BFF | Three independently served Vite apps with a runtime iframe shell, FastAPI BFF | [Shell](apps/shell/main.tsx), four production builds | Open 5174–5176 separately and switch in 5173 | Composition verified locally. Trusted development origins only. |
| 3 · Structured BFF APIs | Versioned REST, OpenAPI, authenticated socket | [BFF](backend/bff.py), Phase 8 race 201/409 | Show /docs on port 8000 and confirm one reviewed proposal | Local integration passed. Demo identities only. |
| 4 · Working cache | Redis catalog, 15 s TTL, CDC generation | Phase 2 direct tariff change, Phase 9 MISS then HIT | Run the two charger reads | Verified on catalog. Writes still require Core validation. |
| 5 · SQL and NoSQL | PostgreSQL claims and visits, MongoDB events, telemetry and traces | [Schema](backend/003.sql), Phase 9 row and document counts | Compare reservation and telemetry counts | Real local stores. No financial settlement. |
| 6 · Streaming, real-time push and CDC | Logical WAL, Debezium, Redpanda, worker, Redis and WebSocket | [Worker](backend/worker.py), LSN 32934936 and socket match | Show connector, group lag and live visit refresh | Verified. Single broker, simulator ticks separate from CDC. |
| 7 · Automated review and cybersecurity | Actions, lint, types, Gitleaks, Bandit, Semgrep, pip-audit, npm audit, Trivy | [Hosted results](#hosted-ci-results), [local findings](SECURITY.md) | Show the corrected integration job and failing image gate | Local and hosted enforcement verified. 47 high rows across 11 Debian CVEs and five medium JS advisories unresolved. |
| 8 · Logs, analytics, monitoring, debugging and alerts | JSON logs, Prometheus, Grafana, Alertmanager, internal receiver | [Alert timeline](docs/alert-evidence.json), [32 panel checks](docs/dashboard-evidence.json) | Trigger fault, inspect incident and reset | Firing and recovery verified. Four other rules syntax-checked only. |
| 9 · Deployment, autoscaling, peak load and multi-region HA | [AWS capacity and DR design](docs/architecture/DEPLOYMENT_STRATEGY.md) | Diagrams 6–8, pool arithmetic, promotion checklist | Trace 5× traffic, cold cache and loss of primary | Theoretical review complete. No benchmark, deployment or measured recovery guarantee. |
| 10 · Secure on-premises Java/API integration | [Fleet settlement design](docs/architecture/LEGACY_INTEGRATION.md) | Diagrams 9–10, example JSON/XML, decision table | Lose the SOAP reply after commit and reconcile by key | Theoretical review complete. No utility connection or agreed WSDL. |

## Phase 8 evidence

December 12, 2026 · Windows and Docker Desktop · local changes based on 8c70bfd. **Criterion 8 demonstrated locally** through structured application logs, live dashboards, alert delivery and recovery. [Reproduction](README.md#phase-8--live-monitoring) · [Metrics and rules](IMPLEMENTATION_PLAN.md#phase-8-monitoring) · [Alert evidence](docs/alert-evidence.json) · [Panel checks](docs/dashboard-evidence.json).

| Check | Actual observation |
| --- | --- |
| Stack | All 12 containers healthy after recovery. All 7 scrape targets up, including both BFFs, core, worker, Prometheus, Alertmanager and Grafana. The four application readiness series were 1. |
| Provisioning | promtool validated configuration and six rules. amtool validated the route and receiver. Grafana datasource health returned OK. All 16 [overview](docs/volt-overview.png) and 16 [technical](docs/volt-technical.png) panels returned finite samples via the Grafana Prometheus proxy in a 15-minute window. Playwright opened both dashboards in Chrome. |
| Logging | The core staging record and worker record for the A60 fault had the same domain event UUID. The worker received voltstop.public.visit_events:0:808. The operator UI rendered the resolved incident and Grafana link. |
| Regressions | Ruff, mypy, 52 existing and 6 new backend tests passed (58 in 69.70 s). The first run hit a previously occupied test slot. The race fixture now checks availability before the same simultaneous requests. The final race returned 409 and 201. WAL event voltstop.public.chargers:0:63 at LSN 32934936 matched the socket. |
| Clients and AI | TypeScript, ESLint, 2 source UI tests, all four Vite builds and Chrome Copilot booking and order verification passed. The broad Vitest discovery also included ignored scan copies, so only the two original tests are counted. A live Groq call ran requirements and itinerary with target 80%. |
| Resources | One docker stats sample totaled 1781.17 MiB across 12 containers (1.74 GiB of 7.455 GiB) and 25.09% summed CPU. Prometheus 51.99 MiB, Grafana 122.2 MiB and Alertmanager 31.57 MiB together used 205.76 MiB. This is a snapshot, not peak load. |

**A60 fault timeline** in UTC, from [the authenticated demonstration](monitoring/verify.mjs). The gauge and worker fault counter began at zero. The test submitted a fault at 15:36:50.370. By 15:36:54.913 both read one and the visit WebSocket had reported the event. Prometheus was firing and Alertmanager active at 15:37:07. The core webhook received firing at 15:37:07.185. After reset the gauge returned to zero and both alert lists cleared by 15:37:11.715. The receiver recorded resolved at 15:37:12.183.

**Separate service failure** using [outage.ps1](monitoring/outage.ps1) on an idle stack. BackendDown fired for the worker at 15:36:18 UTC, reached Alertmanager, then cleared after recovery at 15:36:31 UTC. Other alert conditions were syntax checked but not individually fault-injected.

**Criterion 7 follow-up**. The security workflow still enforces high findings. Local scans demonstrated detection, dependency remediation and gate failure. Compose policy passed with specific loopback monitoring mappings. The backend image still had 47 high rows and zero critical. The two low Dockerfile warnings and five medium JS advisories remain. Bandit reported one low B106 on the deliberate private-marker in the redaction test, a test-only false positive. Semgrep and pip-audit returned zero. The new monitoring images are outside the backend image scan. No remote workflow run is claimed.

## Phase 7 security evidence

December 12, 2026 · Windows, Docker Desktop, Node 26.15.0 and Python 3.12.16 · local changes based on d214285. **The infrastructure gate fails on outstanding high findings.** Phase 7 covered local checks. Phase 10.2 added publication and hosted push verification. External PR review and branch protection remain unverified.

[Workflow](.github/workflows/review.yml) · [Local scan implementation](security/scan.mjs) · [Reproduction, threat review and advisory inventory](SECURITY.md) · [Security tests](backend/test_security.py)

| Check | Local observation | Evidence |
| --- | --- | --- |
| Workflow | Actionlint 1.7.9 passed. Read-only GitHub permissions, pinned action commits, four independent security jobs, two quality jobs and a disposable integration stack | .github/workflows/review.yml |
| Secrets | Gitleaks found no unresolved secrets in nonignored working files, Git index or historical refs. Reviewed one historical false positive on a blank template field. Private dotenv files ignored | tmp/security/secrets/summary.json |
| Static review | Bandit and Semgrep returned zero findings after review. Semgrep checked 42 files. An isolated arithmetic eval fixture failed with exit 1, then passed with exit 0 after direct arithmetic replaced eval | tmp/security/static/summary.json |
| Dependencies | pip-audit dropped from 17 rows to 0. Image inventory matched 33 Python pins. npm audit found 7 moderate nodes from 5 advisories. Trivy filesystem reported 5 medium entries in the same two packages. Neither reported high or critical application dependency issues | tmp/security/dependencies/summary.json |
| Infrastructure | Both Compose policy checks passed. Trivy config returned two low DS-0026 findings. Final backend image had 0 critical, 47 high, 59 medium, 68 low and 16 unknown rows. The 47 high rows map to 11 Debian CVEs with no fixed version in the scan. Earlier image had 57 high rows | tmp/security/infra/summary.json |
| Regressions | All 42 original and 10 new backend tests passed with keyless assistant configuration. Ruff, mypy, TypeScript, ESLint, 2 frontend tests, npm lock dry run and four production builds passed. Chrome verified the remotes and invalidation of a competing reservation via CDC. The LAN check verified CORS, authentication and WebSocket delivery. All nine containers healthy. Groq subsequently selected requirements and itinerary for an 80% target without a write | backend/test_security.py, verify.mjs, verify-lan.mjs |

Local reports are intentionally ignored. Run the commands in SECURITY.md to generate them and the combined per-package table at tmp/security/review.md. CI uploads sanitized per-job reports for seven days. To close the remaining scoring gate, resolve or formally review the image blockers and demonstrate a failing then passing PR on an authorized remote.

## Phase 6.1 verification

December 12, 2026 · Windows, Docker Desktop, Groq GPT-OSS 20B. The initial Phase 6 evidence below records the earlier keyless run. The [reliability suite](backend/test_reliability.py) covers battery roles, ambiguous values, saved inputs, HTTP failures, bounded retries, repeated requirements and recovery using provider doubles. It does not contact Groq.

The initial live reservation attempt repeated requirements until the eight-call cap. The BFF now withdraws requirements after one call, validates the entire batch and returns the actual battery values to the model. Planning cards show both percentages. Original provider failures were aggregated under provider_error with no HTTP detail. Earlier rate limiting cannot be proven retrospectively.

TypeScript, ESLint, 2 Vitest tests and all four Vite builds passed. The planner chunk exceeded 500 kB. The final CDC regression matched A60 event voltstop.public.chargers:0:41 at LSN 30363752 to the socket refresh. The BFFs were recreated independently. The other seven service IDs remained unchanged.

Final run passed all 42 backend cases in 67.74 s (18 original and 24 new), Ruff, mypy, Chrome Copilot, competing-browser CDC and LAN checks. Offline tests ran before restoring Groq. Six separate authenticated requests then ran in llm mode, with no fallback or retry and a nine-second pause between requests. The owner trace endpoint returned matching tool records. IDs below are local test evidence.

| Live execution | Verified tools and results |
| --- | --- |
| 2ed1ab24-a3c5-4541-a6da-4dd807b0a648 | itinerary preserved 40% → 90% at A60 Garden, 31 minutes saved |
| 47c817b1-ddb5-42cd-a132-62da3657da26 | stations and itinerary returned 3 available ports, B22 incompatible, C60 unreachable and 6 meal options |
| cede96e3-c16d-4ead-84f1-3a559cf44d1b | requirements and itinerary changed the saved target from 90% to 80%, kept current 40%, veg, 30000 paise, zero slack |
| 2e3905e2-4495-4007-8551-8b30900aa936 | propose_booking for A60 Garden, dine in, declined |
| eb0eac0a-6ba7-47c5-bdb8-482b08404dc1 | propose_order for one simulated meal, 25000 paise, declined |
| a43f494a-98d6-4ea4-b6e7-0807360952b2 | conflict after simulated delay, 2040 s dining against 2160 s charging, 300 s buffer, −180 s margin and zero actual extra wait |

Both proposals rejected missing decisions with HTTP 422. The live checks left the reservation history and unplaced order unchanged. These are individual executions, not a sustained load test.

## Phase 6 evidence

12 December 2026 · Windows, Docker Desktop and Chrome · working tree based on a1d91d5. [Copilot source](backend/copilot.py), [shared UI](packages/features/Copilot.tsx), [API tests](backend/test_copilot.py), [browser test](verify-copilot.mjs) and [demo](README.md#phase-6--volt-ai-copilot).

| Criteria | Observations |
| --- | --- |
| 1, 2 | TypeScript, ESLint, both Vitest tests, four workspace production builds and both Expo exports passed. Android and iOS each produced a 4.3 MB Hermes bundle. Planner emitted a chunk size warning. No new physical-device run. |
| 2, 3 | Chrome loaded the shell and all three independent remotes. Copilot confirmed a reviewed booking, read the trace, confirmed a simulated meal at 390 px and retrieved visit status. LAN API, origin allowlist and authenticated WebSocket checks passed. |
| 4, 5, 6 | The regression suite exercised SQL state, Mongo traces, cache invalidation and WAL delivery. Chrome withdrew a competing quote on change and completed the delayed meal, takeaway, charging and departure flow. |
| 7, 8 | Ruff, mypy, ownership and redaction checks support quality review. Trace records expose tool durations and outcomes. Automated scanning and monitoring retain their separate gates below. |
| 9, 10 | No new deployment or legacy integration claims. |

The provider protocol tests use a double for tool calling, timeout, connection errors, invalid tools and budget exhaustion. The authenticated flow uses real local services in deterministic mode. No provider key was configured. Live LLM behavior remains unverified.

Final backend run passed 18 tests in 67.15 seconds including 8 Copilot cases. Two concurrent decisions returned 200 and 409. Expired, wrong-owner, malformed and stale decisions were rejected. The delay changed the margin to −360 seconds and the takeaway preview projected +540 seconds. The owner can inspect confirmed trace `ffdb618a-9234-45cb-9cdb-5faa264b436b` on this demo database. The A60 WAL event `voltstop.public.chargers:0:29` at LSN 29407760 matched the WebSocket event ID. All nine containers were healthy and the connector and task were running.

Run the following sequentially after starting the stack and preview servers. Browser tests create demo reservations. Run with a blank AI_API_KEY for the offline integration case.

```powershell
docker compose run --rm setup sh -c "ruff format --check --no-cache && ruff check --no-cache && mypy --ignore-missing-imports --cache-dir=/tmp/mypy . && pytest -q -s -p no:cacheprovider --tb=short"
npm.cmd run check
npm.cmd run lint
npm.cmd test
npm.cmd run build
node verify-copilot.mjs
node verify.mjs
node verify-visit.mjs
node verify-lan.mjs
Set-Location apps/mobile
$env:CI='1'
npx.cmd expo export --platform android --platform ios --max-workers 2
```

## Phase 4 and 5 evidence

12 December 2026, local Docker Desktop, uncommitted workspace. [Reproduction commands](README.md#verification-commands), [visit implementation](backend/visits.py), [backend tests](backend/test_visits.py), [Chrome scenario](verify-visit.mjs) and [live dashboard](docs/live-visit.png).

| Criteria | Observed result | Remaining evidence |
|---|---|---|
| 1 | Shared VisitPanel rendered at desktop and 390 × 844 browser widths. Expo generated Android 40e2ee984ed2257336d10435e862ca79 and iOS 6e38939a81011f0dd947ce42fbaa4be9, each 4.3 MB. LAN API and authenticated WebSocket probes passed | Full updated journey on separate Android and iOS devices |
| 2–3 | Vite built shell wSqZnf6b, planner CMLCAJvo, driver ruiw8MnU and café B6wZ0a6S. Chrome verified standalone and shell/BFF behavior. Operator in a separate browser delayed the order. Asha confirmed takeaway, paused, resumed, received a shorter ETA and completed visit fb54d6d6-5ce8-4152-9a63-bdd7df27c05c | Remote outage drill and production identity provider |
| 4–5 | Direct SQL edit invalidated Redis. SQL persisted the reservation, order, charging state, costs and event history. MongoDB telemetry lookup verified session and broker offset. Automatic visit 70327c49-2c8f-4ac0-bd07-803540c6b62a recorded 18 SQL events, 80% charge, 36 kWh, ₹720 and 31 minutes saved | Expiry and Redis outage drill |
| 6 | Connector and task RUNNING, logical slot active, consumer stable with zero lag at inspection. WAL LSN 28347304 correlated to voltstop.public.chargers:0:21 in MongoDB and WebSocket. Visit 4c12a56f-fdd9-4d10-b054-5eee2bff9942 delivered charging, delay, readiness, takeaway, progress and itinerary notifications. Stale revision rejected | Broker failover, replay and timed reconnect drill |
| 7–8 | Ruff format/lint and mypy passed 9 Python files. Strict TS, ESLint and two Vitest tests passed. Pytest 10/10 passed in 64.56 s including all original seven. Nine containers healthy, live event history and operational controls demonstrated | CI review, Semgrep, Trivy, Prometheus, Grafana and automatic alert delivery |
| 9–10 | Design sections retained in IMPLEMENTATION_PLAN.md | Review failover and legacy integration scenarios |

Two browser failures exposed incorrect default visit selection before and after departure. The corrected version sorts active visits first and then uses creation time, retaining the completed summary. Both browser scripts passed after the corrections. No live payments, third-party food transactions, LLM or production authentication were tested.

## Phase 3 evidence

Pre-Phase 4 recheck on 12 December 2026. All four workspace production builds repeated with the same web hashes below. Chrome verify.mjs passed shell navigation, three standalone apps, a live booking and competing proposal withdrawal. Expo exported Android 6648ea948b3365527a82fa67cf757dc6 and iOS 69b6871756dd2cd4a9b3073ccf7117a8, 4.3 MB each. User confirmed Expo Go opened on a physical device. Device OS and complete on-device journey remain unverified.

Local build on 12 December 2026, Node 26.15.0, npm 11.21.3, Vite 7.3.8. See [build and launch commands](README.md#phase-3--web-and-mobile), [browser verification](verify.mjs), [desktop capture](docs/planner-desktop.png) and [mobile viewport capture](docs/planner-mobile.png).

```mermaid
flowchart LR
  Shell[Shell 5173] -->|iframe| P[Planner 5174]
  Shell -->|iframe| D[Driver 5175]
  Shell -->|iframe| C[Café 5176]
  Shared[React Native features and UI] -. imports .-> P & D & C & Native[Expo Android and iOS]
  P & D & C -->|same-origin proxy| B[FastAPI BFF 8000]
  Native -->|HTTP and WebSocket| B
  B --> Core[Private core]
```

1. **Shared clients.** Strict TypeScript, ESLint and two Vitest tests passed. Expo dependency check and Doctor 20/20 passed. SDK 58 generated two 4.3 MB Hermes bundles, Android 6480ed347fc5c02a3a35540fa5241485 and iOS ecfa616ec91f09c03be8c44ae29f96f6. [Native entry](apps/mobile/index.tsx) imports the same Planner, Driver and Cafe screens as web. Physical device and emulator runs are pending.
2. **Independent web apps.** Each workspace built its own HTML and JS output. Planner DxavmbzN, Driver BFPU7kei, Café BGTDm6_r and shell WuoGlent. Rebuilding Café alone left the shell JS SHA-256 unchanged at D653BB70984F8303E8C19723D86D93A6CD8EF608BCF7EDB6BF59263D0C31E7E9. Compare with `Get-FileHash apps/shell/dist/assets/*.js` before and after `npm.cmd run build -w cafe`. [Shell](apps/shell/main.tsx) and [remote handshake](packages/features/web.tsx) exchange session and plan inputs in memory across checked origins. The combined launcher hosts four listeners in one process. Individual workspace preview commands can run in separate processes.
3. **BFF and live changes.** Chrome automation verified shell login, real plan generation, Garden's 31-minute savings, map zoom, explicit booking, Driver and Café navigation, standalone login on all three ports and a 390 × 844 viewport without document overflow. A competing Ravi browser received a refresh after Asha confirmed, displayed a port conflict and withdrew the old confirmation. Desktop viewport 1440 × 980. The seven unchanged backend tests passed in 1.86 seconds including HTTP 201/409 and direct SQL to WebSocket event voltstop.public.chargers:0:15. No physical device, LAN, remote outage or provider integration proof claimed.

## Phase 2 evidence

Local Docker Desktop run, 12 December 2026. Uncommitted workspace, test file Git blob `7e9c12064432e99bdf67e957c43307ea3d47551c`. See [commands](README.md#verify-the-stack), [tests](backend/test_backend.py), [image versions](compose.yaml) and [Python lock](backend/requirements.lock).

- All eight containers healthy. Migrations 001 and 002 applied. Repeat setup retained five ports and four restaurants. PostgreSQL slot voltstop_slot active, connector and task RUNNING, consumer group stable with zero lag at inspection.
- Ruff formatting and lint passed. Mypy passed six files with missing imports ignored. Two consecutive pytest runs passed 7/7 in 2.24 s and 1.81 s. These are local checks, not CI or security scans.
- Criteria 2–3 and 5. Separate BFF and core, owner checks, declined and stale proposals, exact fit, one-second conflict and concurrent SQL claims tested. Last race returned 409 and 201, winning reservation `9f7a1353-95f9-400b-bb5b-c63bfc50da31`. Earlier reservation `7be3eaeb-a291-47ee-8dc6-7569e20bc4bd` remained in BFF history after container recreation. No orphan claims at inspection.
- Criteria 4–6. Warm catalog HIT, direct SQL update on A60 from 2000 to 2001 paise, MongoDB event `voltstop.public.chargers:0:13` with LSN 27218984 and matching WebSocket event ID, cache MISS with updated price. Original tariff verified restored. Earlier restart and cache failures led to partition assignment readiness and charger-only catalog invalidation before the two passing runs.
- Outstanding tests include Redis outage and expiry, socket reconnect, replay, full replanning, billing and production resilience. Single-node broker only.

| # | Criterion | Approach | Acceptance test | Evidence to retain |
|---|---|---|---|---|
| 1 | Shared Web, Android and iOS | Expo, React Native Web and shared TypeScript screens | Run planner, timeline, discovery and reservation on all three against one BFF. Check narrow layout and reconnect | Three labelled recordings, device/runtime versions and shared imports. Exports alone prove bundling only |
| 2 | Micro frontends and BFF | Shell loads separate planner, driver and café web builds. FastAPI BFF calls separate core | Rebuild and replace planner alone. Disable café and use planner and driver. Trace one dashboard aggregation | Build logs, unchanged shell hash, network origins, fallback screenshot and correlated service logs |
| 3 | Structured API | Versioned REST and OpenAPI | Exercise plan preview, revision conflicts, success, malformed request, unauthorized operator, foreign booking, duplicate retry and overlapping slot | OpenAPI export and HTTP integration report with statuses and bodies |
| 4 | Cache | Redis cache-aside with TTL and eviction | Cold then warm route and availability reads. Book and check immediate refresh, direct SQL change eviction via CDC, expiry and Redis outage bypass | Key TTL, hit/miss counters, core request count and updated response |
| 5 | SQL and NoSQL | PostgreSQL business state, MongoDB telemetry and tool runs | Race overlapping bookings, finish session, inspect plan revisions and bill and query related telemetry and AI records after restart | Migration, constraint, race report, SQL rows and indexed Mongo queries |
| 6 | Streaming, push and CDC | PostgreSQL logical WAL → Debezium → Redpanda → consumer → WebSocket | Trace replan events below. Make a safe direct SQL tariff edit bypassing APIs. Observe raw update, changed UI without reload, replay deduplication and reconnect | Connector status, replication slot, event before/after as available, LSN, topic partition/offset, socket frame and timed clip |
| 7 | Automated review and security | Planner boundary tests and GitHub Actions PR review with inline lint findings, Semgrep and Trivy | Open authorized test PR with harmless lint violation and controlled scanner fixture. Show annotations, failing gate and clean rerun after fix | PR review, workflow link, scan reports and resolution. Never seed a real secret |
| 8 | Observability | JSON logs, live KPIs, Prometheus, Grafana and Alertmanager | Inject sustained fault, observe correlated logs, replan latency, changing utilization, firing notification and resolved notification on clear | Dashboard, query, alert rule, receiver timestamps and request ID |
| 9 | Deployment and HA (design) | Regional cells, autoscaling and single writer per site | Walk through burst, region loss, fencing, promotion, recovery and data-loss tradeoff | Reviewed topology, capacity assumptions, thresholds, RTO/RPO targets and failover sequence |
| 10 | Legacy Java (design) | Private adapter, scoped credentials and reliable delivery | Trace authorized call, invalid identity, timeout after commit, duplicate and legacy outage | Trust-boundary diagram, mapping, retry and reconciliation decision table |

A single local broker demonstrates a real event pipeline. Label replication and multi-node resilience as untested unless separately exercised. Track blocked runtimes individually. Keep sensitive payloads out of video and public artifacts.

## Smart Stop Planner release tests

These tests strengthen the ten existing criteria. Keep before/after screenshots, request and event traces, and actual assertions. No extra points are assumed.

| Test | Expected outcome | Criteria |
|---|---|---|
| Seeded route at 09:00 IST, 60 kWh, 40%, 200 Wh/km, first leg 60 km in 45 minutes, second leg 100 km in 75 minutes | Arrival 09:45 with 12 kWh (20%). Target 80% at min(60 kW vehicle, 120 kW port) needs 36 kWh and 36 minutes. With no queue, finish 10:21 and reach destination 11:36 | 1, 3 |
| Walk 4 min, prep 8, dine 15, return 4, buffer 5 | Show 09:45 → 09:49 → 09:57 → 10:12 → 10:16. Zero slack, 67 sequential vs 36 combined minutes, 31 saved. Add one second to buffer and reject | 1, 3, 7 |
| Invalid inputs, unreachable first or second leg, incompatible or occupied port, missing walk, dietary mismatch, unavailable venue, price above budget | Explain exclusion. Reject zero power and invalid percentages. Allow exactly budget. Never use slot padding or queue time to turn a failure into a fit | 3, 7 |
| Disconnect map providers, then restore | Label seeded geometry, stations and restaurants. Complete the seeded plan without internet or LLM. Verify live attribution and distinguish discovered places from simulated service when online | 1, 2, 4 |
| At plug-in delay prep by six minutes | Require 42 minutes including buffer, show six-minute shortfall. Takeaway needs 27 including buffer. Show alternative venue or no meal. No automatic order | 3, 6, 8 |
| Independently shorten charge ETA, fault port, consume candidate slot and mark food ready | Recompute remaining time, block faulty port, refresh choices and clear remaining prep respectively. Show notification and latest revision on second screen within five seconds on warm local stack | 5, 6, 8 |
| Replay duplicate and older CDC records, disconnect and reconnect | No duplicate actions, stale overwrite or feedback loop. Restore latest authorized timeline. Trace source LSN to socket and metric | 4, 5, 6, 8 |
| Assistant parses preferences, proposes changes and receives decline, expired quote or competing booking | Match Python values. Preserve original claims on failure. Confirm replacement once, retry safely. Require separate order confirmation and reject another user's access | 3, 5, 7 |
| Regional outage or legacy receipt failure during replanning | Walk through existing failover and retry designs. No duplicate booking or bill. Recompute advice after recovery | 9, 10 |
