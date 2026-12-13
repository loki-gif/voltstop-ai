# Phase 11.1 · Local verification, 13 December 2026

These results belong to the local account milestone following b5cb73b. No hosted workflow or publication was requested. [Setup and controls](../architecture/PHASE_11_AUTH.md).

| Check | Observed locally |
|---|---|
| Compose setup | Applied 004.sql. Five chargers and four restaurants. Connector and task RUNNING. Publication still contains chargers, restaurants, reservations and visit_events only |
| Backend image, Python 3.12 | Ruff format and lint passed. mypy passed for 20 files. pytest with deterministic BFF configuration passed 67/67 in 75.13 s including 60 existing and seven account tests. Starlette warned about future TestClient httpx support |
| Authorization | Real registration, Argon2id storage, duplicate rejection, invalid login, expiry, rotation, replay, logout, disabled user, profile, session ownership, CSRF, demo isolation and authenticated WebSocket. Garden staff changed preparation timing. Out-of-scope actions denied. First administrator and revocation tested with temporary SQL tables. No permanent bootstrap |
| Concurrency and CDC | Concurrent reservation responses 201 and 409. WAL LSN 39041712 and matching WebSocket event voltstop.public.chargers:0:91. Completed simulation reached 80%, 36 kWh and 1860 seconds saved |
| Frontend | npm run check, lint, test and build passed. Three unit tests including a vault adapter double. Four independent Vite builds. A chunk exceeded 500 kB. Expo dependency check and Android and iOS exports passed. No physical-device security test |
| Chrome | node verify-auth.mjs passed cookie flags, registration, real-account planning, WebSocket ready, profile save, reload rotation, Driver and Café, logout and login. node verify.mjs passed demo planning, competing browser CDC, confirmation and standalone remotes |
| Existing demonstrations | node verify-copilot.mjs and node verify-visit.mjs passed through mobile viewport ordering, delay, takeaway, charging and departure. Mongo tool_runs showed confirmed Groq LLM booking and order actions. A subsequent takeaway suggestion reported provider_error with deterministic fallback and pending confirmation. The manual visit command is separate from accepting that proposal |
| Local health | 12 healthy containers including mobile BFF. Seven Prometheus targets up. node verify-lan.mjs verified allowed and denied origins, five ports and authenticated LAN WebSocket. LAN HTTP remains demo only |
| Security | node security/scan.mjs static found one Bandit low B106 in test_monitoring.py and zero Semgrep findings. dependencies reported zero pip-audit, five npm moderate and five Trivy filesystem medium rows involving css-what and minimatch. Counts overlap. infra failed as enforced with 47 high rows across 11 distinct CVEs, 59 medium, 70 low and 16 unknown across image and configuration. See ignored tmp/security/<job>/summary.json after rerunning. No exemptions added |

For a short demo, register at the shell, plan Oak to Bay, edit the account display name, reload and switch between remotes. Sign out before selecting a demo identity. Use disposable accounts only. Do not show cookies or private session material.
