# Implementation plan

The Smart Stop Planner is the default experience. This document describes the target architecture. See [Phase 2 evidence](SCORING_MATRIX.md#phase-2-evidence) and [runnable commands](README.md#run-the-phase-2-backend) for the implemented subset.

Phase 2 runs both FastAPI services and the worker inside Compose. It uses psycopg with transactional numbered SQL migrations. A single backend image contains separate entry points. The seeded corridor has fixed route legs. POST /plans returns current estimates and marks occupied candidates. POST /plans/{id}/preview returns meal options and a timeline. Immutable plan inputs and a fresh quote comparison protect the charger-only proposal. The worker records CDC metadata in MongoDB and sends public refresh hints.

## Implemented Copilot · Phase 6

The Phase 2 description above is historical. Visits, orders, telemetry and tool execution are implemented in later slices. See [setup and demonstration](README.md#phase-6--volt-ai-copilot).

```mermaid
sequenceDiagram
  participant UI as Shared Copilot
  participant B as FastAPI BFF
  participant P as Optional Groq provider
  participant C as Core
  participant M as MongoDB
  UI->>B: Authenticated message, journey, optional visit
  B->>C: Resolve identity
  loop Within remaining call budget
    opt Provider enabled
      B->>P: Prompt, schemas and compact tool results
      P-->>B: Proposed function calls
    end
    B->>C: Validated reads or previews
    C-->>B: Authoritative facts
  end
  B->>M: Record execution and private pending action
  B-->>UI: Grounded cards, trace and optional review
  UI->>B: Explicit decision
  B->>M: Atomically claim owner's pending trace
  opt Confirmed and unexpired
    B->>C: Revalidate and commit using execution ID
  end
  B->>M: Record outcome
```

All routes below require demo bearer authentication under `/api/v1/assistant`.

| Method and path | Contract |
| --- | --- |
| GET /status | Provider, model, enabled flag and call limits. No credential or provider probe. |
| POST /messages | Nonblank message up to 600 characters, Journey object and optional visit_id. Returns answer, journey, preview, menu, visit, proposal and trace. |
| GET /traces/{id} | Owner-scoped execution excluding private_action. Another driver's ID returns 404. |
| POST /traces/{id}/decision | Strict boolean confirmed. Decline consumes the proposal. Stale or duplicate decisions can return 409. |

The [registry](backend/copilot.py) rejects unknown names and extra fields. Journey tools are vehicle, requirements, stations, compatibility, arrival, duration, restaurants, schedule, itinerary and propose_booking. Visit tools are menu, propose_order, charging, dining, conflict, alternatives and propose_change. The first matching feasible option in core route order wins. The provider selects tools and arguments. Server templates, typed cards and the existing timeline render facts. Free-form model prose cannot override times, prices or availability. Provider failure discards partial choices while retaining the consumed call budget. The offline parser supports the seeded prompts and has limited language coverage.

Events refresh current visit data through the existing feed. Explanations and takeaway reviews run on request. The model cannot confirm a write. Booking uses the core quote deadline. Order and takeaway previews execute the same core command inside a rolled-back transaction. Reviews expire after 120 seconds and carry the visit revision. PostgreSQL owns the final write. MongoDB and SQL have separate transactions. Reconcile processing or uncertain decisions with visit history after interruption.

MongoDB voltstop.tool_runs records UUID, owner, plan or visit correlation, UTC creation, model, mode, validated arguments, durations, structured summaries, error category, action and confirmation. Prompts, bearer headers, provider secrets and model reasoning are excluded. Tool outputs are data only. No generic HTTP, SQL, execution or confirmation tool is exposed.

### Phase 6.1 guardrails

The BFF resolves numeric instructions before tool selection. It binds them to the submitted Journey, keeps the same values on fallback and validates the merged object. A requirements call cannot replace these numbers with model guesses. Ambiguous percentage requests return a clarification without executing any tools. Core still computes energy, durations, fit and price.

The provider checks complete tool batches against the registry and validates JSON arguments before execution. A successful itinerary can end planning without an extra completion call. Booking requests still need a proposal. Each execution can retry once for transport failures or HTTP 408, 429, 500, 502, 503 and 504. Retry-After accepts seconds or an HTTP date. Delays outside the remaining budget lead to fallback. Invalid calls and permanent client errors do not retry. Sanitized provider_failures on the same execution record capture the category, delay and retry decision. Logging uses the execution UUID, category and retry flag.

## Implemented visit loop · Phases 4 and 5

The following describes the running implementation. The remaining design sections are the target roadmap.

```mermaid
sequenceDiagram
    participant UI as Driver or operator
    participant B as BFF
    participant C as Core
    participant P as PostgreSQL
    participant K as Redpanda
    participant W as Worker
    UI->>B: Confirm command, revision and retry key
    B->>C: Authenticated request
    C->>P: Commit visit snapshot and event rows
    P->>K: Debezium pgoutput via voltstop_slot
    loop About once per second
        W->>C: Private clock tick
        C->>P: Persist crossed transitions only
        C-->>W: Computed progress
        W->>K: voltstop.telemetry
    end
    K->>W: Consume telemetry and WAL changes
    W->>W: MongoDB upsert and Redis publish
    W-->>B: Scoped refresh hint via Redis
    B-->>UI: WebSocket visit.changed then authorized refetch
```

### State and commands

Migration 003 uses one visits row keyed by reservation ID. Its PostgreSQL JSONB state holds a single session UUID, watt-second anchor, speed, simulated elapsed seconds, wall epoch, final charge and optional order UUID, immutable priced line snapshots and meal milestones. The reservation links the plan via its confirmed proposal. menu_items is relational. visit_events and visit_commands persist the transition log and retry payloads. Partial unique indexes exclude concurrent charging or paused visits for the same charger or driver.

GET /api/v1/visits returns owned summaries and the latest 30 authorized transition records. Operators see all. GET /api/v1/visits/{reservation_id}/menu uses the booked restaurant. POST /api/v1/visits/{reservation_id}/commands takes Idempotency-Key and JSON with action, revision and confirmed=true. For order, add a cart mapping menu IDs to quantities, total_paise and takeaway. Identical retries return current state without repeating the operation. Reject modified payloads, stale revisions, unowned IDs, invalid transitions and mismatched prices. The core serializes commands by reservation advisory lock and locks the charger. Only the worker calls POST /internal/v1/clock with a service token.

Driver actions include order, takeaway before readiness, start, pause, resume, stop and leave. Operator-only commands are accelerate (start), delay (+360 simulated seconds), ready, faster, slower, fault and reset. Fault interrupts the session. Reset restores port health while retaining history. Neither action moves a reservation. All identities are seeded demo roles.

### Time and scheduling

A confirmed start simulates arrival at the booked slot. The virtual clock advances even when charging pauses. Integrate effective kW × 1000 × elapsed seconds, clamp to requested energy, divide by 3,600,000 for kWh and round the tariff to integer paise. Freeze cost at the terminal transition. Count idle from terminal time until confirmed departure. The slower/faster demo deliberately perturbs simulated power, up to 130% of original effective power. A virtual overrun is advisory and never extends SQL slot claims.

The kitchen starts after the outbound walk. Cart items prepare concurrently using the longest prep time. Early readiness cannot start dining before arrival. Takeaway removes dining. For each snapshot subtract unfinished meal and walking seconds and the applicable buffer from remaining charge to obtain margin. Negative margin warns of a conflict. Extra wait excludes buffer. Show alternatives without changing the commitment. Savings measure elapsed overlap of the meal trip with the plugged-in visit, including pauses. Stop departure freezes the result.

### Event contracts

PostgreSQL inserts visit_events in the same transaction as the authoritative state. Debezium captures them on voltstop.public.visit_events with UUID, visit correlation ID, driver, revision, kind and at_time. Kinds include charging.started, charging.paused, charging.resumed, charging.eta_changed, charging.target, charging.completed, charging.stopped, charger.fault, charger.restored, food.created, food.preparing, food.delayed, food.ready, food.takeaway, dining.started, dining.completed, food.returned, itinerary.replanned and visit.closed. Replanning is computed synchronously in core. Consumer lag cannot overwrite newer advice.

The independent voltstop.telemetry topic carries charging.progress snapshots with session_id, visit ID, elapsed, revision, driver, kWh, kW, remaining seconds, cost and battery. MongoDB events deduplicate CDC by topic/partition/offset and telemetry by session/revision/elapsed. Public charger changes advance Redis catalog generation. Visits bypass cache. Private WebSocket hints carry event_id, visit, revision and kind. Only the owner and demo operator receive them. The UI requests current state, discards superseded responses and reconciles every five seconds for missed hints. Broker telemetry is best effort. Durable business transitions remain in SQL.

## Runtime boundaries

```mermaid
flowchart LR
  Shell[Web shell] --> D[Driver web app]
  Shell --> C[Café web app]
  Shell --> F[Smart Stop Planner]
  F --> B
  K --> G[Route and place adapters or seeds]
  D & C & Native[Expo native] --> B[FastAPI BFF]
  B -->|private REST| K[FastAPI core]
  B --> R[(Redis)]
  B --> A[AI orchestrator in BFF]
  A -->|typed calls| K
  K --> P[(PostgreSQL)]
  P -->|logical WAL| DBZ[Debezium Connect]
  DBZ --> RP[Redpanda]
  RP --> W[Worker]
  W -->|telemetry| M[(MongoDB)]
  A -->|tool audit| M
  W -->|evict and publish| R
  R -->|Pub/Sub| B
  B -->|WebSocket| Shell & Native
  W -->|simulation ticks| K
```

- npm workspaces with apps/shell, apps/planner-web, apps/driver-web, apps/cafe-web and apps/mobile. Separate Vite entry points, build scripts, outputs and runtime URLs. Compose iframe remotes with accessible titles, load timeout, handshake and fallback links. Each runs standalone. Shell owns navigation, identity selection and socket, forwards versioned refresh hints via postMessage with exact origin, source and schema checks. Exchange single-use audience-bound session codes for short-lived credentials, never tokens in URLs. Standalone apps open their own socket.
- packages/planner, packages/driver, packages/cafe, packages/ui and packages/api share React Native screens, accessible controls and typed client. Alias react-native to react-native-web in web builds. Native imports features directly. Put operations and history in driver initially. Iframes minimize bundler coupling. Avoid adding federation unless required by judges.
- services/bff aggregates dashboard reads, manages demo sessions, validates tokens and limits requests. services/core uses SQLAlchemy, Alembic and psycopg. Only core writes business tables. Authenticate BFF and worker requests privately and verify actor roles and ownership in core. Bind local infrastructure to loopback. Disable demo login outside development.
- Prefer Python 3.12, PostgreSQL 16, Redis 7 and MongoDB 7 as initial targets. Resolve supported patch releases, image tags, Debezium PostgreSQL connector and Redpanda compatibility by smoke test before locking. Pin all images and dependencies. No floating latest tags.
- [Expo SDK table](https://docs.expo.dev/versions/latest/#each-expo-sdk-version-depends-on-a-react-native-version) lists SDK 58, React Native 0.88, React 19.3.0, React Native Web 0.21.0 and Node minimum 22.13.x. [Expo setup](https://docs.expo.dev/get-started/create-a-project/) requests LTS. [Node releases](https://nodejs.org/en/about/previous-releases) list 26 and 24 as LTS. Try installed 26.15.0 first, fall back to 24 LTS if tooling fails. Verify registry availability and device client support before locking. From apps/mobile run `npx expo install --check`, `npx expo-doctor`, `npx expo export --platform all` and `npx expo start`. Test both Vite apps separately. Windows needs a compatible physical iPhone or external Apple build/runtime for iOS proof.

## Planner architecture and map compatibility

Keep scheduling in a pure Python core module shared by the BFF-facing core endpoints and worker-triggered recalculations. Add no new services. The planner remote owns journey inputs, map, station ranking, meal cards, charge estimate, two-lane timeline, savings and assistant panel. Pass plan ID and revision to driver and café via the shell. Re-fetch authorized state. Register the planner origin and runtime URL during implementation.

- [Leaflet](https://leafletjs.com/examples/quick-start/) uses a DOM container. Isolate it in a web map component. Use a shared schematic route with selectable markers on native and offline, with a list alternative. Follow [OSM tile policy](https://operations.osmfoundation.org/policies/tiles/) for visible attribution, Referer and caching. Never bulk download public tiles. Offline uses seeded geometry without public tiles.
- Resolve locations via seeded names or map pins first. Optional explicit text lookup via [Nominatim](https://operations.osmfoundation.org/policies/nominatim/) requires app identification, caching, at most one request/second across the app and no public autocomplete. Explain third-party coordinate sharing before online lookup.
- Use [OSRM](https://project-osrm.org/docs/v5.24.0/api/) driving geometry to shortlist registered stations near the route, then route via each candidate for actual leg durations and detours. Use longitude,latitude at the provider boundary. Verify a foot-profile endpoint separately for each walking direction. Changing a URL alone cannot enable pedestrian routing. Use seeded walks or mark unknown paths unverified and exclude them from fits.
- Query [Overpass](https://dev.overpass-api.de/overpass-doc/en/preface/commons.html) for nearby restaurant and café nodes, ways and relations only after station selection. Deduplicate by OSM type and ID, retain attribution and fetch time. No assumption that a listed venue accepts orders. Attach clearly marked demo service data separately. Only managed ports support reservations.
- Bound queries, timeouts and retry counts. Cache normalized route and place lookups separately in Redis subject to provider policy. On timeout, 429 or missing data offer the labelled seeded corridor, never silently substitute another journey. Verify tiles, attribution, OSRM units and profiles, Overpass results and native isolation with smoke tests before adopting live providers. Documentation review only so far.

## Deterministic planner

1. Normalize to UTC and whole seconds. Validate finite positive capacity, consumption and power, percentages in range, nonnegative budget and buffer, positive dining duration and distinct endpoints. Take departure plus routed first-leg seconds for station ETA. Arrival Wh = floor(capacity Wh × current % / 100) minus ceiling(first-leg km × Wh/km). Reject negative arrival energy, target at or below arrival and insufficient target energy for the second leg. Show estimated arrival percentage without using its rounded value in calculations.
2. Compute duration from arrival Wh to target Wh at the lower of vehicle and available port power. Use the first feasible contiguous booking window covering the full charge. Start at arrival or later availability, end at start plus charge seconds. Round claims outward to quarter hours. Display waiting separately. Destination ETA = departure from station plus routed second-leg duration.
3. Filter by dietary constraints, budget, service availability and fit. Compute slack seconds = charge − outbound − prep − dining − return − buffer. Accept zero. Rank feasible options by preference match, earliest destination arrival, then cost and stable ID. Offer separately evaluated takeaway with zero dining. Never drop required dietary filters.
4. Emit ordered intervals with start, end and lane. For simultaneous starts, sequential seconds = charge + meal and combined seconds = max(charge, meal). Savings = sequential minus combined. For later starts use the actual span from plug-in to last finish and clamp savings to zero. Compare identical travel and queue times, exclude buffer from work. Label projected versus realized savings.
5. Use unaccelerated journey seconds for all planner calculations. In demo mode advance a shared virtual visit clock for charging, walking, cooking and dining. Convert to display speed only at playback. Keep authorization expiry and SQL claims on real time. Use an explicit seeded “arrive now” scenario for live booking demos, never start a future booking early.

## Persistence and invariants

Use UUID keys, timestamptz, row versions and integer paise. Foreign keys follow the named parent. Index user histories by user and descending creation time.

| Store | Shape and rules |
|---|---|
| PostgreSQL | stations(id, name, lat, lon, source), chargers.station_id, vehicles.wh_per_km. restaurants(id, source, external_id, name, lat, lon, fetched_at), demo_service(restaurant_id, tags, available, prep_seconds, version). Link menu_items and orders to restaurant_id |
| PostgreSQL | plans(id, user_id, origin, destination, departure_at, vehicle_snapshot, current_pct, target_pct, preferences, budget_paise, dining_seconds, buffer_seconds, station_id, charger_id, restaurant_id, reservation_id, order_id, revision, state). plan_revisions(plan_id, revision, route_legs, walk_seconds_each_way, timeline, savings_seconds, reason, input_versions) with unique plan and revision pair |
| PostgreSQL | sessions.effective_kw, orders.ready_at and actual_ready_at, proposals.plan_revision. Store immutable quote and timing inputs per revision. Restrict precise location access and expire draft plans after the demo |
| PostgreSQL | users(id, role, name), vehicles(id, user_id, connector, capacity_wh, max_kw), chargers(id, site, connector, kw, paise_per_kwh, health, version) |
| PostgreSQL | reservations(id, user_id, vehicle_id, charger_id, start_at, end_at, initial_pct, target_pct, rate_snapshot, status), slot_claims(charger_id, slot_start, reservation_id) with primary key (charger_id, slot_start) |
| PostgreSQL | sessions(id, reservation_id unique, start_at, end_at, delivered_wh, eta, status, version), bills(id, session_id unique, energy_paise, issued_at) |
| PostgreSQL | menu_items(id, name, price_paise, prep_seconds, available), orders(id, user_id, session_id, prep_at, ready_at, status, total_paise), order_lines(order_id, item_id, qty, unit_paise) |
| PostgreSQL | requests(actor_id, operation, key, payload_hash, result_id) unique per actor, operation and key. proposals(id, user_id, action, args, quote_hash, expires_at, state) |
| MongoDB | telemetry keyed by session_id and version with observed_at, battery_pct, delivered_wh and power_kw. tool_runs keyed by run_id and step with tool, pseudonymous actor, duration, outcome and proposal_id. Index by session/time and run/step, apply bounded retention |

Lock charger first for booking, start and fault. Validate connector, health, quote and interval under lock. Claim each aligned quarter hour in [start,end) in one transaction. Roll back all claims on uniqueness conflict. Enforce one active session per charger through locked transitions and one per reservation by constraint. Release claims on terminal states. Serialize retries using the requests key in the same transaction, return original result for matching payload and 409 for changed payload. Race test with independent database connections.

Use min(vehicle, port) kW at constant power. Required Wh = capacity Wh × percentage gap / 100. Duration in seconds = ceiling(Wh × 3.6 / kW). Bill = round half up(delivered Wh × tariff / 1000). Cap energy at target and elapsed time at slot end. A 60 kWh car from 20% to 80% at 60 kW needs 36 kWh and 36 minutes. At ₹20/kWh this costs ₹720. Use the shared visit clock described above. Worker sends idempotent ticks from elapsed time, never increments blindly. For planner meals schedule prep after walking out. For café pickup schedule prep at max(now, ETA minus prep duration).

## BFF contract

Prefix /api/v1. JSON, bearer authentication after demo login, OpenAPI schemas, ISO 8601 UTC. Responses use resource objects with id and status where applicable, lists use {items,next_cursor}. Errors use {code,message,request_id,details}. Return 200 reads/transitions, 201 creation, 401 missing identity, 403 denied role, 404 unknown or inaccessible resource, 409 conflict, 422 invalid inputs, 429 throttled, 503 dependency unavailable. Require Idempotency-Key on business writes.

| Method and route | Request → result |
|---|---|
| POST /plans | origin, destination, departure_at, vehicle_id, capacity_wh, current_pct, target_pct, wh_per_km, preferences, budget_paise, dining_seconds, buffer_seconds → plan_id, revision, source, route, ranked stations with ETA, arrival Wh, charge seconds, cost and exclusions |
| GET /plans/{id}/restaurants?station_id= | → sourced places, simulated service, menu, directional walk seconds, fit and reasons |
| POST /plans/{id}/preview | revision, charger_id, restaurant_id optional, meal_mode, lines → new advisory revision, timeline, slack, savings, alternatives and conflicts |
| GET /plans/{id}, POST /plans/{id}/replan | read latest or recompute with expected revision → current itinerary and change reason |
| POST /plans/{id}/proposals | revision, action, selected IDs, quantities or replacement interval → expiring review card for book, change, cancel or order |
| PUT /ops/orders/{id}/progress, PUT /ops/sessions/{id}/power | operator-only simulated delay_seconds or ready state, effective_kw → versioned state |
| POST /demo/sessions | seeded identity → token, role, expiry |
| GET /dashboard | → vehicle, next booking, session, order and availability summary |
| GET /chargers?connector=&start_at=&end_at= | → port cards, health, price, availability and version |
| POST /estimates | vehicle_id, charger_id, initial_pct, target_pct → Wh, seconds, cost and suggested interval |
| POST /reservations | estimate inputs, start_at, end_at, quoted_rate → booking |
| POST /reservations/{id}/cancel or /reservations/{id}/start | empty body → cancelled booking or new session |
| GET /sessions/{id}, POST /sessions/{id}/stop | → progress, ETA and accrued or final bill |
| GET /menu, POST /orders | read menu or submit session_id and lines of item_id and qty → priced order with schedule |
| GET /history?cursor= | → owned bookings with sessions, bills and orders |
| POST /assistant/messages | message and conversation_id → answer and optional proposal card |
| POST /proposals/{id}/confirm or /proposals/{id}/decline | empty body → committed result or declined state |
| GET /ops, PUT /ops/chargers/{id}/health, POST /ops/orders/{id}/collect | operator snapshot, health and reason → updated port, or collection → updated order |
| WS /events | authenticate first frame before subscribing → scoped refresh hints and operator events |

Private core /internal/v1 mirrors resource operations and adds worker tick and proposal persistence. BFF combines reads and owns external transport. Expose /health/live, /health/ready and private /metrics per process. Generate typed clients from checked OpenAPI when stable.

Manual and AI planner actions share the proposal gate. Direct booking, cancellation and order routes require an explicitly confirmed matching proposal and use the same transaction handler. On change, lock old and new ports in stable ID order and atomically replace claims, retaining the original on conflict. Reject stale plan revisions with 409.

Model tools are interpret_preferences, find_route_stations, estimate_arrival_charge, discover_restaurants, evaluate_fit, build_itinerary, explain_conflict, suggest_alternatives, propose_change, search_chargers, estimate, list_menu, propose_booking and propose_order. Validate strict schemas, limit steps and timeouts, redact tool logs. Only the authenticated UI confirmation route can execute a stored proposal. Lock proposal, verify actor, expiry, state and live price/availability, then commit mutation and consumption atomically. Changed terms require fresh confirmation. A retry with the same key returns the recorded outcome. No provider key means manual workflow only.

## Change propagation and cache

```mermaid
sequenceDiagram
  participant UI
  participant BFF
  participant Core
  participant PG
  participant Connect
  participant Broker
  participant Worker
  UI->>BFF: Reserve with idempotency key
  BFF->>Core: Authenticated command
  Core->>PG: Commit booking and claims
  Core-->>BFF: Booking
  BFF-->>UI: Evict affected cache and return 201
  PG-->>Connect: WAL via pgoutput
  Connect->>Broker: Row change keyed by primary key
  Broker->>Worker: Consumer group delivery
  Worker->>Worker: Upsert telemetry where applicable
  Worker-->>BFF: Redis invalidation and refresh hint
  BFF-->>UI: Scoped socket event then refetch
```

Enable logical WAL, dedicated least-privilege replication user, publication for chargers, reservations, sessions and orders, persistent slot and Connect offsets. Use one Redpanda node, one Connect worker and replication factor one locally. Topics voltstop.public.TABLE. Observe connector lag and retained WAL. Treat initial snapshot reads as baseline. Handle deletes and tombstones. Keep business writes independent of the broker.

Cache only shared availability, keyed by normalized interval, connector and site generation, TTL 15 seconds. Increment generation on successful command and relevant CDC record. Capture generation before filling to avoid stale repopulation. Bypass on Redis failure. Always validate writes in SQL. Consumer commits offsets after required processing. Upsert telemetry by session/version, tolerate repeated evictions and deduplicate hints by topic/partition/offset. Send {event_id,type,resource_id,version,occurred_at} only to authorized subscribers. Re-fetch after reconnect or Redis recovery. Keep a manual refresh path during outages.

## Event-driven itinerary updates

```mermaid
flowchart LR
  Changes[Port fault or booking change / session ETA / prep delay or ready] --> SQL[Core SQL commit]
  SQL --> WAL[Debezium WAL]
  WAL --> Broker[Redpanda]
  Broker --> Worker[Existing worker]
  Worker --> Recalc[Core recompute affected plans]
  Recalc --> Revision[Persist advisory revision]
  Revision --> Push[Redis and BFF WebSocket]
  Push --> Planner[Planner refresh and conflict notice]
```

Include demo_service in the publication. Match charger and reservation changes to candidate stations and time intervals, session changes to the linked booking and kitchen changes to restaurant or order. Worker calls private POST /internal/v1/plans/reconcile with source key and version. Lock plan, reload latest inputs, ignore duplicates and stale versions, coalesce ticks and persist only material changes. Exclude plan tables from the input publication to avoid feedback loops. Retry delivery of the latest revision on replay. Push plan.updated or plan.conflict with plan_id, revision and reason to the owner. Reconcile on reconnect.

Calculate remaining charge from current energy, effective power and remaining booking limit. Flag a missed battery target separately. Subtract completed activities, count only unfinished walking or dining, replace waiting with revised prep remaining and set waiting to zero on readiness. If progress is unknown show estimates conservatively. On negative slack, show shortfall, alternative fits or takeaway and a no-meal option. Faults block starts and interrupt unsafe sessions. Never mutate a booking or order through replanning. Keep failed changes visible and require fresh confirmation.

## Delivery order and gates

1. **Design** — these seven files. No runtime changes.
2. **Offline planner and reservation slice** — first test a seeded corridor, route energy, exact-fit timing, timeline and savings in Python, then integrate plan preview and confirmation. Backend setup — locate Python 3.12, check Docker engine readiness, scaffold locked FastAPI core and BFF, start PostgreSQL only with logical WAL, migrate and seed, expose demo login, discovery, estimate, reserve and history. Prove through BFF HTTP that two drivers racing for overlapping intervals yield one 201 and one 409, no orphan claims, safe retry and persisted history after restart. Record commands and OpenAPI. If Docker is delayed use local PostgreSQL 16. Without PostgreSQL proceed with contracts and client work and leave the integration gate open.
3. **Clients** — validate Expo immediately, build shared planner and map fallback first, then discovery and booking, shell and independent planner, driver and café builds. Smoke test on devices early. Add lint and CI on first source changes.
4. **Visit lifecycle** — implement tick worker, start/stop, billing, menu, simulated multi-restaurant orders, delays, readiness, history, fault handling and operator views. Test deterministic time and repeated ticks.
5. **Live pipeline** — add Redis and MongoDB, then Redpanda and Connect. Prove all four replan triggers, direct SQL CDC, socket recovery and cache behavior. Start connector compatibility testing as soon as PostgreSQL works.
6. **Assistant** — configure one tool-capable provider, exercise preference extraction, explanations, alternatives, confirmation, rejection, stale quotes, unauthorized replay and audit queries. Use a local model only if resources permit.
7. **Evidence and reliability** — finish CI scans and PR annotations, add metrics stack, measure resource usage, rehearse full flow, verify clean checkout, publish only with authorization. Reserve final two hours before assumed cutoff for recording, slides and submission checks. Cut cosmetic extras first.

Keep base Compose small. Add data, streaming and monitoring profiles. Budget roughly 8 GB total for containers initially, measure actual usage, constrain broker to one core and tune JVM heap. Run mobile on a physical device, pause unused tooling and record heavy profiles separately if necessary. Disclose which services ran together.

## Phase 8 monitoring

```mermaid
flowchart LR
  Web[Driver operations] --> BFF
  BFF --> Core
  Core --> PG[(PostgreSQL)]
  PG -->|WAL| Connect --> Redpanda --> Worker
  Worker -->|Redis hints| BFF
  Prometheus -->|Private scrape every 5s| BFF
  Prometheus --> Core
  Prometheus --> Worker
  Grafana --> Prometheus
  Prometheus --> Alertmanager
  Alertmanager -->|Firing and resolved| Core
  Core -->|Last 50 notifications| Redis
```

The optional monitoring profile uses named volumes for Grafana, Alertmanager and Prometheus. Prometheus retains up to two days or 512 MB. Grafana provisions a proxy datasource and two read-only dashboards. Prometheus discovers the optional LAN BFF by internal DNS. Each single-process application exports on internal port 9100. No BFF route proxies the metrics or the internal receiver. The receiver trusts the private Compose network. Only operators can read the latest ten deliveries through GET /api/v1/operations/incidents. The app shows the last four on a five-second refresh. Its delivery log is bounded and subject to Redis eviction.

Request counters use route templates and status. API histograms span 5 ms to 32 seconds. Health checks and simulator ticks are excluded. Current session, order, fault, reservation and savings gauges read committed SQL data. Savings include closed visits only. Active includes paused visits. Conflicts count open meal schedules with negative safety margins. The demo collector reads the small visit history on each scrape. Aggregate or materialize this data for larger workloads. Counters reset on service restart and CDC throughput counts deliveries, including replays. Consumer lag uses nonnegative partition values from librdkafka statistics, with NaN when unavailable. Tool names come from the validated registry. LLM, keyless local and provider fallback modes are distinct. Missing samples remain unavailable.

| Query or series | Meaning |
| --- | --- |
| `up` and `volt_ready` | Scrape success and application readiness |
| `sum(rate(volt_http_requests_total{instance=~".*bff:9100"}[2m]))` | Combined BFF requests per second |
| `histogram_quantile(0.95,sum by(le)(rate(volt_http_duration_seconds_bucket{instance=~".*bff:9100"}[2m])))` | BFF p95 latency |
| `sum(rate(volt_cache_total{result="hit"}[5m])) / sum(rate(volt_cache_total{result=~"hit|miss"}[5m]))` | Catalog hit fraction |
| `volt_faulty_chargers`, `volt_active_sessions`, `volt_saved_seconds` | SQL ground truth |
| `sum by(kind)(increase(volt_domain_total[5m]))` | Visit events processed from CDC |
| `sum by(mode,result)(volt_agent_total)` | Assistant execution outcomes |

See the [rules](monitoring/prometheus/rules.yml) for the exact PromQL. BackendDown waits 15 s for failed scrape or readiness. ApiErrors waits 30 s above 5% BFF server errors. ApiSlow waits 60 s above 3 s p95. ChargerFault waits 10 s for an unhealthy charger. ConsumerFailure waits 15 s for a worker outage, over 100 lagged messages or repeated errors. ProviderFailure waits 10 s after repeated errors or fallback in two minutes. Delivery groups by name and instance, waits one second and sends resolutions. A core outage can delay its own notifications until recovery.

Example application record with identifiers replaced:

```json
{"timestamp":"2026-12-12T15:30:04Z","service":"core","severity":"INFO","event":"event_staged","request_id":"<request>","correlation_id":"<visit>","event_id":"<event>","kind":"charger.fault","duration_ms":0}
```

Staging is not evidence of commit. Only a corresponding WAL-derived worker event proves CDC. Instantaneous markers use zero duration. HTTP, agent and processing events report elapsed time. System container and library logs retain their native formats.

## Operations and delivery

Emit structured logs with request, operation, duration, status and correlation IDs. Scrape request counts, latency histograms, cache hits, replan latency, conflict counts, provider fallback counts, active sessions, fault count and consumer lag. Avoid per-user metric labels. Grafana shows throughput, p95, utilization and fault trends. Start with 5-second scrapes and a fault lasting 30 seconds triggering Alertmanager to a local logging webhook with resolved messages enabled. Verify delivery. GitHub Actions on PR and push runs Ruff, ESLint, type checks, tests, builds, Semgrep and Trivy filesystem/image scans. Publish inline review annotations and fail on lint errors, high-confidence security findings or high/critical vulnerabilities. Restrict workflow permissions and keep fork jobs secret-free.

## Deployment design only

Use the [Phase 9 deployment review](docs/architecture/DEPLOYMENT_STRATEGY.md) for the authoritative migration map, theoretical sizing and fenced recovery runbook. This earlier outline is a summary.

```mermaid
flowchart LR
  Edge[CDN and regional routing] --> A[Region A multi-zone BFF and core]
  Edge -. failover .-> B[Region B warm standby]
  A --> P[Multi-zone PostgreSQL primary]
  P -. async replica .-> S[Standby PostgreSQL]
  B -. after promotion .-> S
  A --> E[Regional broker and cache]
  B --> F[Regional broker and cache]
```

Serve versioned web builds from CDN. Keep one write region per site with synchronous zonal SQL failover, cross-region asynchronous replication, replicated MongoDB and regional three-node broker clusters. Rebuild Redis. Scale stateless APIs from two replicas on sustained CPU above 65% or p95 above 300 ms. Scale consumers by lag up to partition count. Example planning load of 1,000 drivers refreshing every 10 seconds gives 100 reads/s before cache. Test 5× bursts, bound SQL pools, rate-limit AI, coalesce refreshes and shed analytics first. Fence old writer before promotion, inspect lag, reconcile uncertain bookings, restore CDC from verified offsets or resnapshot, warm cache and redirect clients. Keep writes paused if fencing fails. Target recovery within 15 minutes and under one minute of lost writes, subject to measured lag. Test backups and controlled failback.

## On-premises Java integration design only

The [Phase 9 SOAP design](docs/architecture/LEGACY_INTEGRATION.md) expands the simplified outbox arrow below into Debezium, Kafka and a durable adapter inbox. Authentication and inquiry capabilities require utility agreement.

```mermaid
flowchart LR
  Core --> Outbox[Transactional SQL outbox]
  Outbox --> Adapter[Private integration adapter]
  Adapter -->|VPN and mTLS| Gateway[On-prem API gateway]
  Gateway --> Java[Legacy Java API]
```

Send finalized bill ID, external site reference, integer paise and UTC settlement time to a versioned receipt endpoint. Map to legacy identifiers and exact decimal INR. Keep payment and personal data out. Use scoped OAuth client credentials, rotating vault-managed certificates, egress allowlists, audit IDs and schema validation. Never expose Java directly to clients.

| Condition | Adapter action |
|---|---|
| Valid receipt | Store external reference and mark delivered |
| Invalid certificate or authorization | Fail closed, alert and suspend delivery |
| Timeout after possible commit | Query by bill ID before retry. Use same idempotency key |
| Duplicate | Compare existing receipt to amount and currency, flag mismatch |
| Outage | Open circuit, retain outbox, retry with bounded exponential backoff and jitter, then dead-letter for reconciliation |

If legacy cannot deduplicate or query status, hold ambiguous writes for operator review. Reconcile daily totals by site and currency.

## Submission storyboard

Plan six slides covering the combined stop problem, exact-fit itinerary and savings, live delay and alternatives, shared UI and BFF, CDC and monitoring, then HA and legacy boundaries with evidence links. Video draft: 0:00–0:45 route, map and restaurant fit across platforms, 0:45–1:15 booking race and charge, 1:15–2:00 delayed meal, takeaway confirmation and readiness, 2:00–2:35 fault and WAL trace, 2:35–3:00 independent builds, CI, alerts and design. Adjust to organizer limits.
