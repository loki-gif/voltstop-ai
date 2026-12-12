# Judge walkthrough · one visit, one decision

Aim for five minutes plus technical questions. Use [captured evidence](EVIDENCE_PACK.md) if a service or network is unavailable and say when it was recorded. All hardware, menu service and ordering are simulated. Keep terminal output scoped to counts, health and redacted events.

## Before recording

Use the [README](../../README.md) for initial setup. On the prepared stack, check Compose health and run the independent builds from the repository root before starting previews. Reuse running servers. In separate PowerShell terminals:

```powershell
docker compose --profile monitoring ps
npm.cmd run build -w planner
npm.cmd run build -w driver
npm.cmd run build -w cafe
npm.cmd run build -w shell
node serve.mjs
```

For a phone on trusted Wi-Fi with the ignored mobile environment configured:

```powershell
powershell.exe -NoProfile -ExecutionPolicy Bypass -File ./mobile-lan.ps1
Set-Location apps/mobile
npx.cmd expo start --lan
```

Open Expo Go using Metro's displayed address. Return to the repository root in a separate terminal. Have a fresh future departure, a free A60 interval and a separate Operator browser ready. Avoid parallel test runs on that port.

## On stage

| Time | Action and talking point |
|---|---|
| 0:00 | Sign in as Asha at [5173](http://127.0.0.1:5173/). Show the same planner on the phone. Show [Planner](http://127.0.0.1:5174/), [Driver](http://127.0.0.1:5175/) and [Café](http://127.0.0.1:5176/) as independent origins. The shell loads one frame at a time. Expo imports shared code. |
| 0:35 | Plan Oak to Bay with 60 kWh, 40% to 80%, vegetarian, ₹300. Select River A60 and Garden. Point at 36 minutes charging, 31 minutes for lunch including walks, 5 minutes safety, zero spare. Overlap saves 31 minutes. |
| 1:05 | In Ask Volt enter “Plan Oak to Bay 40% to 80% veg under ₹300 Garden”. Show tool results and provider mode. If live, identify Groq and the actual tools shown. If unavailable, explain fallback and show the captured live trace separately. |
| 1:35 | Ask “Propose a booking A60 Garden”. Pause on the review. Confirm once. In Café verify the matching visit ID, add one ₹250 Garden thali and confirm the simulated order separately. |
| 2:05 | In standalone Driver as Operator, select the same visit and confirm **Delay prep +6 min** before charging. Show the driver's socket update and six-minute shortfall. Ask “Explain the delay and suggest takeaway”. Only confirm a switch if desired. |
| 2:35 | Select **Start simulated charge**. At 36× the nominal 36 minutes take about a minute. Show energy, price and meal progress. While it runs, show the Grafana [overview](http://127.0.0.1:3000/d/volt-overview) and [technical panels](http://127.0.0.1:3000/d/volt-technical). Once charging and return are complete, confirm **Resume journey**. |
| 3:45 | Show the SQL, MongoDB, cache and CDC checks below. Explain why clock samples differ from WAL changes. Show [security findings](../../SECURITY.md) and the high-severity release block. |
| 4:15 | On a separate fresh simulated visit, start charging as Operator, inject a charger fault, wait for [Prometheus firing](http://127.0.0.1:9090/alerts), [Alertmanager](http://127.0.0.1:9093/) and the incident. Use **Reset demo controls**. Wait for resolved. The interrupted visit remains in history. |
| Close | Show diagrams 6–10. Explain the holiday bottleneck, why the old writer must be fenced, and how a lost ERP receipt is reconciled. Both designs are theoretical. |

## Live proof commands

Run at the repository root. The MongoDB array is events, telemetry, then tool runs. Lag and row counts vary.

```powershell
docker compose --profile monitoring ps --format '{{.Service}} {{.Health}}'
docker compose exec -T db psql -U postgres -d voltstop -c "SELECT count(*) AS reservations FROM reservations" -c "SELECT count(*) AS visits FROM visits" -c "SELECT slot_name,active,confirmed_flush_lsn FROM pg_replication_slots"
docker compose exec -T mongo mongosh --quiet voltstop --eval "printjson([db.events.countDocuments(),db.telemetry.countDocuments(),db.tool_runs.countDocuments()])"
docker compose exec -T connect curl -fsS localhost:8083/connectors/voltstop/status
docker compose exec -T broker rpk group describe voltstop-audit-v1 | Select-Object -First 7
```

The next block creates a local demo session and prints only cache headers. Expect HIT on the second read. A warm first read can also hit.

```powershell
$api = 'http://127.0.0.1:8000/api/v1'
$login = Invoke-RestMethod "$api/demo/sessions" -Method Post -ContentType application/json -Body '{"identity":"asha"}'
$headers = @{Authorization="Bearer $($login.token)"}
1..2 | ForEach-Object { (Invoke-WebRequest -UseBasicParsing "$api/chargers" -Headers $headers).Headers['X-Cache'] }
Remove-Variable login,headers
```

For WAL evidence use the [recorded LSN and matching socket](EVIDENCE_PACK.md) and show a live visit frame in browser developer tools without opening authentication frames. For local security review use `node security/scan.mjs secrets` and `node security/scan.mjs infra` before presenting. Expect the high gate to reject the recorded vulnerable image.

**Automated alternative to the manual fault step.** On an idle stack run `node monitoring/verify.mjs --groq` once. This confirms a synthetic booking, exercises the live provider, triggers the fault and checks recovery. Omit --groq to skip the provider probe. Run `node monitoring/dashboards.mjs` after traffic. These commands refresh tracked evidence files. Use a rehearsal copy to preserve submission artifacts. If interrupted, inspect Driver and reset the faulted visit. Never clear volumes for a retake.
