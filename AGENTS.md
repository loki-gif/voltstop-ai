# VoltStop AI contributor contract

Applies throughout this repository. Read PROJECT_SPEC.md, IMPLEMENTATION_PLAN.md and SCORING_MATRIX.md before editing.

- Inspect Git status and local instructions first. Preserve unrelated edits. Work within the requested phase. Keep changes small and independently verifiable. Never reset user work, wipe volumes, publish or push without authorization.
- Phase 1 is documentation and configuration templates only. In implementation phases keep a working vertical slice. Check Docker availability before relying on it. Use PowerShell-compatible commands, bounded resource settings and optional Compose profiles on the 16 GB laptop.
- Pin tested versions and commit lockfiles. Use strict TypeScript and typed Python boundaries. Run Expo compatibility checks before upgrades. Share feature components across platforms. Web remotes must build and load independently.
- Client traffic goes through the BFF. Core owns business validation, authorization and SQL transactions. Derive identity server-side. Enforce ownership, operator roles, idempotency and database uniqueness. Use UTC timestamps, integer paise and explicit energy units.
- Label simulated hardware, restaurant availability, menus, preparation and order progress separately from discovered places and seeded routes. Tests may isolate dependencies, but scoring evidence requires real services. Never call polling or application events CDC. Retain raw WAL-derived evidence with sensitive fields removed.
- Model output is untrusted. Allowlist typed tools. Require explicit, expiring, user-bound confirmation for each proposed write. Revalidate live state and reject tampering or replay. Keep provider keys server-side.
- Keep secrets out of Git, client bundles, logs, screenshots and fixtures. Update .env.example with blank secret fields. Review staged files and scan before publishing. Do not disable checks to obtain a green build.
- For each slice run applicable format, lint, type, unit, integration and build checks. Include negative and concurrent cases for writes. Verify on actual target runtimes where available. Record commands, environment, observed results, failures and skipped checks with reasons.
- Update README setup, start, stop, seed, test and demo commands as they become real. Keep diagrams, contracts and matrix in sync. Link evidence to the tested revision. Never mark a criterion demonstrated on plans or unit doubles alone. Report blockers and the next runnable step.

## Smart Stop Planner rules

- Treat planning as the primary journey. Keep the web planner independently buildable and share its forms, cards and timeline with Expo. Isolate browser map imports from native bundles.
- Core Python owns route feasibility, arrival charge, effective power, timestamps and savings. Use one clock and integer seconds. Both walks, remaining prep, dining and the configured buffer must fit the remaining charge, including equality. Never round a conflict into a fit.
- The model may interpret preferences, call validated read and proposal tools and explain computed alternatives. Never let generated numbers override core results. Preserve manual planning without an LLM.
- Replanning updates advice only. Require separate explicit confirmation for booking, changing or cancelling a reservation and placing or changing a simulated order. Invalidate stale proposals. Never silently rebook or substitute food.
- Keep provider attribution, timestamps and simulation labels visible. Minimize location disclosure. Never log precise journeys or send them to the model unnecessarily. Support a network-independent seeded corridor. Never prefetch public OSM tiles for offline use.
- Test boundary fit, missed windows, unreachable stations, delayed and duplicate events, consent and offline fallback against the matrix. Keep every original scoring gate.
