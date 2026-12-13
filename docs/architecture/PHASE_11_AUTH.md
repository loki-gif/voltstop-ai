# Local accounts and permissions · Phase 11.1

Local development extends the [audit](PHASE_11_AUDIT.md). No cloud identity provider or location service is connected.

## Upgrade

Run in PowerShell from the repository root with the existing private Compose environment, initialized dependencies and data volumes. For a fresh install follow README infrastructure setup first. Back up production data before any migration.

```powershell
npm.cmd ci
docker compose build core
docker compose run --rm setup
docker compose up -d --no-deps --no-build --wait core bff worker
npm.cmd run build
npm.cmd run dev
```

Setup applies numbered SQL files under its migration lock. Migration 004 adds accounts, account_sessions and refresh_history outside the WAL publication. Existing driver keys, demo tokens, reservations, menus and telemetry remain intact. A real user's opaque UUID is also the legacy driver key. Real privileges come exclusively from accounts. Never grant privileges through drivers.role. The shared development database role can write account records. Keep it private and scope service database privileges further before public deployment.

Use http://127.0.0.1:5173 with Chrome on loopback. Ports 5174 through 5176 host the remotes. Use one host for all four apps with same-origin /api and WebSocket proxying on each port. Configure exact AUTH_ORIGINS, VITE_SHELL_URL and VITE_PLANNER_URL, VITE_DRIVER_URL, VITE_CAFE_URL when changing origins. Never host untrusted services on the cookie host. Production requires HTTPS/WSS, trusted proxy termination, private Core, APP_ENV=production and DEMO_ENABLED=false. Demo login and demo tokens work only with explicit true in development or test. Local Compose supplies development defaults.

For Expo set EXPO_PUBLIC_API_URL in ignored apps/mobile/.env.local to a trusted HTTPS BFF origin and restart Metro with `npm.cmd run start --workspace mobile -- --clear`. Allow the actual native WebSocket Origin in AUTH_ORIGINS if sent. The existing plaintext LAN demo listener deliberately refuses real login. Use a trusted TLS endpoint in front of the main BFF for personal accounts. Never install private keys in the app.

## Session flow

- Register a new driver with a valid email and 12–128 character password. The service normalizes email, hashes passwords with Argon2id (32 MiB, three passes, one lane) and limits registration and login via Redis to 12 and 15 requests per source address per minute respectively. Development proxy addresses may share a quota. There is no mail delivery, email ownership verification or password recovery. Verify staff identity out of band. Duplicate registration returns 409 and can reveal account existence.
- Core issues random credentials. SQL retains SHA-256 digests. Access lasts ten minutes with a fixed fourteen-day session lifetime. Rotation serializes on the session row and invalidates the old access key. Reusing a consumed refresh revokes that session. The shell, standalone remote or mobile root renews every seven minutes and on foreground. Concurrent independent tabs refreshing the same family can force reauthentication. Retention cleanup for expired sessions is future work.
- Browser uses host-only Secure HttpOnly SameSite Strict cookies. Fetch GET /auth/csrf before a POST and send the returned csrf as X-CSRF with exact allowed Origin. The challenge is HMAC-bound to an HttpOnly nonce rotated with credentials. The web client also sends X-Volt-Session to reject stale tab contexts. Only the non-secret session ID and UI identity cross the real-account iframe boundary. The remote checks parent source, origin and Core profile. Driver WebSocket first frame is cookie: plus the session ID. The BFF reads the access cookie and checks identity again before private delivery. Staff use explicit queue refresh.
- Native requests without browser Origin or Fetch Metadata use X-Volt-Client native, Authorization Bearer access and X-Refresh for renewal/logout. Only refresh goes to Expo SecureStore. WebSocket first frame uses in-memory access. Legacy demo login retains the in-memory bearer handshake and four-hour expiry. Demo sign-out drops client state. Demo Operator sees only Asha and Ravi visit details. The seeded port inventory and fault state are shared, so use a separate deployment for public accounts and disable demos there.

## BFF contract

All routes below use /api/v1. See http://127.0.0.1:8000/docs for request schemas. Failed login is generic. Invalid payloads return 422, forbidden actions 403 and missing or expired credentials 401.

| Endpoint | Permission and behavior |
|---|---|
| GET /auth/config and /auth/csrf | Public demo flag and browser challenge |
| POST /auth/register and /auth/login | email and password only. Returns user, sid, role, scope and display_name. Native also receives access and refresh |
| POST /auth/refresh and /auth/logout | Rotate or revoke the current family |
| GET /auth/me and /auth/sessions | Own identity and session inventory |
| POST /auth/profile and /auth/sessions/{sid}/revoke | Update display_name or revoke an owned session |
| Existing planner, Copilot, history and visit routes | Driver ownership and existing explicit confirmations. Staff cannot assume driver identities |
| GET /staff/queue and POST /staff/queue/{vid} | Café limited to assigned restaurant orders for delay and ready. Operator limited to assigned station for faster, slower, fault and reset. Existing command body with action, revision, confirmed true and Idempotency-Key. No demo visits |
| GET /admin/accounts and POST /admin/accounts/{uid} | Administrator only. Submit role, enabled and scope. No self-assignment. Changes revoke target sessions |
| GET /operations/incidents | Administrator or legacy demo Operator. Monitoring access remains separately controlled |

Bootstrap the first administrator only from a trusted host. Register the intended person, verify their identity independently, then obtain their UUID from Account settings. Run `docker compose run --rm setup python bootstrap_admin.py` and enter the verified UUID and normalized email interactively. A database lock protects first assignment. Sign in again. Use the administrator API for further assignments. Role strings are driver and administrator with null scope, cafe with restaurant ID such as Garden, or operator with station name such as River. Administrative assignment is API-only. Runtime system configuration remains host-controlled.

## Recovery and verification

Revoke affected sessions before rollback. Restore the matched web, mobile and backend builds together. Leave 004 and its data in place. Never expose the old global demo Operator to real records. Keep the old build isolated from any database containing real visits. Stop with docker compose stop if necessary. No volume reset is required.

Run `docker compose run --rm setup pytest -q test_accounts.py`, `node verify-auth.mjs` and `node verify.mjs` against the local stack. Tests create synthetic example.invalid users and test visits. Bootstrap checks use temporary tables. Use a dedicated test environment for repeated runs. [Local evidence](../presentation/PHASE_11_EVIDENCE.md).
