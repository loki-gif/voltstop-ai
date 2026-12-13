# VoltStop AI

## Local Phase 11.1 · Accounts

[Upgrade, API, roles and recovery](docs/architecture/PHASE_11_AUTH.md) · [Local test evidence](docs/presentation/PHASE_11_EVIDENCE.md)

Run migration 004 before starting the updated stack. At http://127.0.0.1:5173 register a driver or sign in. The separate Demo access section retains Asha, Ravi and Operator for development. Personal mobile login requires a trusted HTTPS BFF. The LAN HTTP endpoint remains demo-only. The published release notes below describe the earlier checkpoint.


## Published release · Phase 10.2

Private repository [loki-gif/voltstop-ai](https://github.com/loki-gif/voltstop-ai) · `master` · [f13770c0423c083883eee487f2f5e74d2d8b826b](https://github.com/loki-gif/voltstop-ai/commit/f13770c0423c083883eee487f2f5e74d2d8b826b)

Fresh installs now seed restaurants before their menu items. The [Phase 10.2 release run](https://github.com/loki-gif/voltstop-ai/actions/runs/48997722869) passed **58/58 hosted integration tests in 67.18 seconds**. **Six of seven jobs passed.** The workflow failed because Trivy blocked the backend image on 47 high-severity findings across 11 Debian CVEs. The high-severity gate remains enforced. See the [job breakdown](SCORING_MATRIX.md#hosted-ci-results) and [unresolved findings](docs/presentation/SECURITY_FINDINGS.md).

**[Final release handoff](docs/presentation/FINAL_HANDOFF.md)** · Start here for the verified demo, fallback slots, service URLs, release limitations and recovery steps.

**Phase 9 handoff** · [Judge walkthrough](docs/presentation/DEMO_SEQUENCE.md) · [Evidence and ten diagrams](docs/presentation/EVIDENCE_PACK.md) · [Scoring matrix](SCORING_MATRIX.md). The [AWS deployment](docs/architecture/DEPLOYMENT_STRATEGY.md) and [utility ERP integration](docs/architecture/LEGACY_INTEGRATION.md) are theoretical designs. The runnable application remains local.

**Smart Stop Planner** answers “Where can I charge and finish lunch before my car is ready?” Enter a journey, battery details, food preferences, budget and dining time. Compare reachable stations on a map and see a minute-by-minute itinerary, remaining margin and time saved. When a kitchen delay or charger fault breaks the plan, review alternatives before committing.

**[Launch the local application](http://127.0.0.1:5173/)** · Plan a journey, confirm a charger and simulated order, monitor a visit and adapt to a delay. No real payment or restaurant transaction occurs.

## Phase 8 · Live monitoring

Start the seeded app as described below. For an existing installation, keep database volumes and rebuild the shared Python image. Use PowerShell at the repository root.

```powershell
docker compose build core
docker compose up -d --no-build --wait core worker bff
powershell.exe -NoProfile -ExecutionPolicy Bypass -File ./mobile-lan.ps1
docker compose --profile monitoring up -d --wait prometheus alertmanager grafana
npm.cmd run build
node serve.mjs
```

Skip the mobile command if you are not using LAN mode. Configure the public Expo LAN host first. Reuse running preview servers. All three monitoring ports are loopback only. [Grafana overview](http://127.0.0.1:3000/d/volt-overview) and [service health](http://127.0.0.1:3000/d/volt-technical) have anonymous Viewer access. Initial admin creation and the login form are disabled. No admin password is required. [Prometheus targets](http://127.0.0.1:9090/targets), [rules](http://127.0.0.1:9090/alerts) and [Alertmanager](http://127.0.0.1:9093) are unauthenticated local demo tools. Do not forward their ports. GRAFANA_URL controls the browser link in Driver operations.

### Demonstrate criterion 8

1. Open both Grafana dashboards. Sign in as the demo operator in Driver and watch recent notifications. Allow 30 seconds for startup and initial samples.
2. In a second terminal run `node monitoring/verify.mjs --groq` on an idle stack. This creates a synthetic reservation, opens a socket, starts acceleration and invokes the operator's A60 fault command. Omit --groq for a provider-independent run. No food order or payment is placed by this script.
3. Watch the fault gauge, the Prometheus firing alert, Alertmanager and the local receiver. The script restores the charger in a finally block and verifies resolution. Reset restores hardware availability. The interrupted visit remains in history. For manual demonstration use the existing operator controls to accelerate a reserved visit, simulate a fault, wait for notification and reset it.
4. Run `node monitoring/dashboards.mjs` after traffic. This checks all provisioned panels through Grafana, opens Chrome and captures both dashboards. A fresh stack without AI, broker or cache activity can legitimately have missing samples. Generate a plan, a live assistant request, a booking and a meal delay before verification.

Optional on an idle stack only, run `powershell.exe -NoProfile -ExecutionPolicy Bypass -File ./monitoring/outage.ps1`. This briefly stops and restores the worker. The simulator will not tick while it is stopped.

```powershell
docker compose --profile monitoring exec -T prometheus promtool check config /etc/prometheus/prometheus.yml
docker compose --profile monitoring exec -T prometheus promtool check rules /etc/prometheus/rules.yml
docker compose --profile monitoring exec -T alertmanager amtool check-config /etc/alertmanager/config.yml
docker compose --profile monitoring ps
docker stats --no-stream
docker compose logs --since 5m --no-log-prefix bff core worker | Select-String 'alert_received|charger.fault|charger.restored'
docker compose --profile monitoring stop grafana alertmanager prometheus
```

For debugging, copy an X-Request-ID from the API response and filter the service logs for that UUID. Use the matching event_staged event_id to locate cdc_processed in worker logs. Agent executions store request_id alongside the existing execution and correlation IDs. Never publish raw logs. See [monitoring design](IMPLEMENTATION_PLAN.md#phase-8-monitoring) and [local evidence](SCORING_MATRIX.md#phase-8-evidence).

## Phase 7 · Automated review

See [SECURITY.md](SECURITY.md) for the local scan commands, release gates, test isolation and remaining demo risks. The [workflow](.github/workflows/review.yml) runs on master pushes, pull requests targeting master and manual dispatch. It needs no Groq key. Compare the [recorded local results](SCORING_MATRIX.md#phase-7-security-evidence) with the hosted run above.

The shared backend image now checks dependencies at build time, removes the runtime package installer and starts without Linux capabilities. Rebuild with `docker compose build core` after changing dependency pins. Keep the ignored environment files private. Use only a trusted LAN for Expo. The demo identity selector allows operator access.

## Phase 6 · Volt AI Copilot

Open **Ask Volt** in Planner or on a selected Driver or Café visit. The same component runs in Expo and the three independent remotes. Planner uses the last submitted form, so submit edits before asking. With no key, a clearly labelled **deterministic** parser handles the demo grammar. Manual planning stays available independently.

For an existing Phase 5 installation, keep the volumes and run from the repository root in PowerShell. For a new checkout, complete backend setup and frontend installation below first.

```powershell
docker compose build core
docker compose up -d --no-build --wait core bff
npm.cmd run build
node serve.mjs
```

Reuse an existing preview process on ports 5173–5176 after rebuilding. Otherwise keep that terminal open and stop it with Ctrl+C. For mobile also run `powershell.exe -NoProfile -ExecutionPolicy Bypass -File ./mobile-lan.ps1` and follow the Expo instructions below.

### Optional provider

Use only the ignored root `.env`. Leave AI_API_KEY blank for offline use. To enable [Groq tool calling](https://console.groq.com/docs/tool-use/overview), set AI_PROVIDER=groq, AI_MODEL=[openai/gpt-oss-20b](https://console.groq.com/docs/model/openai/gpt-oss-20b), AI_BASE_URL=https://api.groq.com/openai/v1 and set AI_API_KEY privately. AI_TIMEOUT_SECONDS=8 controls the provider budget and AI_MAX_TOOL_CALLS=8 caps selection including fallback. AI_PROVIDER=compatible accepts a trusted HTTPS [Chat Completions compatible](https://console.groq.com/docs/openai) base with tool support. Only the BFFs need the key. Recreate the BFF with `docker compose up -d --no-build --wait bff` and rerun the LAN script after configuration changes. Never use EXPO_PUBLIC or VITE for secrets.

Configured status indicates credentials are present. Verify live inference by asking for a plan and checking for **LLM tool selection**, the expected model and successful tools. Provider errors may switch to deterministic mode. The provider receives your question and selected tool results. Avoid sensitive text. Only core data and server explanations appear as recommendations.

### Battery inputs and retries

Use “current battery 30%, target battery 75%” or “40% to 80%”. A lone unlabelled battery percentage prompts a clarification. Current charge supports 0–100% and target charge supports 1–100%. Submitted settings carry forward unless the prompt supplies a change. Vehicle capacity uses kWh and vehicle power uses kW. Check the returned journey and trace before accepting a proposal.

Groq calls share an eight-second default budget and at most one transient retry per message. The server honors Retry-After when it fits. A busy provider may trigger deterministic mode. A trace marked deterministic is fallback evidence only, even when earlier steps used the provider. See [verification](SCORING_MATRIX.md#phase-61-verification).

### Demo on a free A60 slot

Choose Asha, set an unused future departure and press **Plan my stop**. Use the default vehicle. Open Ask Volt and try the following in order.

1. **A** “Plan Oak to Bay 40% to 80% veg under ₹300 Garden” shows the seeded route, timeline and savings.
2. **B** “Find a restaurant that fits” compares feasible meals. Expand **Show tool results**.
3. **E** “Propose a booking A60 Garden” creates a review. Check the interval, then press **Confirm booking**. Ask “Order one meal” and confirm the separate simulated order.
4. **D** “Charging and dining status” reads the linked visit. For a repeatable delay, leave charging scheduled until after the next step.
5. **F** In another browser session use Operations to delay that visit once. Ask “Explain the delay and suggest takeaway”. With default timings the margin changes from −6 minutes to a projected +9 minutes. Decline for now.
6. **C** “Explain conflict” requests a fresh proposal. Confirm takeaway to apply it, refresh the trace, then start charging in Driver. Live visit data updates without model calls on each tick.

The assistant carries forward structured journey preferences and shows the last four turns locally. Repeat a specific port or restaurant in a booking request. It supports one menu line per proposal and switching eligible orders to takeaway. Use Café for a larger cart. Reservation changes, cancellations and arbitrary order edits are unavailable through Copilot. If a confirmation loses connectivity, check the visit and trace before trying again.

## Phases 4 and 5 · simulated visits

### Start or upgrade

From PowerShell in the repository root, use the existing ignored .env or generate one using the backend instructions below. Set SIMULATION_SPEED=36 there if using the original template with a different value. The speed is stored on first visit action. Keep database volumes and secrets. Run setup after building the image so migration 003, menu data, topics and the updated connector are installed.

```powershell
docker compose up -d --wait db redis mongo broker connect
docker compose build core
docker compose run --rm setup
docker compose up -d --no-build --wait core bff worker
# Optional on the configured Wi-Fi with apps/mobile/.env.local
./mobile-lan.ps1
npm.cmd ci
npm.cmd run build
npm.cmd run dev
```

If the preview servers are already running, only rebuild the web bundles and reload. For mobile use the Expo commands below. Restart Metro to pick up changes if it was launched in CI mode. Use Ctrl+C for a foreground web or Expo server. Stop the LAN instance using `./mobile-lan.ps1 -Stop` and the base stack using `docker compose stop`. No reset requires deleting volumes.

### Three-minute demonstration

1. Open [the shell](http://127.0.0.1:5173/) as Asha. Use a fresh time, a 60 kWh car at 40%, 80% target and the default Oak–Bay corridor. Pick River A60 and Garden dine-in. Review the 36-minute window, 31-minute meal and 5-minute buffer. Confirm the reservation. This holds the actual SQL slot.
2. Open Café and verify the short visit ID matches. Add one Garden thali for ₹250 and confirm the simulated order. Use Driver or the planner visit card to follow the same reservation. The history strip selects older visits. A charge-only reservation has no menu.
3. Open [standalone Driver](http://127.0.0.1:5175/) in a second window as Operator. Select the same ID. Confirm **Delay prep +6 min** before charging. The driver sees a six-minute safety shortfall and a takeaway suggestion. Only the driver's explicit confirmation switches the meal. No money or real restaurant transaction is involved.
4. Select **Start simulated charge** as the driver or **Start accelerated demo** as Operator. Start jumps to booked arrival on the simulated clock. Default speed is 36×, so 36 minutes takes about 60 seconds and 45 minutes takes 75 seconds. Real-world duration, demo countdown and simulated elapsed are labelled separately. Pause stops energy delivery while the meal clock advances.
5. While charging, vary ETA as Operator. Shorten ETA increases simulated power, limited to 130% of nominal for demonstration. Extend ETA reduces it. Reset demo controls restores nominal power. Mark ready before prep finishes. Watch the remaining walk, food status, buffer and additional wait update. The meal sequence advances automatically. Allow the charging target and return walk to finish, then confirm **Resume journey**. Departure freezes idle time, energy cost and overlap savings.
6. For the fault demo use a separate fresh reservation. Start charging, inject a fault and use **Reset demo controls** on the faulted visit. Recovery restores charger health. It retains the interrupted history and all commitments. Repeat with a new future slot. There is no destructive global reset.

**Demo scope.** The server enforces ownership and operator roles. Anyone with access to the local demo login can select a seeded identity, including Operator. Keep the demo on a trusted network. One simulation can charge per driver and port. Each reservation permits one session and one order. Changes are limited to confirmed takeaway before readiness. Menu prep uses the longest selected item. Physical slot claims are never silently extended. The clock may simulate an overrun. Saved time measures overlap with the plugged-in interval, including pauses. Using a later ETA does not change the tariff.

### Verification commands

Use an idle demo stack without concurrent driver activity. Run these **sequentially** because tests share the simulated A60 port. They add visit history and temporarily change price or health. Keep the four web servers running for Chrome.

```powershell
docker compose run --rm setup ruff format --check --no-cache
docker compose run --rm setup ruff check --no-cache
docker compose run --rm setup mypy --ignore-missing-imports --cache-dir=/tmp/mypy .
docker compose run --rm setup pytest -q -s -p no:cacheprovider --tb=short
node verify.mjs
node verify-visit.mjs
node verify-lan.mjs
docker compose exec broker rpk group describe voltstop-audit-v1
docker compose ps
```

See [event contracts and deterministic scheduling](IMPLEMENTATION_PLAN.md) and [verification evidence](SCORING_MATRIX.md). The original planner and catalog remain available alongside visit controls.

Target submission is 13 December 2026 at 17:00 IST (assumed, verify with organizers).

## Start here

- [Product scope and demo](PROJECT_SPEC.md)
- [Architecture, contracts and build sequence](IMPLEMENTATION_PLAN.md)
- [Acceptance tests and judging evidence](SCORING_MATRIX.md)
- [Contributor instructions](AGENTS.md)
- [Configuration template](.env.example)

## Phase 3 · web and mobile

[Open VoltStop AI](http://127.0.0.1:5173/) with the Phase 2 stack running. Choose Asha and **Open planner**. A default future journey loads automatically. The vehicle settings expand under the connector button. Pick River and Garden to see a 36-minute charge with 31 minutes saved. Review the proposal, then confirm explicitly. This creates a real local SQL reservation. Use a different future departure to repeat the demo.

### Windows web startup

Use Node 26.15.0 and npm 11.21.3 from the repository root. The tested Vite setup serves production bundles to avoid SVG incompatibilities in the development optimizer. Rebuild after edits. Do not start a second copy on occupied ports.

```powershell
npm.cmd ci
npm.cmd run build
npm.cmd run dev
```

The last command starts four loopback preview servers. Stop the foreground launcher with Ctrl+C. For isolated builds use the following commands. Each server command runs in its own terminal as an alternative to the combined launcher.

| App | Build | Serve | Address |
|---|---|---|---|
| Shell | `npm.cmd run build -w shell` | `npm.cmd run dev -w shell` | [5173](http://127.0.0.1:5173/) |
| Planner | `npm.cmd run build -w planner` | `npm.cmd run dev -w planner` | [5174](http://127.0.0.1:5174/) |
| Driver | `npm.cmd run build -w driver` | `npm.cmd run dev -w driver` | [5175](http://127.0.0.1:5175/) |
| Café | `npm.cmd run build -w cafe` | `npm.cmd run dev -w cafe` | [5176](http://127.0.0.1:5176/) |

Each app has an independent HTML entry and dist directory. The shell loads only the active feature in a titled iframe. It verifies the frame source and origin before passing an in-memory demo session and journey context through postMessage. Remotes accept the shell at exactly http://127.0.0.1:5173. Use that hostname consistently. Remotes also support standalone login. Only run trusted code on these local ports. Reloading clears the token. Production would need scoped session exchange.

Each active remote calls the BFF through its same-origin /api HTTP and WebSocket proxy. CORS was left restricted. A live availability hint causes a fresh plan, catalog and history read and invalidates open reviews. No booking is submitted by refresh. The shell retains the last applied journey and selection across tabs. No database credentials enter the browser.

### Mobile

Expo SDK 58.1.3, React Native 0.88.2, React 19.3.0, React Native Web 0.21.4 and SVG 15.16.0 are locked. The Expo entry imports all three feature components directly, with shared packages/api, packages/ui and packages/features. Only the browser uses Leaflet and iframe composition.

Set EXPO_PUBLIC_API_URL in the ignored apps/mobile/.env.local file to http://<Wi-Fi IPv4>:8000. The shared client derives ws://<Wi-Fi IPv4>:8000/api/v1/events. Use a trusted network only. The opt-in Docker overlay starts a second BFF using the same local image, with explicit development CORS origins and a Wi-Fi-only binding. It leaves the original loopback listener running. After changing addresses rerun setup below and restart Metro. Stop the additional listener with `./mobile-lan.ps1 -Stop`.

```powershell
./mobile-lan.ps1
node verify-lan.mjs
```

```powershell
Set-Location apps/mobile
$env:REACT_NATIVE_PACKAGER_HOSTNAME = ([Uri](((Get-Content .env.local | Where-Object { $_ -match '^EXPO_PUBLIC_API_URL=' }) -split '=',2)[1])).Host
npx.cmd expo start --lan
```

Use an SDK-compatible Expo client. Windows cannot run the iOS simulator. Cleartext LAN transport is for development only. Use HTTPS when required by device policy.

### Verification

```powershell
# From the root, with web servers running for e2e
npm.cmd run check
npm.cmd run lint
npm.cmd test
npm.cmd run e2e
Set-Location apps/mobile
npx.cmd expo install --check
npx.cmd expo-doctor
npx.cmd expo export --platform android --platform ios --max-workers 2
```

The Playwright check uses installed Chrome, writes viewport captures under tmp and creates a local future reservation. The [scoring matrix](SCORING_MATRIX.md) records the tested scope.

### Contract limits

The BFF fixes origin and destination to Oak and Bay and supplies vehicle defaults in OpenAPI. Saved profiles, geographic coordinates, cancellation and live restaurant transactions are unavailable. Leaflet uses CRS.Simple for an interactive local schematic. The native schematic uses the same drawing. Seeded planning works without external services when the local stack is running.

## Windows preflight

Run from the repository root in PowerShell. These checks do not start services.

```powershell
git status --short --branch
git remote
git --version
node --version
npm.cmd --version
py -0p
py -3.12 --version
git check-ignore -v --no-index .env .env.local node_modules/example .venv/example
```

## Run the Phase 2 backend

Docker Desktop with Linux containers and Compose is sufficient. The host reported 8,004,472,832 bytes of engine memory. Python 3.12 runs inside the image. Only the BFF is published, on loopback. These are local demo identities with no password challenge. Do not expose the stack publicly.

From the repository root, generate secrets once on a fresh checkout. Preserve the existing .env when reusing database volumes. Only the four keys below are consumed from .env in this phase. The other template entries are for future integrations.

```powershell
if (!(Test-Path .env)) {
  $rng = [Security.Cryptography.RandomNumberGenerator]::Create()
  $lines = foreach ($key in 'POSTGRES_PASSWORD','CDC_PASSWORD','CORE_SERVICE_TOKEN','APP_PASSWORD') {
    $bytes = New-Object byte[] 32
    $rng.GetBytes($bytes)
    "$key=$([Convert]::ToBase64String($bytes))"
  }
  Set-Content -Encoding ascii .env $lines
}
docker compose up -d --wait db redis mongo broker connect
docker compose build core
docker compose run --rm setup
docker compose up -d --wait --no-build core worker bff
docker compose ps
```

The services use one shared Python image. Rebuild core after source edits. Setup applies numbered SQL migrations once, seeds missing rows, creates broker topics and registers the pgoutput connector. Repeat setup to verify seed idempotency. Wait for all eight services to be healthy. Stop with `docker compose stop` and resume with `docker compose start`. Keep named volumes and .env together.

### Try the planner

Open [interactive API docs](http://127.0.0.1:8000/docs) or [OpenAPI JSON](http://127.0.0.1:8000/openapi.json). The PowerShell example below uses the seeded Oak to Bay route and a future departure. The demo has five charging ports across three stations. Only River and Hill have restaurant data.

```powershell
$api = 'http://127.0.0.1:8000/api/v1'
$login = Invoke-RestMethod "$api/demo/sessions" -Method Post -ContentType application/json -Body '{"identity":"asha"}'
$headers = @{Authorization="Bearer $($login.token)"}
$journey = @{departure_at=[DateTime]::UtcNow.AddHours(1).ToString('o'); preferences=@('veg')} | ConvertTo-Json
$plan = Invoke-RestMethod "$api/plans" -Headers $headers -Method Post -ContentType application/json -Body $journey
$plan.ports
$url = "$api/plans/$($plan.plan_id)"
$choice = '{"charger":"A120","restaurant":"Garden"}'
Invoke-RestMethod "$url/preview" -Headers $headers -Method Post -ContentType application/json -Body $choice | ConvertTo-Json -Depth 8
$proposal = Invoke-RestMethod "$url/proposals" -Headers $headers -Method Post -ContentType application/json -Body $choice
$proposal | ConvertTo-Json -Depth 8
```

Review the quote. Only run this second block to confirm the charger within 120 seconds. The restaurant is advisory. If the slot is occupied, select a free port or change departure.

```powershell
$headers['Idempotency-Key'] = [guid]::NewGuid().ToString()
Invoke-RestMethod "$api/proposals/$($proposal.id)/confirm" -Headers $headers -Method Post -ContentType application/json -Body '{"confirmed":true}'
Invoke-RestMethod "$api/history" -Headers $headers
```

### Verify the stack

The suite creates demo bookings and temporarily adds one paise to A60, restoring it in a finally block. Use a local demo database only. Tests run inside the setup container for direct SQL access. The BFF receives no database credentials.

```powershell
docker compose run --rm setup ruff format --check --no-cache
docker compose run --rm setup ruff check --no-cache
docker compose run --rm setup mypy --ignore-missing-imports --cache-dir=/tmp/mypy .
docker compose run --rm setup pytest -q -s -p no:cacheprovider
docker compose exec connect curl -fsS localhost:8083/connectors/voltstop/status
docker compose exec db psql -U postgres -d voltstop -c "SELECT slot_name,active,confirmed_flush_lsn FROM pg_replication_slots"
docker compose logs --tail 10 worker
```

Connect to `ws://127.0.0.1:8000/api/v1/events` and send the raw demo token in the first text frame. After ready, availability.changed frames carry an event ID and table. Refetch the plan preview on changes. The consumer stores redacted WAL metadata in MongoDB, advances the Redis catalog generation and publishes hints. Only GET /chargers is cached. Planner checks and booking writes use current SQL state.

## Recorded browser evidence

[Live visit](docs/live-visit.png) and [mobile viewport summary](docs/visit-summary.png) show the delayed kitchen and confirmed takeaway path. It saved 22 minutes. The original on-time dine-in scenario saved 31 minutes. Alerts and CI are future work.
