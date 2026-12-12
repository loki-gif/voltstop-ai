// Local smoke test. Creates one synthetic, confirmed booking and faults only that visit.
import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import { setTimeout as pause } from "node:timers/promises";
import { writeFileSync, mkdirSync } from "node:fs";
const base = "http://127.0.0.1:";
const evidence = [];
function record(step, data) {
  const row = { step, at: new Date().toISOString(), ...data };
  evidence.push(row);
  console.log(row);
}
async function get(port, path) {
  const r = await fetch(base + port + path, {
    signal: AbortSignal.timeout(10000),
  });
  assert.ok(r.ok, String(r.status) + " " + path);
  return r.json();
}
async function api(path, token, body) {
  const r = await fetch(base + "8000/api/v1/" + path, {
    method: body ? "POST" : "GET",
    headers: {
      "Content-Type": "application/json",
      "Idempotency-Key": randomUUID(),
      ...(token ? { authorization: "Bearer " + token } : {}),
    },
    body: JSON.stringify(body),
    signal: AbortSignal.timeout(35000),
  });
  assert.ok(r.ok, r.status + " " + path);
  return r.json();
}
async function until(test, description) {
  const deadline = Date.now() + 90000;
  do {
    const result = await test();
    if (result) return result;
    await pause(1500);
  } while (Date.now() < deadline);
  throw Error(description);
}
const monitoring = async () =>
  (await get(9090, "/api/v1/targets")).data.activeTargets;
const query = async (expr) =>
  (await get(9090, "/api/v1/query?query=" + encodeURIComponent(expr))).data
    .result;
async function value(expr) {
  const rows = await query(expr);
  assert.equal(rows.length, 1, expr);
  return Number(rows[0].value[1]);
}
const targets = await monitoring();
assert.ok(targets.length >= 6 && targets.every((t) => t.health === "up"));
record("targets", { up: targets.map((t) => t.labels.instance) });
const driver = (await api("demo/sessions", null, { identity: "asha" })).token;
const ops = (await api("demo/sessions", null, { identity: "ops" })).token;
const incidents = async () =>
  (await api("operations/incidents", ops)).incidents;
const previous = new Set((await incidents()).map((r) => r.at));
const receipt = (status) =>
  until(
    async () =>
      (await incidents()).find(
        (r) =>
          !previous.has(r.at) &&
          r.name === "ChargerFault" &&
          r.status === status,
      ),
    "No webhook delivery " + status,
  );
const faults = () => value("volt_faulty_chargers");
const events = () =>
  value('volt_domain_total{instance="worker:9100",kind="charger.fault"}');
const prom = async () =>
  (await get(9090, "/api/v1/alerts")).data.alerts.find(
    (r) => r.labels.alertname === "ChargerFault",
  );
const am = async () =>
  (await get(9093, "/api/v2/alerts")).find(
    (r) => r.labels.alertname === "ChargerFault",
  );
const baseline = await events();
assert.equal(await faults(), 0);
record("baseline", {
  faults: 0,
  events: baseline,
  reservations: await value("volt_reservations"),
});
for (let i = 0; i < 6; i++) await api("chargers", driver);
let plan, journey;
for (let day = 0; day < 10; day++) {
  journey = {
    departure_at: new Date(Date.now() + (800 + day) * 86400000).toISOString(),
  };
  plan = await api("plans", driver, journey);
  if (plan.ports.some((p) => p.charger === "A60" && !p.reason)) break;
}
if (process.argv.includes("--groq")) {
  const a = await api("assistant/messages", driver, {
    message: "Plan Oak to Bay current 40% target 80% at Garden A60.",
    journey,
  });
  record("agent", {
    mode: a.trace.mode,
    tools: a.trace.tools.map((t) => t.tool),
    status: a.trace.status,
    target: a.journey.target_pct,
  });
}
const proposal = await api("plans/" + plan.plan_id + "/proposals", driver, {
  charger: "A60",
  restaurant: "Garden",
});
const reservation = await api("proposals/" + proposal.id + "/confirm", driver, {
  confirmed: true,
});
const visit = async () =>
  (await api("visits", ops)).visits.find((v) => v.id === reservation.id);
async function command(action) {
  const v = await visit();
  return api("visits/" + v.id + "/commands", ops, {
    action,
    confirmed: true,
    revision: v.revision,
  });
}
const socket = new WebSocket("ws://127.0.0.1:8000/api/v1/events");
let ready = false,
  notice = false;
socket.onopen = () => socket.send(driver);
socket.onmessage = ({ data }) => {
  const msg = JSON.parse(data);
  if (msg.type === "ready") ready = true;
  if (msg.visit === reservation.id && msg.kind === "charger.fault")
    notice = true;
};
try {
  await until(() => ready, "socket unavailable");
  await command("accelerate");
  await until(
    async () => (await value("volt_active_sessions")) >= 1,
    "session not active",
  );
  assert.equal((await command("fault")).status, "faulted");
  record("fault submitted", { charger: "A60" });
  await until(
    async () => notice && (await faults()) === 1 && (await events()) > baseline,
    "missing fault metrics or socket",
  );
  record("CDC and socket", {
    faults: await faults(),
    events: await events(),
    socket: notice,
  });
  await until(
    async () => (await prom())?.state === "firing",
    "rule not firing",
  );
  record("Prometheus", { status: "firing" });
  const alert = await until(am, "Alertmanager did not receive");
  record("Alertmanager", {
    state: alert.status.state,
    startsAt: alert.startsAt,
  });
  record("receiver", await receipt("firing"));
} finally {
  socket.close();
  const v = await visit();
  if (!v.healthy && v.status === "faulted") await command("reset");
  else if (["charging", "paused"].includes(v.status))
    await api("visits/" + v.id + "/commands", driver, {
      action: "stop",
      confirmed: true,
      revision: v.revision,
    });
}
await until(
  async () => (await faults()) === 0 && !(await prom()) && !(await am()),
  "fault did not clear",
);
record("restored", {
  faults: await faults(),
  prometheus: "clear",
  alertmanager: "clear",
});
record("receiver", await receipt("resolved"));
mkdirSync("tmp", { recursive: true });
writeFileSync(
  "tmp/alert-evidence.json",
  JSON.stringify(evidence, null, 2) + "\n",
);
