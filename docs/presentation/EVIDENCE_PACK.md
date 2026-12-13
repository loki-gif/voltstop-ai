# VoltStop AI · Presenter evidence

## Manual visit and local regressions

**User-verified journey · December 12.** Visit `2a892c25-8f55-4603-a366-3a67767b7c4f` completed planning, Groq booking and meal proposals, separate confirmations, prep delay, fallback, takeaway, charging and departure. The simulated charge moved from 20% to 80% (36 kWh, ₹720) with a ₹250 simulated meal.

**Clock evidence.** The stored visit ended charging at 2,160 simulated seconds and closed at 4,902. That is 36:00 to charge end plus 45:42 idle, or 81:42 total. The earlier 44-minute reading included eight minutes of idle at that point. At 36× the clock continues until departure. No historical values were rewritten.

**Provider evidence.** Trace `9211b6ca-926b-4e29-92a2-50ab804dddb1` recorded `provider_error` and an empty provider failure list. Deterministic conflict, alternatives and change proposal tools succeeded. Neither a 429 nor a specific underlying cause was recorded. New fallback logging includes the exception class and execution ID without payloads. The model and retry limits are unchanged.

**The product question** — Can a driver finish lunch before the car is ready? Python checks both walks, preparation, dining and a safety buffer against the charging window. Equality fits. A delay changes advice and leaves the decision with the driver.

[Demo script](DEMO_SEQUENCE.md) · [Full verification record](../../SCORING_MATRIX.md) · [Security detail](../../SECURITY.md)

### December 13 local rerun · based on ffb4cc1

The screenshots below show a separate automated simulated visit. The browser scenario also uses pause, resume and a faster ETA, so its timing differs from the manual visit.

[Café delay](meal-delay.png) · [Driver after confirmation](meal-resolved.png) · [Frozen visit](visit-frozen.png) · [Narrow browser summary](departure-mobile.png)

* Backend checks in the setup container passed Ruff format and lint, mypy and 60 tests in 70.64 s with an offline test BFF. Concurrent claims returned 201 and 409. WAL event `voltstop.public.chargers:0:83` at LSN 36245320 matched the authenticated socket. Departure tests checked that elapsed, charge end, idle, cost and savings stayed frozen.
* TypeScript, ESLint, two source UI tests and independent Planner, Driver, Café and shell builds passed. Planner retained the chunk-size warning. Expo exported 4.3 MB Hermes bundles for Android and iOS. LAN API and authenticated socket passed from the laptop. No new physical-phone run.
* Run `node verify.mjs`, `node verify-copilot.mjs` and `node verify-visit.mjs` sequentially on an idle local demo stack. Chrome verified standalone screens, competition for a slot, explicit confirmations, one Copilot across visit switches and repeated updates, local AM/PM validation, the independent warning, confirmed recovery and completed stop.
* Restored live BFF traces showed successful Groq booking, order and charging tools. The proposed meal used the Core preview of 31 minutes including walks, with 36 minutes of charging and a five-minute buffer. The six-minute delay produced one minute of extra wait and a six-minute safety deficit. Confirming takeaway recovered 15 minutes and gave a nine-minute margin.
* A separate rerun of the delay prompt recorded a sanitized ValueError and deterministic fallback. The three fallback tools succeeded. There was no recorded HTTP failure. This does not establish the cause of the earlier trace. All 12 containers were healthy and seven Prometheus targets were up. Hosted CI below predates these local changes.

## Phase 10.2 · Show the hosted release

Open [loki-gif/voltstop-ai](https://github.com/loki-gif/voltstop-ai) with authorized access. Select the [Phase 10.2 release run](https://github.com/loki-gif/voltstop-ai/actions/runs/48997722869) for [f13770c0423c083883eee487f2f5e74d2d8b826b](https://github.com/loki-gif/voltstop-ai/commit/f13770c0423c083883eee487f2f5e74d2d8b826b) on `master`.

1. Compare the [initial run](https://github.com/loki-gif/voltstop-ai/actions/runs/48997242627) with the corrected run. Three tests exposed an empty menu on a fresh database. Seeding missing menu items after restaurants fixed initialization without overwriting existing entries.
2. Open **integration → Integration, CDC, consent and security**. GitHub's fresh Ubuntu stack passed **58/58 tests in 67.18 seconds**.
3. Show **Scan infra**. Six of seven jobs passed. The workflow failed as intended because Trivy enforced the high-severity gate. The 47 high rows cover 11 Debian CVEs with no fixed versions reported. Keep the [remaining findings](SECURITY_FINDINGS.md) visible, including five JavaScript advisories.

## Phase 9 spot checks · December 12, 2026

Local Windows and Docker Desktop, application revision bdb4d06. The shell returned HTTP 200. All 12 containers reported healthy, seven Prometheus targets were up and the authenticated charger catalog returned MISS then HIT. PostgreSQL showed 96 reservations and 59 visits. The active voltstop_slot had confirmed flush LSN 0/1FDDF00. Debezium connector and task were RUNNING. Group voltstop-audit-v1 was Stable with one member and zero total lag. MongoDB counts were 981 events, 2,759 telemetry documents and 120 tool runs. These are cumulative demo records, not unique drivers or capacity measurements. Reproduce with the script below the [walkthrough](DEMO_SEQUENCE.md). A demo login creates an expiring session.

## Last full application verification · Phase 8

Evidence from the local run checkpointed as **bdb4d06d9eac98b2bd44a37c8c8dba63d0e0c704**. Phase 9 did not repeat destructive scenarios, inference, builds or the full suite.

| Claim | What to show |
|---|---|
| Backend reliability | [Phase 8 results](../../SCORING_MATRIX.md#phase-8-evidence) — 52 regressions + 6 monitoring tests = 58 passed in 69.70 s. After fixing an occupied fixture, simultaneous booking returned one 201 and one 409. |
| Shared UI and independent delivery | Four Vite builds, TypeScript, lint, two source UI tests and Chrome booking/order flow passed. [Shell](../../apps/shell/main.tsx) checks frame origin and source. Planner, Driver and Café serve independently on 5174–5176. [Expo](../../apps/mobile/index.tsx) imports the same screens directly. Planner bundle warning above 500 kB. |
| Storage and real-time path | [SQL claims](../../backend/001.sql) and [visit state](../../backend/003.sql) anchor commands. [Worker](../../backend/worker.py) consumes WAL-derived table changes and separately produced simulator samples. MongoDB holds events, telemetry and agent traces. Redis invalidates catalog data and relays changes to authenticated BFF sockets. |
| Genuine CDC | Direct tariff regression matched voltstop.public.chargers:0:63 at LSN 32934936 to the socket. A60 fault was voltstop.public.visit_events:0:808 with matching domain UUID across Core and worker logs. The numbers identify different events. |
| Agent | [Captured live run](../alert-evidence.json) at 15:36:44 UTC recorded mode llm, requirements and itinerary tools, target 80. [Copilot](../../backend/copilot.py) validates tools and scopes traces. Booking and simulated meal have separate reviews. Show the confirmation buttons. Offline rules are labelled deterministic. |
| Operations | Seven targets up and all four application readiness series at 1. [Grafana checks](../dashboard-evidence.json) found finite samples on 16 executive and 16 technical panels over 15 minutes. Six alert rules validated. Worker outage and charger fault injected. |
| Resources | One sample across 12 containers: 1,781.17 MiB (1.74 GiB of 7.455 GiB), summed CPU 25.09%. Monitoring accounted for 205.76 MiB. No production load test. |

### A60 alert lifecycle · UTC

[Machine-readable timestamps](../alert-evidence.json) · [Verification driver](../../monitoring/verify.mjs)

| Time | Recorded observation |
|---|---|
| 15:36:50.370 | Operator fault submitted after zero baseline |
| 15:36:54.913 | Fault gauge and event count reached one, socket observed change |
| 15:37:07.017 / .021 | Prometheus firing, Alertmanager active |
| 15:37:07.185 | Internal webhook received firing |
| 15:37:11.715 | After reset, gauge zero and both alert lists clear |
| 15:37:12.183 | Webhook received resolved |

### Historical evidence and limits

* Phase 3 standalone browser navigation and a user-reported Expo Go launch on one physical device. OS unspecified. Phases 4–5 exported 4.3 MB Hermes bundles for Android (40e2ee984ed2257336d10435e862ca79) and iOS (6e38939a81011f0dd947ce42fbaa4be9). Phase 6 repeated both exports. No full physical journey on both platforms was recorded. The narrow browser screenshot is browser evidence only.
* Phase 6.1 tested Groq requests and parameter preservation. See [recorded runs](../../SCORING_MATRIX.md#phase-61-verification). Distinguish historical traces from whatever mode is available on stage.
* Phases 7–8 demonstrated local enforcement. Python dependency remediation, zero Semgrep and pip-audit findings, clean Gitleaks checks, one low Bandit test-marker finding. Trivy backend image gate blocked on 47 high rows across 11 Debian CVEs, zero critical. Five medium JavaScript advisories remain, plus two low Dockerfile findings. Monitoring images outside the backend image gate. Do not claim production clearance.

## Screenshot selection

[Planner desktop](../planner-desktop.png) · [Narrow browser](../planner-mobile.png) · [Live visit](../live-visit.png) · [Departure summary](../visit-summary.png) · [Executive overview](../volt-overview.png) · [Technical dashboard](../volt-technical.png)

## Diagram inventory

Use the PNG on a white slide for reliable text rendering. Use the SVG for compatible viewers. Put the portrait sequence beside the lost-receipt explanation. The first five views show selected implemented paths. Dashed client edges indicate shared imports. Repeated service names connect the two rows of a diagram. The remaining views illustrate [AWS planning](../architecture/DEPLOYMENT_STRATEGY.md) and [ERP design](../architecture/LEGACY_INTEGRATION.md).

| # | Slide subject | Scope | Files |
|---|---|---|---|
| 1 | Local requests and change propagation | Local | [PNG](../architecture/diagrams/01-local.png) · [SVG](../architecture/diagrams/01-local.svg) · [Mermaid](../architecture/diagrams/01-local.mmd) |
| 2 | Web iframe composition and Expo imports | Local | [PNG](../architecture/diagrams/02-clients.png) · [SVG](../architecture/diagrams/02-clients.svg) · [Mermaid](../architecture/diagrams/02-clients.mmd) |
| 3 | WAL capture versus simulator telemetry | Local | [PNG](../architecture/diagrams/03-cdc.png) · [SVG](../architecture/diagrams/03-cdc.svg) · [Mermaid](../architecture/diagrams/03-cdc.mmd) |
| 4 | Copilot and the confirmation boundary | Local | [PNG](../architecture/diagrams/04-agent.png) · [SVG](../architecture/diagrams/04-agent.svg) · [Mermaid](../architecture/diagrams/04-agent.mmd) |
| 5 | Metrics, alert routing and operator view | Local | [PNG](../architecture/diagrams/05-monitoring.png) · [SVG](../architecture/diagrams/05-monitoring.svg) · [Mermaid](../architecture/diagrams/05-monitoring.mmd) |
| 6 | AWS request and stream paths | Proposed | [PNG](../architecture/diagrams/06-aws.png) · [SVG](../architecture/diagrams/06-aws.svg) · [Mermaid](../architecture/diagrams/06-aws.mmd) |
| 7 | Holiday traffic and limits | Proposed | [PNG](../architecture/diagrams/07-peak.png) · [SVG](../architecture/diagrams/07-peak.svg) · [Mermaid](../architecture/diagrams/07-peak.mmd) |
| 8 | Regional promotion and fencing | Proposed | [PNG](../architecture/diagrams/08-dr.png) · [SVG](../architecture/diagrams/08-dr.svg) · [Mermaid](../architecture/diagrams/08-dr.mmd) |
| 9 | Fleet billing outbox and adapter | Proposed | [PNG](../architecture/diagrams/09-erp.png) · [SVG](../architecture/diagrams/09-erp.svg) · [Mermaid](../architecture/diagrams/09-erp.mmd) |
| 10 | Lost receipt and reconciliation | Proposed | [PNG](../architecture/diagrams/10-recovery.png) · [SVG](../architecture/diagrams/10-recovery.svg) · [Mermaid](../architecture/diagrams/10-recovery.mmd) |

Rendered from Mermaid 11.12.2 using Chrome at twice the SVG viewBox dimensions. Keep the source with the exports when revising slides.
