# VoltStop security review

## Local Phase 11.1 account boundary

Read [account controls and deployment constraints](docs/architecture/PHASE_11_AUTH.md) before enabling users. Set APP_ENV=production and DEMO_ENABLED=false outside the demo. Do not expose a development stack, untrusted sibling ports or Core. No email recovery or verification service is installed. Use independently verified identities for staff bootstrap and role assignment. Require TLS and protect session cookies, CSRF headers and native refresh credentials from proxy logs. [Local scan results](docs/presentation/PHASE_11_EVIDENCE.md) retain the blocking Trivy gate. Historical results below remain tied to their original revisions.


## Scope and use

This is a seeded hackathon demo. Use a trusted development network. The demo identity selector issues four-hour driver and operator tokens without identity proof. Anyone who can reach the BFF can request a demo identity. Never expose these services to an untrusted network, real vehicles, payments or genuine customer data. Production requires identity federation, independent operator provisioning, TLS, service identities, network policies, protected secrets and authenticated data services.

The [review workflow](.github/workflows/review.yml) targets master pushes, pull requests into master and manual dispatch. Seven independent jobs cover Python, TypeScript, four scan categories and full Compose integration. The runner generates disposable test passwords, masks them and uses deterministic AI. A fork gets no deployment credentials. Action revisions are pinned. Ruff emits GitHub review annotations. The workflow requests read-only contents access. Do not enable privileged pull_request_target jobs or supply production credentials.

### Reproduction

Use Docker Desktop with Linux containers, Git, Node 26 and npm. Run from the repository root. Scanner images and vulnerability feeds need network access. Do not redirect raw access logs or Compose environment dumps to artifacts.

```powershell
node security/scan.mjs secrets
node security/scan.mjs static
node security/scan.mjs dependencies
node security/scan.mjs infra
node security/summary.mjs
npm.cmd ci --no-audit
npm.cmd run check
npm.cmd run lint
npm.cmd test
npm.cmd run build
docker compose build core
docker compose run --rm --no-deps setup sh -c "ruff format --check --no-cache && ruff check --no-cache && mypy --ignore-missing-imports --cache-dir=/tmp/mypy ."
```

For the full seeded stack use the README startup instructions first. On a local stack with Groq configured, test offline without editing the private file. The following recreates the BFF, leaving databases and the connector running. Run while no demo is in progress. Tests create synthetic bookings, briefly change A60 pricing, simulate faults and exercise request limits.

```powershell
'{"services":{"bff":{"environment":{"AI_API_KEY":""}}}}' | docker compose -f compose.yaml -f - up -d --no-build --wait core bff worker
try {
    docker compose run --rm --no-deps setup pytest -q -p no:cacheprovider --tb=short
} finally {
    docker compose up -d --no-build --no-deps --wait bff
}
```

### Reading results

After all four jobs run locally, the summary command writes a per-package advisory table to `tmp/security/review.md`. Its exit code is nonzero while a gate is blocked. Rerun the four jobs together to avoid mixing results from different revisions.

Each scan writes an allowlisted JSON report under `tmp/security/<scope>/summary.json`. CI uploads these reports for seven days, including failed gates. It does not upload raw scanner output, source excerpts, environment files, image archives, auth headers or Compose resolutions. A failed tool is reported as incomplete. An incomplete tool, secret, Semgrep error, high or critical finding or any pip-audit advisory fails the job. Medium findings require review. The same advisory may appear in multiple scanners and a Debian CVE can affect multiple packages. Do not sum overlapping reports as unique vulnerabilities.

- **secrets** runs Gitleaks 8.30.1 with default rules and a Groq rule on nonignored working files, a Git index export and all fetched refs. It checks ignore rules and blank template credential fields. No personal dotenv file is a scan input. A specific false positive on the blank AI_API_KEY at a1d91d5 line 38 is recorded as reviewed. Its exception requires that exact commit, rule, path and line. No future template change is exempt.
- **static** runs Bandit 1.9.4 and Semgrep 1.189.0 with checked-in rules, without telemetry. Bandit excludes only pytest assertion expectations from B101. The original dynamic SQL alert on role creation was reviewed. Psycopg SQL composition uses Identifier and Literal for a fixed list of roles. The custom string-format rule targets ordinary Python strings. SQL values use bound parameters. The visit feed now uses a static predicate.
- **dependencies** audits the entire pinned Python requirements.lock using pip-audit 2.10.1 without resolving a new environment. It scans npm's workspace lock including dev packages. Trivy 0.77.0 scans the filesystem with a disposable copy of the Python lock under the conventional requirements filename.
- **infra** renders standard and LAN Compose configurations with disposable variables and checks published ports, privileges and provider variable placement. Trivy checks configuration and the built backend image through a saved tar archive. No Docker socket is mounted. Database, cache, broker and connector images are version-pinned and reviewed for deployment settings. They are outside this image CVE report.

## Application boundaries

- The browser and Expo authenticate to the BFF. Only the BFFs receive the provider key. Core checks the service token and hashed bearer expiry. Immutable proposal IDs, driver filters, expiry, quote comparison, transaction locks, unique slot claims and idempotency checks protect reservations. Order commands check roles, ownership, revision and strict boolean consent. Model tools are allowlisted and validated. A preview rolls back, and the separate human decision claims its pending execution once.
- The BFF uses Redis counters per direct network peer with a 60-second TTL. Limits are 60 demo logins, 20 assistant messages, 60 socket openings and 600 other API calls. A shared proxy or LAN can share a quota. Keep proxy trust disabled until trusted ingress is configured. Redis failure closes API access with 503. Redis eviction can reset a quota. Use an independent managed limiter for production.
- POST requires a declared length at most 32 KiB. Clients receive sanitized validation and server errors, no-store, nosniff, frame denial and no-referrer. Security logs record status and category without bodies or authorization values. Access logs are disabled on the public BFFs. Never place tokens in URLs.
- WebSocket sessions require an allowlisted browser origin or a native client without Origin. Send the bearer token in the first frame within five seconds. No subscription starts before core validates it. Long-lived connections recheck identity approximately once per minute. Driver events are filtered by owner. The mobile CORS allowlist covers local development origins. CORS does not authenticate users.
- Route identifiers are typed UUIDs. Catalog and tool paths are fixed. The operator-configured HTTPS model URL is trusted configuration. Model output has no arbitrary URL, shell, filesystem or database tool. Inputs use typed JSON. No user-controlled file paths or pickle loading are required.
- The Python services run as UID 65534 without Linux capabilities and with no-new-privileges. Worker health files use a private directory. The backend build accepts only Python, SQL and dependency files. Database volumes and WAL initialization remain intact. Data services have no published host ports. They share the Compose network, which is suitable only for a trusted local demo.

## Dependency review, December 12, 2026

The baseline pip-audit run returned 17 advisory rows, including repeated aliases, across three packages. After compatibility checks and updates the Python audit returned zero. pip-audit did not assign severity to these entries.

| Package | Previous version | Advisory IDs | Patched selection |
| --- | --- | --- | --- |
| PyMongo | 4.15.4 | CVE-2026-96747, CVE-2026-88029, CVE-2026-96748, CVE-2026-96749, CVE-2026-106435 | 4.18.3 |
| pytest | 9.0.1 | CVE-2025-71176 | 9.0.3 |
| Starlette | 0.50.0 | CVE-2026-48710, CVE-2026-48818, CVE-2026-48817, CVE-2026-54283, CVE-2026-54282 | 1.10.0 with FastAPI 0.168.0 and opentelemetry-api 1.46.1 |

npm audit reported seven affected dependency nodes, including parent packages. Trivy identified five medium vulnerabilities. Keep the current lock until the parent packages support the indicated major versions and Expo compatibility, native bundles and web tests are rerun.

| Installed transitive dependency | Moderate GitHub advisories | Trivy IDs | Fix target |
| --- | --- | --- | --- |
| css-what 6.2.2 | GHSA-4x64-245j-54h4, GHSA-2xp8-p559-r942, GHSA-9j36-46c5-8qff | CVE-2026-141399, CVE-2026-141400, CVE-2026-141401 | 8.1.0 via a compatible css-select and react-native-svg. Current range ^6.1.0 |
| minimatch 10.2.6 | GHSA-g3hv-75wg-m249, GHSA-c859-jr93-m5j4 | CVE-2026-118764, CVE-2026-140006 | 11.0.8 or later via Expo fingerprint. Current range ^10.2.6. The suggested Expo downgrade was rejected |

### Image review

The deployment image uses a digest-pinned Python 3.12.16 slim base. Debian upgrades installed current libc, OpenSSL and zstd patches. The image removes pip and its bootstrap bundle after dependency validation. Rebuild with fresh base and security feeds before deployment. Trivy DS-0026 is low on both Dockerfiles. Long-lived services define individual Compose health checks, while the scanner and setup containers exit after one task.

The following high findings have no fixed version listed by the scan. Treat them as release blockers until a patched distribution or a tested compatible base becomes available. The presence of a vulnerable package does not establish reachability in this application.

| Debian package group | Installed | High advisories |
| --- | --- | --- |
| util-linux, bsdutils, libblkid1, liblastlog2-2, libmount1, libsmartcols1, libuuid1, login, mount | 2.41.5-0+deb13u1 family | CVE-2026-76642, CVE-2026-78408, CVE-2026-78409, CVE-2026-78410 |
| libacl1 | 2.3.2-2+b1 | CVE-2026-54369 |
| libncursesw6, libtinfo6, ncurses-base, ncurses-bin | 6.5+20250216-2 | CVE-2025-69720 |
| libsqlite3-0 | 3.46.1-7+deb13u2 | CVE-2026-119373, CVE-2026-119374, CVE-2026-119379 |
| libsystemd0, libudev1 | 257.13-1~deb13u1 | CVE-2026-16742 |
| perl-base | 5.40.1-6+deb13u1 | CVE-2026-9538 |

## Publication gate

Review the [scoring evidence](SCORING_MATRIX.md) and all open findings, rerun with current advisory feeds and require successful CI before external release. Never add a broad scanner exception to make a run green. Rotate any credential previously shared outside the intended local machine. Git scanning cannot prove absence of every possible secret. Publishing and enabling branch protection are separate owner decisions.
