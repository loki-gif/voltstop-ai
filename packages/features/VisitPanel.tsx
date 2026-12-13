import React, { useEffect, useState } from "react";
import {
  View,
  Modal,
  ScrollView,
  useWindowDimensions,
  Linking,
  Platform,
} from "react-native";
import { BatteryCharging, Utensils, Radio } from "lucide-react-native";
import { Visit, MenuItem, VisitCommand, Action } from "../api";
import {
  s,
  T,
  Button,
  Hint,
  lime,
  ink,
  mint,
  edge,
  amber,
  minutes,
  money,
  dateTime,
} from "../ui";
import type { Stop } from "./shared";
import { Copilot, mealStatus, signed } from "./Copilot";

const labels: Record<Action, string> = {
  start: "Start simulated charge",
  pause: "Pause",
  resume: "Resume",
  stop: "Stop charging",
  order: "Place simulated order",
  takeaway: "Switch to takeaway",
  leave: "Resume journey",
  accelerate: "Start accelerated demo",
  delay: "Delay prep +6 min",
  faster: "Shorten ETA",
  slower: "Extend ETA",
  fault: "Simulate fault",
  ready: "Mark ready",
  reset: "Reset demo controls",
};
const stamp = (t: number) =>
  Math.floor(t / 60) + ":" + String(t % 60).padStart(2, "0");
function Track({
  name,
  value,
  color,
}: {
  name: string;
  value: number;
  color: string;
}) {
  return (
    <View style={{ gap: 6 }}>
      <Hint>{name}</Hint>
      <View
        style={{
          backgroundColor: edge,
          borderRadius: 8,
          height: 10,
          overflow: "hidden",
        }}
      >
        <View
          style={{
            backgroundColor: color,
            height: 10,
            width: `${Math.max(0, Math.min(100, value))}%`,
          }}
        />
      </View>
    </View>
  );
}
function Incidents({ m }: { m: Stop }) {
  const [feed, setFeed] =
    useState<Awaited<ReturnType<typeof m.client.incidents>>>();
  const [failed, setFailed] = useState(false);
  useEffect(() => {
    let live = true;
    async function read() {
      try {
        const data = await m.client.incidents();
        if (live) {
          setFeed(data);
          setFailed(false);
        }
      } catch {
        if (live) setFailed(true);
      }
    }
    void read();
    const timer = setInterval(() => void read(), 5000);
    return () => {
      live = false;
      clearInterval(timer);
    };
  }, [m.client]);
  return (
    <View style={s.card}>
      <View style={[s.spread, { flexWrap: "wrap" }]}>
        <T bold>Alertmanager · recent notifications</T>
        {feed &&
          Platform.OS === "web" &&
          /^https?:\/\//.test(feed.dashboard) && (
            <Button onPress={() => void Linking.openURL(feed.dashboard)}>
              Open Grafana
            </Button>
          )}
      </View>
      {failed ? (
        <T color={amber}>Incident feed unavailable</T>
      ) : !feed ? (
        <Hint>Checking notifications…</Hint>
      ) : !feed.incidents.length ? (
        <Hint>
          No notifications recorded. Start the monitoring profile to receive
          alerts.
        </Hint>
      ) : (
        feed.incidents.slice(0, 4).map((row) => (
          <View key={row.at} style={[s.spread, { flexWrap: "wrap" }]}>
            <T color={row.status === "firing" ? amber : mint}>
              {row.name} · {row.status}
            </T>
            <Hint>{new Date(row.at).toLocaleString()}</Hint>
          </View>
        ))
      )}
    </View>
  );
}
function current(v: Visit) {
  return (
    !v.closed &&
    !v.expired &&
    ["charging", "paused", "completed", "reserved"].includes(v.status)
  );
}
export function selectedVisit(m: Stop) {
  const rows = m.feed.visits;
  if (m.ctx.visitId) return rows.find((v) => v.id === m.ctx.visitId);
  return (
    rows.find((v) => current(v) && v.status !== "reserved") ??
    rows.find(current)
  );
}
export function VisitPanel({ m, focus }: { m: Stop; focus?: string }) {
  const [group, expand] = useState("");
  const rows = m.feed.visits;
  const v = focus ? rows.find((row) => row.id === focus) : selectedVisit(m);
  if (!rows.length)
    return (
      <>
        {m.session.identity === "ops" && <Incidents m={m} />}
        <Hint>No visits yet. Confirm a reservation in Planner to begin.</Hint>
      </>
    );
  return (
    <View style={{ gap: 14 }}>
      {!focus && (
        <>
          <T bold size={18}>
            {m.session.identity === "ops" ? "Demo operations" : "Your visits"}
          </T>
          <View style={s.wrap}>
            {["Current & upcoming", "Visit history"].map((name) => (
              <Button
                key={name}
                active={name === group}
                onPress={() => expand(group === name ? "" : name)}
              >
                {name}
              </Button>
            ))}
          </View>
          {v && (
            <Hint>
              Selected · {v.charger} · {dateTime(v.arrival)} · {v.driver} ·{" "}
              {v.id.slice(0, 8)}
            </Hint>
          )}
          {!!group && (
            <ScrollView horizontal showsHorizontalScrollIndicator>
              <View style={[s.row, { paddingBottom: 8 }]}>
                {rows
                  .filter(
                    (row) => current(row) === (group === "Current & upcoming"),
                  )
                  .map((row) => (
                    <Button
                      key={row.id}
                      active={row.id === v?.id}
                      onPress={() => {
                        m.selectVisit(row.id);
                        expand("");
                      }}
                    >
                      <View style={{ gap: 4 }}>
                        <T bold size={13}>
                          {row.charger} ·{" "}
                          {row.closed
                            ? "departed"
                            : row.expired
                              ? "expired"
                              : row.status}{" "}
                          · {row.id.slice(0, 6)}
                        </T>
                        <Hint>
                          {dateTime(row.arrival)} · {row.driver}
                          {row.order ? " · " + money(row.order.total) : ""}
                        </Hint>
                      </View>
                    </Button>
                  ))}
              </View>
            </ScrollView>
          )}
        </>
      )}
      {v ? (
        <VisitDetail key={v.id} v={v} m={m} showCopilot={!focus} />
      ) : (
        <Hint>Select a visit to view its details.</Hint>
      )}
      {!focus && m.session.identity === "ops" && <Incidents m={m} />}
    </View>
  );
}

function VisitDetail({
  v,
  m,
  showCopilot,
}: {
  v: Visit;
  m: Stop;
  showCopilot: boolean;
}) {
  const wide = useWindowDimensions().width > 850;
  const [menu, setMenu] = useState<MenuItem[]>([]);
  const [cart, update] = useState<Record<string, number>>({});
  const [take, toggle] = useState(v.takeaway);
  const [pending, review] = useState<{ cmd: VisitCommand; key: string }>();
  const [busy, wait] = useState(false);
  const [error, report] = useState("");
  const admin = m.session.identity === "ops";
  const active = v.status === "charging" || v.status === "paused";
  const reserved = v.status === "reserved";
  const o = v.order;
  const kitchen = o && ["scheduled", "preparing"].includes(o.status);
  const changes = m.feed.events.filter((e) => e.visit === v.id);
  const total = menu.reduce(
    (sum, item) => sum + item.paise * (cart[item.id] || 0),
    0,
  );
  const prep = Math.max(
    0,
    ...menu.filter((i) => cart[i.id]).map((i) => i.prep),
  );
  useEffect(() => {
    if (!admin && !o && v.restaurant)
      m.client
        .menu(v.id)
        .then(setMenu)
        .catch(() => report("Menu unavailable. Reopen the visit to retry."));
  }, [v.id, v.restaurant, admin, m.client, !!o]);
  function ask(action: Action) {
    report("");
    review({
      cmd: {
        action,
        revision: v.revision,
        confirmed: true,
        ...(action === "order"
          ? { cart, total_paise: total, takeaway: take }
          : {}),
      },
      key: v.id + "-" + action + "-" + v.revision,
    });
  }
  async function commit() {
    if (!pending || busy) return;
    wait(true);
    try {
      await m.client.command(v.id, pending.cmd, pending.key);
      if (!admin) m.selectVisit(v.id);
    } catch (e) {
      report(String(e));
    } finally {
      review(undefined);
      await m.sync();
      wait(false);
    }
  }
  const warning = !v.closed && v.conflict;
  const pickup = !admin && kitchen && v.pickup;
  const control = (action: Action, primary = false) => (
    <Button
      key={action}
      disabled={busy}
      primary={primary}
      onPress={() => ask(action)}
    >
      {labels[action]}
    </Button>
  );
  return (
    <View style={{ gap: 14 }}>
      {warning ? (
        <View
          accessibilityRole="alert"
          accessibilityLiveRegion="polite"
          style={[s.card, { borderColor: amber, backgroundColor: "#302719" }]}
        >
          <T size={19} bold color={amber}>
            Schedule conflict
          </T>
          {v.prep_delay > 0 && (
            <T bold>
              Restaurant preparation delayed by {minutes(v.prep_delay)}
            </T>
          )}
          {(!v.healthy || v.status === "faulted") && (
            <T>Charger unavailable. Review another port in Planner.</T>
          )}
          {o && (
            <>
              <T>
                Charging left · {minutes(v.remaining)} / Meal and walks left ·{" "}
                {minutes(v.dining_remaining)}
              </T>
              <T>
                Safety buffer · {minutes(v.buffer)} / Safety margin ·{" "}
                {signed(v.margin)}
              </T>
              <T>Extra wait beyond charging · {minutes(v.waiting)}</T>
              {pickup && (
                <>
                  <T bold>
                    Takeaway recovers {minutes(pickup.recovery)} · Projected
                    margin {signed(pickup.margin)}
                  </T>
                  {control("takeaway", true)}
                  <Hint>
                    Review first. Your order stays unchanged until confirmation.
                  </Hint>
                </>
              )}
            </>
          )}
        </View>
      ) : (
        !v.closed &&
        o?.takeaway &&
        v.dining_remaining > 0 && (
          <View
            accessibilityLiveRegion="polite"
            style={[s.card, { borderColor: mint }]}
          >
            <T bold color={mint}>
              Takeaway confirmed · Schedule fits · Margin {signed(v.margin)}
            </T>
          </View>
        )
      )}
      {showCopilot && <Copilot m={m} visit={v} />}
      <View style={[s.card, { gap: 10 }]}>
        <View style={s.row}>
          <Radio size={18} color={lime} />
          <T bold>
            {v.charger} · {v.closed ? "Visit complete" : v.status} · {v.speed}×
            simulation
          </T>
        </View>
        <Hint>
          Visit {v.id} · Revision {v.revision}
        </Hint>
        {v.ended != null && (
          <Hint>
            {v.closed
              ? "Visit clock frozen at departure."
              : "Charging ended. Simulated idle time continues until Resume journey."}
          </Hint>
        )}
        {v.expired && (
          <Hint>
            Reservation expired · Select a current visit or plan another stop.
          </Hint>
        )}
        {reserved && !v.expired && (
          <Hint>
            Start jumps to the reserved arrival in simulation. Order first to
            synchronise your walk and meal.
          </Hint>
        )}
        {!!error && <T color={amber}>{error}</T>}
        {!v.healthy && <T color={amber}>Charger unavailable · Start blocked</T>}
        {admin ? (
          <View style={s.wrap}>
            {reserved && !v.expired && v.healthy && control("accelerate", true)}
            {active && control("fault")}
            {v.status === "charging" && [control("faster"), control("slower")]}
            {kitchen && control("delay")}
            {kitchen && !reserved && control("ready")}
            {((v.status === "faulted" && !v.healthy) || active) &&
              control("reset", true)}
          </View>
        ) : (
          <View style={s.wrap}>
            {reserved && !v.expired && v.healthy && control("start", true)}
            {active && [
              control(v.status === "paused" ? "resume" : "pause"),
              control("stop"),
            ]}
            {!active &&
              !reserved &&
              !v.closed &&
              (!o || o.status === "returned") &&
              control("leave", true)}
          </View>
        )}
      </View>
      <View
        style={{
          gap: 14,
          flexDirection: wide ? "row" : "column",
          alignItems: "stretch",
        }}
      >
        <View style={[s.card, wide && s.flex]}>
          <View style={s.row}>
            <BatteryCharging size={22} color={lime} />
            <T bold size={18}>
              Charging session
            </T>
          </View>
          <View style={s.spread}>
            <T bold size={32} color={lime}>
              {v.battery}%
            </T>
            <T bold>{v.kw} kW</T>
          </View>
          <Track
            name={"Battery · target " + v.target + "%"}
            value={v.battery}
            color={lime}
          />
          <View style={s.spread}>
            <T>{v.kwh} kWh delivered</T>
            <T bold>{money(v.cost)}</T>
          </View>
          <T size={19} bold>
            {minutes(v.remaining)} real-world estimate
          </T>
          <Hint>
            {stamp(Math.ceil(v.remaining / v.speed))} demo countdown ·{" "}
            {stamp(v.elapsed)} total simulated visit (min:sec)
          </Hint>
          <Hint>
            {v.ended != null && (
              <>
                Time to charge end {stamp(v.ended)} · Post-charge idle{" "}
                {stamp(v.idle)} ·{" "}
              </>
            )}
            Overlap saved {minutes(v.saved)}
          </Hint>
          <Hint>
            Target estimate {money(v.estimated_cost)} · Nominal {v.nominal_kw}{" "}
            kW
          </Hint>
          {v.kw > v.nominal_kw && (
            <T color={amber}>Demo ETA override above rated power</T>
          )}
        </View>
        <View style={[s.card, wide && s.flex]}>
          <View style={s.row}>
            <Utensils size={19} color={mint} />
            <T bold size={17}>
              {v.restaurant || "Charge only"} · Simulated
            </T>
          </View>
          {o ? (
            <>
              <View style={s.spread}>
                <T bold color={mint}>
                  {mealStatus(o)} · {o.takeaway ? "Takeaway" : "Dine in"}
                </T>
                <T bold>{money(o.total)}</T>
              </View>
              {o.items.map((i) => (
                <Hint key={i.id}>
                  {i.qty} × {i.name} · {money(i.paise * i.qty)}
                </Hint>
              ))}
              <Track
                name="Meal and return walk"
                value={(100 * v.elapsed) / Math.max(1, o.back)}
                color={mint}
              />
              <Hint>
                Food ready at +{stamp(o.ready)} · Return at +{stamp(o.back)}
              </Hint>
              {!warning &&
                kitchen &&
                !admin &&
                !o.takeaway &&
                control("takeaway")}
            </>
          ) : !admin && !v.expired && (active || reserved) && v.restaurant ? (
            <>
              {menu.map((i) => (
                <View key={i.id} style={s.spread}>
                  <View style={s.flex}>
                    <T bold>{i.name}</T>
                    <Hint>
                      {money(i.paise)} · {minutes(i.prep)}
                    </Hint>
                  </View>
                  <Button
                    label={"Remove " + i.name}
                    onPress={() =>
                      update({
                        ...cart,
                        [i.id]: Math.max(0, (cart[i.id] || 0) - 1),
                      })
                    }
                  >
                    −
                  </Button>
                  <T>{cart[i.id] || 0}</T>
                  <Button
                    label={"Add " + i.name}
                    onPress={() =>
                      update({
                        ...cart,
                        [i.id]: Math.min(9, (cart[i.id] || 0) + 1),
                      })
                    }
                  >
                    +
                  </Button>
                </View>
              ))}
              <View style={s.row}>
                <Button active={!take} onPress={() => toggle(false)}>
                  Dine in
                </Button>
                <Button active={take} onPress={() => toggle(true)}>
                  Takeaway
                </Button>
              </View>
              <Hint>
                Cart {money(total)} / {money(v.budget)} · Prep {minutes(prep)}
              </Hint>
              <Button
                primary
                disabled={!total || busy || total > v.budget}
                onPress={() => ask("order")}
              >
                Place simulated order
              </Button>
            </>
          ) : (
            <Hint>No meal ordered.</Hint>
          )}
        </View>
      </View>
      {(o || v.conflict || v.suggestions.length > 0) && (
        <View style={s.card}>
          <T bold color={v.conflict ? amber : lime} size={17}>
            Stop schedule · {minutes(v.margin)} margin
          </T>
          <Track
            name={"Remaining charge · " + minutes(v.remaining)}
            color={lime}
            value={
              (100 * v.remaining) / Math.max(1, v.remaining, v.dining_remaining)
            }
          />
          <Track
            name={"Remaining meal and walk · " + minutes(v.dining_remaining)}
            color={mint}
            value={
              (100 * v.dining_remaining) /
              Math.max(1, v.remaining, v.dining_remaining)
            }
          />
          <Hint>
            Safety buffer {minutes(v.buffer)} · Extra wait beyond charging{" "}
            {minutes(v.waiting)}
          </Hint>
          {v.suggestions.map((text) => (
            <T color={amber} key={text}>
              {text}
            </T>
          ))}
        </View>
      )}
      {v.closed && (
        <View style={s.card}>
          <T size={19} bold>
            Journey resumed · {minutes(v.saved)} saved
          </T>
          <T>
            {v.kwh} kWh · {money(v.cost)} charge · {money(o?.total || 0)}{" "}
            simulated food
          </T>
        </View>
      )}
      <View style={s.card}>
        <T bold>Visit notifications</T>
        {!changes.length && <Hint>Waiting for activity</Hint>}
        {changes.slice(0, admin ? 12 : 5).map((e) => (
          <View key={e.id} style={s.spread}>
            <T size={13} color={e.kind === "food.ready" ? mint : lime}>
              {e.kind}
            </T>
            <Hint>
              {e.id.slice(0, 6)} · r{e.revision}
            </Hint>
          </View>
        ))}
      </View>
      <Modal
        visible={!!pending}
        transparent
        animationType="fade"
        onRequestClose={() => review(undefined)}
      >
        <View
          style={{
            flex: 1,
            backgroundColor: "#000a",
            alignItems: "center",
            justifyContent: "center",
            padding: 20,
          }}
        >
          <View
            style={[
              s.card,
              { maxWidth: 430, width: "100%", backgroundColor: ink },
            ]}
          >
            {pending && (
              <>
                <T bold size={20}>
                  {labels[pending.cmd.action]}?
                </T>
                <Hint>
                  {v.charger} · {v.id.slice(0, 8)} · Simulated visit only
                </Hint>
                {pending.cmd.action === "takeaway" && v.pickup && (
                  <T>
                    Collect instead of dining in · Recover{" "}
                    {minutes(v.pickup.recovery)} · Projected margin{" "}
                    {signed(v.pickup.margin)}
                  </T>
                )}
                {pending.cmd.action === "order" && (
                  <T>
                    {v.restaurant} · {take ? "Takeaway" : "Dine in"} ·{" "}
                    {money(total)} · {minutes(prep)} prep
                  </T>
                )}
                {v.revision !== pending.cmd.revision && (
                  <T color={amber}>Visit updated. Close to review again.</T>
                )}
                <Button
                  primary
                  disabled={busy || v.revision !== pending.cmd.revision}
                  onPress={() => void commit()}
                >
                  Confirm action
                </Button>
                <Button disabled={busy} onPress={() => review(undefined)}>
                  Go back
                </Button>
              </>
            )}
          </View>
        </View>
      </Modal>
    </View>
  );
}
