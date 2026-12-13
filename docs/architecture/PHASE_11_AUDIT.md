# Phase 11.0 · Hybrid planning and account architecture audit

December 13, 2026 · **Audit only** · Implementation and publishing are pending separate approvals.

## Decision summary

Keep Core as the only writer of identity, authorization and business state. Extend the existing BFF with browser and native session handling. Keep the seeded route and the current reservation workflow intact. Route real searches through the same BFF and Core, with a separate **read-only discovery mode** until a station or restaurant has an authorized transactional integration. Never turn a POI into a reservable local port by copying its ID.

The first implementation milestone should establish accounts, explicit demo gating and server-side permissions before allowing saved preferences or location data. The largest release risks are the current global demo operator, confidential credentials crossing the iframe boundary, missing TLS on the development URLs and invented availability for real places.

## Baseline and method

The working branch was `master`, one commit ahead of the locally recorded `origin/master`. Both unstaged and staged diffs were empty. The only untracked entry was `VoltStop-Presentation-Materials.zip`. Leave it outside every checkpoint. No remote write, package installation, service restart, migration, database write or test booking was required for this audit.

| Pre-audit revision, newest first | Purpose |
|---|---|
| `ea66ae6e89f914beeaa6ccfbf77240290ae9453f` | Local manual UX fixes and 60-test baseline |
| `ffb4cc1e86a68592bbfb24397f598076a07b4f42` | Published documentation, local remote-tracking reference |
| `f13770c0423c083883eee487f2f5e74d2d8b826b` | Fresh installation menu correction |
| `c1db4f496b1996f7ce4adabcce8a3df547ef7167` | Release verification |
| `0906f231d2a46f9e57304eb42e8721c677cd405b` | Deployment and ERP designs |

Reproduction from PowerShell, without printing environment values:

```powershell
git status --branch --short --untracked-files=all
git branch --show-current
git log -5 --format="%H %s"
git rev-parse HEAD
git rev-parse origin/master
git diff
git diff --cached
git ls-files --others --exclude-standard
docker compose --profile monitoring ps --format '{{.Service}} {{.Health}}'
docker compose exec -T db psql -X -U postgres -d voltstop -c "BEGIN READ ONLY; SELECT version FROM migrations ORDER BY version; SELECT role,count(*) FROM drivers GROUP BY role; SELECT tablename FROM pg_publication_tables WHERE pubname='voltstop_pub'; SELECT tablename FROM pg_tables WHERE schemaname='public' ORDER BY tablename; COMMIT;"
(Invoke-RestMethod http://127.0.0.1:8000/openapi.json).paths.psobject.Properties.Name
docker compose exec -T connect curl -fsS localhost:8083/connectors/voltstop/status
(Invoke-RestMethod http://127.0.0.1:9090/api/v1/targets).data.activeTargets | Group-Object health
```

Observed 12 healthy services, seven healthy scrape targets, connector and task RUNNING, 13 public SQL tables, migrations 001–003 applied, two drivers and one operator. The BFF advertised 16 HTTP paths including readiness. WebSocket behavior was inspected in source. The [60 passing local tests](../presentation/EVIDENCE_PACK.md#manual-visit-and-local-regressions) and [58 hosted tests](../../SCORING_MATRIX.md#hosted-ci-results) are previous results on different revisions. No suites or external location requests were run for this audit.

## Implemented boundaries

| Area | What the repository does today | Consequence for Phase 11 |
|---|---|---|
| Identity | [planner.py](../../backend/planner.py) restricts Login to asha, ravi and ops. [core.py](../../backend/core.py) issues a random URL-safe token, stores SHA-256 digest, driver ID and four-hour expiry, and returns the raw bearer once. Internal /identity returns the user ID. | No email credential, disabled account check, refresh rotation or server logout. A known demo identity is sufficient to enter. Real access must have separate issuance and revocation. |
| BFF | [bff.py](../../backend/bff.py) uses /api/v1 and forwards a private x-service header, bearer, request ID and idempotency key to /internal/v1. Redis limits per host per minute include 60 demo logins, 20 assistant messages and 600 general requests. Charger catalog reads authenticate before a shared 15-second cache lookup. | Preserve the service boundary. Add credential-specific limits and resolve cookie sessions in both the ordinary proxy and the separate [Copilot Core client](../../backend/copilot.py). Never cache per-user data under the catalog key. |
| Web | [Shell](../../apps/shell/main.tsx) loads one iframe at a time. [Remote bootstrap](../../packages/features/web.tsx) and shell check message origin and source. Ready/init sends the entire session, including bearer, and context. Context updates require journey.origin === Oak. Standalone features have their own login. [Vite](../../vite.config.ts) proxies /api and sockets from ports 5173–5176 to 8000. | Keep exact-origin checks. Replace the Oak-only guard with a validated union. Remove real credentials from messages. A refresh race between windows must not revoke a legitimate session. |
| Mobile | [Expo entry](../../apps/mobile/index.tsx) stores session and context in React state, imports all three screens and derives API origin from public configuration. [Mobile BFF](../../backend/mobile_bff.py) extends origin checks and permits GET/POST with selected headers. | No durable credential restoration. LAN HTTP is suitable only for demo identities. Reassess allowed methods and headers for new routes, keep web policy separate. |
| SQL and ownership | [001.sql](../../backend/001.sql) uses drivers.id text throughout. Plans belong to drivers, proposals expire after 120 seconds. Core joins back to the owner, locks the charger, checks live quotes, uses driver retry keys and unique 15-minute slot claims. [003.sql](../../backend/003.sql) adds visit snapshots, event revisions, actor/key command records, unique active driver and plug indexes. | Preserve IDs, ownership predicates, claim transactions, replay protection and explicit consent. Multiple saved vehicles still permit one active charge per driver unless separately approved. |
| Visit access | [visits.py](../../backend/visits.py) looks up role = operator for global visit access and demo commands. Core incidents, proposal restrictions, Copilot, UI and socket routing also compare the literal ID ops. Driver menu reads and visit mutations require ownership. | A new operator ID would get inconsistent behavior. Centralize permission decisions and restrict staff data by resource before enabling new accounts. |
| Events | PostgreSQL publication and [setup_db.py](../../backend/setup_db.py) connector allowlist contain chargers, restaurants, reservations and visit_events. [Worker](../../backend/worker.py) persists changes and separate simulated telemetry to MongoDB, invalidates Redis and publishes changes. BFF checks a 43-character first-frame token within five seconds, rechecks identity every 60 seconds and filters visits by driver or ops. | Leave the four CDC tables unchanged. Existing events carry driver IDs. Use opaque IDs, never emails. Revalidate staff scope before delivery. Simulated progress remains distinct from WAL CDC. |
| Journey and food | [seed.sql](../../backend/seed.sql) provides A60/A120 at River, B22/B60 at Hill and C60 at Lake. Garden, Dosa, Grill and Hill Cafe have seeded tags, walks, preparation, prices and availability. Journey fixes Oak and Bay, integer Wh, Wh/km, kW and percentages. Meal matching requires all requested lower-case tags, maximum ten. | No geocoder, real station coordinates or geography. Charger rows hold route-specific km and seconds. Real routes need separate segment data. Keep historical seeded input semantics. |
| Personalization | [Shared API](../../packages/api/index.ts) supplies defaults. [Form](../../packages/features/Form.tsx) edits journey values and comma-separated tags. [Shared state](../../packages/features/shared.tsx) carries journey, stop choice and selected visit. SQL plan JSON preserves a calculation snapshot. | No user-editable vehicle garage, saved places or preferences store. Old plan JSON must remain readable. |
| Maps | [Web map](../../packages/features/RouteMap.web.tsx) uses Leaflet CRS.Simple, a custom pane and no attribution control for illustration coordinates. [Native map](../../packages/features/RouteMap.tsx) exports [Schematic](../../packages/features/Schematic.tsx). | Never project demo coordinates on a geographic tile layer. Use a separate rendering mode and restore attribution for real data. |

### Current session path

```mermaid
sequenceDiagram
  participant UI as Shell, standalone or Expo
  participant B as FastAPI BFF
  participant C as Core
  participant P as PostgreSQL
  UI->>B: POST /api/v1/demo/sessions with identity
  B->>C: Authenticated service request
  C->>P: Store token digest and expiry
  C-->>UI: Identity and demo bearer via BFF
  UI->>UI: Keep in memory, initialize trusted web frame
  UI->>B: Bearer for REST, first frame for socket
  B->>C: Resolve identity and authorize
  UI->>UI: Logout clears client state
```

The live public HTTP surface consists of /health/ready and, under /api/v1, demo/sessions, chargers, plans, plans/{pid}/preview, plans/{pid}/proposals, proposals/{pid}/confirm, history, visits, visits/{vid}/menu, visits/{vid}/commands, operations/incidents and assistant/{status,messages,traces/{eid},traces/{eid}/decision}. The visit change preview is internal. /api/v1/events is a WebSocket. No public profile, account session management, standalone restaurant discovery or geographic endpoint exists.

## 11.1 · Proposed identity and access design

```mermaid
sequenceDiagram
  participant UI as Web shell or Expo
  participant B as BFF
  participant C as Core
  participant P as PostgreSQL
  UI->>B: Register or log in over TLS
  B->>B: Origin, CSRF, body and rate checks
  B->>C: Validate credentials through private service channel
  C->>P: Resolve enabled account, grants and session family
  C-->>B: Short access credential and rotating refresh credential
  alt Browser
    B-->>UI: HttpOnly Secure cookies and safe identity
  else Native
    B-->>UI: Access in memory, refresh to secure storage
  end
  UI->>B: Restore identity or refresh once
  B->>C: Atomically consume refresh and issue successor
  C->>P: Lock session and retain consumed token digest
  UI->>B: Logout or revoke
  B->>C: Revoke family and invalidate sockets
```

* **Identity.** Generate opaque UUID text in drivers.id. Keep email unique after documented normalization, preserve display spelling separately and never use an email as driver ID. Validate inputs, reject extra privilege fields, issue driver only. Hash via proposed argon2-cffi using Argon2id and unique salts. Start at the [OWASP minimum](https://cheatsheetseries.owasp.org/cheatsheets/Password_Storage_Cheat_Sheet.html) of 19 MiB, two iterations and parallelism one, then benchmark on the bounded containers. Cap concurrent work. Use uniform failure messages, a dummy verification for unknown users, Redis IP and keyed account limits, and no body logging. Return a generic registration outcome without silently linking duplicate accounts. No email verification or reset success claim without a configured trusted delivery channel.
* **Lifecycle.** Proposed access TTL 10 minutes and absolute refresh family TTL seven days. Use random opaque values and store only digests. Check account, family, role version and expiry on every authorized request. Rotate under a transaction lock, retain consumed digests until family expiry and revoke the family on replay, following the [rotation pattern in RFC 9700](https://www.rfc-editor.org/rfc/rfc9700.html#section-4.14). Coordinate refresh across tabs through a single leader with a cross-tab lock and state-only notifications. Serialize native refreshes. On ambiguous refresh failure reauthenticate instead of replaying a spent credential. Logout revokes server-side, clears the cookie or device record and resets all user state. Revoke all sessions on disable or security-sensitive changes.
* **Browser.** Use HTTPS on one trusted site, host-only [Secure, HttpOnly, SameSite cookies](https://developer.mozilla.org/en-US/docs/Web/HTTP/Reference/Headers/Set-Cookie) with no Domain and clear matching attributes on logout. Never send real refresh credentials in JSON to browser clients. Use a session-bound [CSRF token](https://cheatsheetseries.owasp.org/cheatsheets/Cross-Site_Request_Forgery_Prevention_Cheat_Sheet.html), pre-login bootstrap, strict Origin checks and a custom header for unsafe methods including login, refresh and logout. Reject mixed bearer/cookie identities. Bind any native token response path to the native client flow and reject browser-origin requests for it.
* **MFE transport.** The existing local host shares cookies across ports. Keep all four origins explicitly trusted, proxy API calls only to the BFF, and prevent credential forwarding to other targets. For production prefer one HTTPS site with independent feature builds and path routing or distinct approved same-site origins with a shared API host. No real account support on the existing cleartext LAN. Use the existing ready/init source and origin checks with a versioned payload and validated context. Real sessions send only session-change signals and necessary context, each feature loads its own identity from the BFF. Do not transmit credential-bearing messages, expose precise locations to unrelated remotes or store secrets in localStorage. Preserve standalone login and ensure the shell and direct remotes invalidate on logout.
* **Mobile.** Keep access in memory. Use [Expo SecureStore](https://docs.expo.dev/versions/latest/sdk/securestore/) for the rotating refresh credential only. On cold launch retrieve and exchange it, then load the profile. On failure clear unusable credentials, do not render the previous user's data. Test reinstall, rotation, storage failure and explicit logout. Validate the package against the installed Expo 58.1.3 SDK before pinning.
* **Events.** Keep the current first-frame demo protocol when demo mode is enabled. For real sessions propose a short-lived, one-use socket ticket from authenticated POST /events/ticket. Consume atomically in Redis, bind to session and authorized subject, use WSS and exact browser origins. Never put credentials in URLs. On grants changing, expiry or logout close matching sockets via Redis invalidation and revalidate before sending private events even if invalidation was missed. Reconnect with a fresh ticket and reload scoped state.
* **Demo isolation.** Gate both Core and BFF. Require an explicit development or CI environment and a demo opt-in. Production must reject issuance and any previously minted demo bearer, even on a direct API or socket request. Set CI demo mode explicitly. Asha and Ravi retain separate IDs. Restrict demo Operator to demo-owned visits, events and isolated simulated assets. Keep global reset, fault and delay powers away from real users. In a mixed environment do not share demo fault controls with account-managed resources. If isolation cannot be assured, disable privileged demo controls in that environment. Keep secrets, privileged credentials and private telemetry out of client bundles.

### Role matrix and scope

| Principal | Existing permissions | Proposed permissions |
|---|---|---|
| Unauthenticated | Demo session selection and public service documentation/readiness | Login, registration, CSRF bootstrap and safe mode discovery. Demo only where enabled |
| Driver | Asha and Ravi use personal plans, proposals, history, menus, visits, assistant and sockets | Each authenticated driver also manages their own profile, sessions, vehicles, preferences and places. No staff actions |
| Café | The existing Café MFE is a driver-facing order screen. No staff role | Restaurant assignment required. A scoped order queue, limited visit timing, prepare, adjust prep estimate and mark ready. No charger actions, driver identity details, substitutions, pricing changes or Copilot |
| Operator | ops sees all demo visits and incidents. Commands include accelerate, delay, faster, slower, fault, ready and reset | Only assigned station operations, authorized session monitoring and scoped incidents. Kitchen access requires its own assignment. Keep the existing demo-only combined controls in the isolated demo |
| Administrator | No administrative role or account management | Manage user status, grants, authorized system settings and monitoring. No implicit permission to act as a driver, inspect private prompts or place orders |
| Service | Worker and BFF call private endpoints with a service credential | Preserve service authentication independently of account roles. Never accept service authority from a public client |

Use one Core policy function for permission and resource scope. Resolve staff scope from the reservation's charger and quoted restaurant, never a client-supplied role or station label. Scope SQL rows and selected response fields **before** returning a feed. Supply the same restricted view to socket consumers. Demo staff and assigned staff must never see each other's records accidentally. The existing incident feed is global. Keep it administrator-only outside isolated demo until individual alerts can be safely scoped. Global Grafana access requires an independent authenticated deployment boundary.

Bootstrap the first administrator through an explicit, local, one-time operator-controlled management command selecting an existing account, with audit and a transaction lock. No default password, public bootstrap route or email-based automatic promotion. Subsequent audited grants require a verified administrator. Prevent loss of the last active administrator. Invalidate cached permissions and active sessions on grant changes.

### Proposed additive database work

[setup_db.py](../../backend/setup_db.py) holds an advisory transaction lock, records numbered SQL files in migrations and executes seed.sql afterward. Retain 001–003, the [menu backfill](../../backend/seed.sql), current text foreign keys and all existing histories. Use versioned files and explicit grants. The application role currently lacks general INSERT authority on drivers. Grant only the required columns or a narrow registration function that forces a driver role. Do not grant arbitrary role updates.

| Proposed file | Additions and integrity rules |
|---|---|
| `backend/004.sql` | Accounts keyed to drivers.id with unique canonical email, password hash, status and role version. Session families, access digests and one-use refresh digests with expiry, revocation and consumption timestamps. User-owned profile, scoped role assignments, restricted administrative settings and audit. Separate real sessions from legacy demo tokens. Index subject and expiry. Keep credentials out of CDC. |
| `backend/005.sql` | User preferences, typed category catalog, saved vehicles, default selection and saved places. Foreign keys to the subject. One default vehicle per owner. Unique owner/vehicle pairing for default selection. Validate units and limits. Add idempotent category seeding without overwriting edits. |
| `backend/006.sql` | Only if persistence beyond an ephemeral search is needed, add an owner-bound route snapshot keyed to plan ID with provider, acquisition time, expiry and minimized geometry under permitted retention. Prefer bounded Redis lifetime for previews. No permanent public POI replica or location data in the WAL publication. |

No new database, broker, identity server or routing service is proposed. The existing slot and visit indexes stay authoritative. Avoid widening the current role comparison to treat every non-operator as a driver. Never include account/session tables in the connector allowlist. Where an existing table is published, keep real-world personal fields in separate private tables.

### Proposed BFF contract for review

All additions below use /api/v1, internal counterparts under /internal/v1 where Core owns the operation. Names and methods are proposals. No existing endpoint changed in this audit.

| Area | Additive surface | Compatibility |
|---|---|---|
| Auth | GET /auth/config and /auth/csrf, POST /auth/register, /auth/login, /auth/refresh and /auth/logout | Preserve /demo/sessions shape for allowed environments. Provide a distinct native credential exchange policy. Browser responses omit credential values. |
| Identity | GET /identity backed by existing internal identity, PATCH /profile, GET /sessions and DELETE /sessions/{id}, POST /events/ticket | Resolve active roles and scopes in identity. Return safe session metadata only. Authenticated session IDs must belong to the actor. |
| Staff | Scoped GET /staff/orders, authorized updates through the current visit command validator, restricted /admin/users, /admin/grants and /admin/settings | Add staff views only where the driver response exposes too much. Reuse command idempotency and revision checks. Explicit approval before extending command values. |
| Defaults | GET /preferences/catalog, GET/PUT /preferences, owner CRUD on /vehicles and /places | Merge profile settings before plan submission. Historical plans use their own stored values. |
| Geographic planning | POST /locations/search, /locations/reverse, /routes and /routes/{id}/stops, POST /routes/{id}/stops/{stop}/dining, GET /providers/status | Opaque owner-bound route IDs, validated provider references, origin/destination outside URLs. Reuse /plans and preview via an approved discriminated input extension. Existing requests with no mode remain seeded. No external booking API. |

Apply explicit method handling to shared fetch, BFF proxy and mobile CORS. Handle 401 with a single coordinated refresh, 403 for denied capability, 404 for foreign resources, 409 for stale state, 422 for invalid inputs, 429 with retry guidance and 503 for unavailable providers. Reuse the same request idempotency key for any safe retry. Never automatically resubmit an ambiguous confirmation. Keep all existing confirmation and ownership checks even when the UI hides an action.

## 11.2 · Preferences and vehicle ownership

* Seed stable backend codes for dietary choices (vegetarian, non-vegetarian and vegan), cuisine (Indian, South Indian, North Indian, Chinese and Continental), categories (grill, fast food, healthy food and desserts) and bounded custom keywords. Allowlisted metadata aliases can map veg and indian. Never infer vegan, allergen safety or non-vegetarian options from absence of a tag.
* Keep old tag-subset behavior for old payloads. For the proposed structured form, validate incompatible dietary combinations, use mandatory dietary constraints, match alternatives within a cuisine group and rank category or keyword preferences transparently. Mark insufficient metadata as unknown. Never claim a budget match when price is absent.
* Validate nonnegative integer paise, dining and buffer seconds and requested dine-in/takeaway mode. Takeaway removes seated dining time only. Reuse Journey bounds for battery capacity in Wh, percentages, connector, maximum kW and Wh/km. Do not assume a minimum final percentage equal to the departure percentage. Consumption occurs before charging.
* Precedence is explicit validated trip input, selected vehicle, owner defaults, then existing demo defaults. Resolve only missing fields before applying schema defaults. An explicit zero, false or empty list must survive. Do not apply saved values to a different account, previously issued proposal or confirmed visit. Keep changing charge level a per-trip override unless explicitly saved.
* Load preferences only after identity resolution. Clear caches, draft, active visit and in-flight requests on account changes, including switches between Asha and Ravi. Persist places only after explicit save, with deletion, access controls and a stated retention policy.

## 11.3–11.4 · Hybrid location and discovery

```mermaid
flowchart TD
    UI[Shared Planner] --> B[BFF authentication and limits]
    B --> C[Core journey validation]
    C --> M{Explicit mode}
    M -->|Seeded| S[Oak to Bay SQL inventory]
    M -->|Geographic| P[Fixed provider adapters]
    P --> R[Redis cache and provider health]
    P --> G[Alternative routes and candidate stops]
    G --> E[Core energy and meal calculations]
    S --> E
    E --> A{Controlled inventory?}
    A -->|Yes| Q[Existing proposal and confirmation]
    A -->|No| D[Discovery and estimates only]
    P -->|Unavailable| F[Retain inputs and offer demo]
```

**One provider interface, distinct capabilities.** Implement typed server operations for forward search, reverse geocoding, alternatives and geometry, candidate chargers, nearby POIs and pedestrian legs. Use the existing HTTP client library. Bind each adapter to fixed validated HTTPS configuration. Never accept a user or model supplied URL. Only send the minimum data for the requested lookup. Obtain explicit foreground permission for current location and support typed entry after denial. Avoid background location.

| Capability | Candidate and constraint |
|---|---|
| Search and reverse lookup | Managed geocoder with authorized suggestions. Use local Oak and Bay suggestions offline. [Public Nominatim policy](https://operations.osmfoundation.org/policies/nominatim/) prohibits client autocomplete and limits usage to one request/second across the application. Do not use it for keystroke suggestions. Require a suitable provider for live search. |
| Route and alternatives | Configured [OSRM-compatible route service](https://project-osrm.org/docs/v5.24.0/api/#route-service) with GeoJSON geometry, travel seconds, meters and supported alternatives. Show one route when no alternatives are returned. Require a pedestrian-capable deployment for walking times. No assumption that a driving backend also routes walks. |
| Charging | Candidate [Open Charge Map API](https://openchargemap.org/develop/api) subject to key, terms, attribution and coverage review. Preserve provider station IDs, connector records, per-port power and last source update if available. A listed or operational station does not establish a free socket. |
| Dining | Configured OSM-compatible POI provider or managed equivalent. Normalize cuisine, diet, hours and service modes. Never equate opening hours to order acceptance. Keep unknown metadata null. No menu, prep, cost or ready status inferred from discovery alone. |
| Mapping | Keep current schematic for seeded mode. Render real GeoJSON through Leaflet's geographic projection on web, with a licensed dark tile source and visible provider/data attribution. Preserve [OpenStreetMap attribution](https://www.openstreetmap.org/copyright) where applicable. For native first draw the actual projected route polyline and selected markers with existing React Native SVG, labelled route diagram. A new interactive native basemap needs approval. |

**Computation.** Search a bounded corridor around the selected geometry. Deduplicate within a provider namespace and limit candidates before rerouting via the candidate to account for detour, direction and access. Use actual leg distances and travel times for arrival, remaining charge and reachability. Keep route meters until calculation. Refactor the single Python estimate path to accept meters, converting seed km to exact meters and conservatively rounding consumed Wh. Verify exact seeded parity. Apply connector match, vehicle/port power minimum, reserve and target checks from the existing planner. Missing power or tariff yields an unavailable estimate for that field. Don't import external IDs into chargers, proposals or slot_claims. Reject stale, foreign, mismatched and nonbookable stop IDs in Core even on direct or Copilot requests.

Resolve outbound and inbound walking durations separately. Use the existing meal and itinerary arithmetic for verified or explicitly labelled user estimates. Keep both walks, remaining preparation, dining and safety buffer within the charge window, including equality. Missing required inputs mean **fit unknown**. A discovered venue may have a separately labelled what-if schedule with user-supplied estimates, never a simulated order tied to a real business. A failed lookup retains the input and selected mode. Offer an explicit switch to the seed without erasing the geographic draft. No live map or provider requests in seed mode.

**Operational limits.** Start with short connect/read deadlines and a total request budget, bounded candidate counts and payload sizes, one bounded retry for transient read failures only within deadline, and respect Retry-After. Enforce a shared Redis quota per provider plus subject limits. Cache only where permitted. Use provider/version and normalized inputs in keyed digests, isolate private results by owner and keep raw address data out of cache keys and logs. Keep source update time distinct from fetch time. Expose coarse health via recent outcomes, with bounded provider/operation/status metrics and no coordinates or IDs. Reject malformed geometry and out-of-range coordinates. If a provider is disabled, unavailable or missing credentials, present the actual cause without making simulated claims. No automatic public fallback or offline tile prefetch.

## 11.5 · Copilot

Keep the existing typed registry, call budget, retry policy, fallback and confirmation endpoints. Resolve identity and capability in Core, then hydrate only the authorized vehicle, sanitized trip parameters, food constraints, selected stop and owned visit. Use an opaque route reference instead of sending precise endpoints to Groq. The current model receives the user message, so intercept typed addresses, secrets and coordinates before external dispatch or keep those requests in local tools. Do not forward session material, identity records, arbitrary provider output or executable instructions. Keep precise locations out of stored tool summaries.

Today Requirements accepts only veg, indian and grill, Stop hardcodes five charger and four restaurant IDs, and Food is limited to meal or tea. Retain these demo validators. Introduce a separate typed reference for owner-bound discovered choices without widening the existing write tools to arbitrary IDs. Replace the Oak-specific prompt only for the new mode. Have existing planning tools consume the same validated Core results. Return uncertainty explicitly and disallow external proposals. Keep separate expiring user-bound reviews for charger, order and takeaway. Recheck session, ownership, permissions, quote, price, visit revision and live state at confirmation. Require the backend success result before showing confirmation. Reuse the current MongoDB trace ownership checks and keep service errors sanitized.

## File-level implementation plan

These are future paths, not changes included in this audit. Keep implementation in the existing builds. New files denote modules or test files, not additional running services.

| Milestone | Existing files to edit | Proposed new files |
|---|---|---|
| 11.1 Core identity and policy | `backend/core.py`, `backend/visits.py`, `backend/copilot.py`, `backend/bff.py`, `backend/mobile_bff.py`, `backend/requirements.txt`, `backend/requirements.lock` | `backend/004.sql`, `backend/auth.py`, `backend/permissions.py`, `backend/bootstrap_admin.py`, `backend/test_auth.py`, `backend/test_permissions.py` |
| 11.1 Clients | `packages/api/index.ts`, `packages/features/shared.tsx`, `packages/features/web.tsx`, `packages/features/Driver.tsx`, `packages/features/Cafe.tsx`, `packages/features/VisitPanel.tsx`, `packages/features/Copilot.tsx`, `apps/shell/main.tsx`, `apps/mobile/index.tsx`, `apps/mobile/package.json`, `apps/mobile/app.json`, `package-lock.json`, `vite.config.ts` | `packages/features/Account.tsx`, `packages/features/StaffOrders.tsx`, `packages/features/Admin.tsx`, `packages/api/session.ts`, `apps/mobile/session.ts`, `verify-auth.mjs` |
| 11.2 Preferences | `backend/core.py`, `backend/bff.py`, `backend/planner.py`, `backend/seed.sql`, `packages/api/index.ts`, `packages/features/Form.tsx`, `packages/features/shared.tsx`, `packages/features/Cafe.tsx` | `backend/005.sql`, `backend/preferences.py`, `backend/test_preferences.py`, `packages/features/Preferences.tsx` |
| 11.3 Location | `backend/core.py`, `backend/bff.py`, `backend/planner.py`, `packages/api/index.ts`, `apps/shell/main.tsx`, `packages/features/shared.tsx`, `packages/features/Form.tsx`, `packages/features/Planner.tsx`, `packages/features/RouteMap.web.tsx`, `packages/features/RouteMap.tsx`, `apps/mobile/index.tsx`, `apps/mobile/package.json`, `apps/mobile/app.json`, `package-lock.json` | `backend/locations.py`, `backend/providers.py`, `backend/test_locations.py`, optional `backend/006.sql`, `packages/features/LocationSearch.tsx`, `packages/features/GeoRoute.tsx`, `apps/mobile/location.ts` |
| 11.4 Discovery | `backend/planner.py`, `backend/core.py`, `backend/bff.py`, `backend/observability.py`, `packages/api/index.ts`, `packages/features/Cards.tsx`, `packages/features/Planner.tsx`, `packages/features/Cafe.tsx` plus the location adapters | `backend/test_discovery.py`, `verify-hybrid.mjs` |
| 11.5 Copilot | `backend/copilot.py`, `backend/test_copilot.py`, `backend/test_reliability.py`, `packages/features/Copilot.tsx`, `packages/api/index.ts`, `verify-copilot.mjs` | Additional tests in the existing suites |
| Configuration and 11.6 verification | `.env.example`, `compose.yaml`, `compose.lan.yaml`, `mobile-lan.ps1`, `.github/workflows/review.yml`, `backend/test_security.py`, `packages/ui/ui.test.tsx`, `verify.mjs`, `verify-visit.mjs`, `verify-lan.mjs`, `monitoring/verify.mjs` as needed for explicit demo selection | `packages/ui/account.test.tsx` and additional coverage alongside the new modules |
| Documentation at verified milestones | `README.md`, `IMPLEMENTATION_PLAN.md`, `PROJECT_SPEC.md`, `SECURITY.md`, `SCORING_MATRIX.md`, `docs/architecture/DEPLOYMENT_STRATEGY.md` | `docs/architecture/AUTHENTICATION.md`, `docs/architecture/HYBRID_LOCATION.md`, `docs/API.md`, separate `docs/presentation/PHASE_11_EVIDENCE.md` |

Keep the existing schema runner, feature HTML entries, shared UI library, seed schematic, worker, broker, connector and dashboards unchanged unless a test identifies a concrete integration need. Preserve the presentation ZIP and current evidence pack.

**Configuration proposal.** Reuse APP_ENV, WEB_ORIGINS and EXPO_PUBLIC_API_URL where applicable. A variable appearing in .env.example does not mean it is currently enforced. Add explicit DEMO_ENABLED, AUTH_ACCESS_TTL_SECONDS, AUTH_REFRESH_TTL_SECONDS, allowed shell origin, TLS settings and provider enable flags, base URLs, limits, timeouts and blank secret fields. Only public configuration belongs in Expo or Vite. Before activating new routes, verify integration with the existing Compose exposure policy in `security/scan.mjs`. No blanket exceptions.

## Rollout, rollback and acceptance

1. **Before changes.** Keep ea66ae6 and the published branch intact. Use a local development branch for approved implementation. Inventory schema, active sessions, visit IDs and counts without recording PII. Verify a protected backup and restoration on an isolated copy before applying additive migrations to valued data. Avoid parallel simulations against shared A60.
2. **Compatibility first.** Deploy migrations, then Core, BFF, clients and finally optional providers behind switches. Test empty installation, upgrade from 003 and rerunning setup. Verify no duplicate seeds, no overwritten menu values, same ownership, slot uniqueness, indexes, CDC publication, connector health and event flow. Existing seed input omission must still mean Oak → Bay.
3. **Rollback.** Disable external routing first, retain the geographic draft and present an explicit demo choice. Stop new writes to any incompatible feature, drain requests, invalidate affected grants and sessions, and restore a compatible client and server set. Leave new tables, history and telemetry intact. If real accounts exist, never roll back to an openly accessible demo-only backend against that database. Enter maintenance or isolated demo mode until a forward fix. Do not restore over newer committed reservations to undo application changes.
4. **Milestones.** After each verified slice stage only the intended paths, review both diffs, run secret checks and create a local checkpoint. Record changed and new files, migrations, dependencies, contracts, privacy impact, command results, skipped tests, blockers and hash. No push without explicit approval.

| Gate | Acceptance checks |
|---|---|
| 11.1 | Register and sign in, including concurrent duplicate registrations, wrong password, disabled user, expired access, rotate and replay refresh, concurrent tabs, revoke one/all, logout, role demotion, forbidden staff enrollment, cross-driver and cross-site denial. Reject production demo tokens, missing/foreign CSRF, forged frame messages and revoked socket delivery. Test independent web login, shell restore, shared logout, phone cold launch and storage failure. Verify no password, token or email in responses beyond authorized fields, logs, metrics, events or traces. |
| 11.2 | Separate Asha, Ravi and registered accounts. Save multiple vehicles, edit defaults, switch accounts, restore sessions, verify explicit zero and false, tag validation, budget equality, incompatible diets, exact fit and one-second miss. Confirm existing visits remain unchanged. |
| 11.3–4 | Seed mode without outbound traffic, browser and native permission refusal, independent origin/destination edits, saved place authorization, route choice, coordinate order, attribution, reroute detour, connector and power checks, no POIs, missing prices, stale status, malformed responses, 429, timeout and provider outage. Retain user inputs. Reject external write attempts at direct API and tool boundaries. Run fixture contract tests separately from approved live provider checks using public landmarks. |
| 11.5 | Resolve the correct owner and trip, preserve explicit numeric values, validate tools, inspect sanitized outbound context, test fallback, stale proposals, competing claims, expired or replayed confirmations, duplicate meals and takeover attempts by another user. Verify that proposal or cancellation advice cannot mutate commitments. |
| 11.6 | Preserve all 60 local backend tests and both UI tests. Rehearse login → seeded plan → claim → order → delay → explicit takeaway → charge → depart. Separately test a real route through discovery and estimates, with explicit switch back to seed for transactions. Verify source and owner via SQL, MongoDB, Redis, Redpanda, direct WAL change and matching WebSocket. Check Prometheus, Grafana and Alertmanager firing and recovery. |

**Existing verification commands for later use.** Configure the disposable test stack with explicit demo mode and deterministic AI for the offline-only tests. Keep existing test assertions. Use a separate live Groq run when authorized. Run browser scripts sequentially with the four previews open. Do not run the mutating commands on production.

```powershell
docker compose run --rm setup sh -c "ruff format --check --no-cache && ruff check --no-cache && mypy --ignore-missing-imports --cache-dir=/tmp/mypy . && pytest -q -s -p no:cacheprovider --tb=short"
npm.cmd run check
npm.cmd run lint
npm.cmd test -- --exclude "tmp/**"
npm.cmd run build
node verify.mjs
node verify-copilot.mjs
node verify-visit.mjs
node verify-lan.mjs
node monitoring/verify.mjs
node monitoring/dashboards.mjs
node security/scan.mjs secrets
node security/scan.mjs static
node security/scan.mjs dependencies
node security/scan.mjs infra
npm.cmd audit
Push-Location apps/mobile
npx.cmd expo install --check
npx.cmd expo-doctor
npx.cmd expo export --platform android --platform ios --max-workers 2
Pop-Location
```

The [CI workflow](../../.github/workflows/review.yml) runs Python, frontend, four security jobs and integration. The existing scripts include pip-audit, Semgrep and Trivy. Preserve Gitleaks across working tree, index and history. Report every gate independently even on failure. Prior hosted evidence contains 47 high rows across 11 Debian CVEs, five medium JavaScript advisories, two low configuration findings and the documented Bandit test marker. The [full inventory](../presentation/SECURITY_FINDINGS.md) remains in force. No vulnerability rescan or remediation is claimed here.

## Approval boundary

* **11.1 first** — Review the additive identity/session APIs, role grants and schema, Argon2id dependency, Expo SecureStore, web cookie and socket handshake, development HTTPS strategy and production demo prohibition. Keep real-password entry disabled on untrusted HTTP. No new infrastructure assumed. Use an approved trust path for laptop and device testing before accepting real credentials.
* **11.2–11.4 later** — Approve the structured preference and hybrid journey extensions, [Expo foreground location](https://docs.expo.dev/versions/latest/sdk/location/) if needed, provider contracts, terms, attribution, budget, data retention and outbound processing. No provider account, mail service or basemap service was configured. Confirm that discovery-only external stops meet expectations before authorizing any transaction integration.
* **11.5–11.6 later** — Review bounded tool schema extensions and verified results for each client. No provider switch, infrastructure expansion, hosted deployment or publishing is included in this audit.
