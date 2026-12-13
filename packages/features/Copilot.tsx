import React, { useEffect, useState } from "react";
import { View } from "react-native";
import { Sparkles } from "lucide-react-native";
import type { Reply, Visit } from "../api";
import {
  Button,
  Field,
  T,
  Hint,
  s,
  lime,
  amber,
  mint,
  ink,
  money,
  dateTime,
  minutes,
} from "../ui";
import type { Stop } from "./shared";
import { Timeline } from "./Cards";

export const signed = (s: number) =>
  (s > 0 ? "+" : "") + (s % 60 === 0 ? minutes(s) : s + " sec");
export const mealStatus = (o: Visit["order"]) =>
  o?.takeaway && o.status === "eaten" ? "collected" : (o?.status ?? "No order");

function Recommendation({ reply, m }: { reply: Reply; m: Stop }) {
  const p = reply.preview;
  if (!p) return null;
  const { port, food } = p;
  return (
    <>
      <View style={s.wrap}>
        <View style={[s.card, { backgroundColor: ink, flexGrow: 1 }]}>
          <Hint>Seeded route · Oak → Bay</Hint>
          <T>
            Current {reply.journey.current_pct}% · Target{" "}
            {reply.journey.target_pct}%
          </T>
          <T bold size={18}>
            {port.station} · {port.charger}
          </T>
          <T>
            {dateTime(port.arrival)} → {dateTime(port.finish)}
          </T>
          <T>
            {port.effective_kw} kW · {minutes(port.charge_s)} ·{" "}
            {money(port.cost_paise)}
          </T>
          <T color={lime}>{minutes(p.saved_s)} saved</T>
        </View>
        {food && (
          <View style={[s.card, { backgroundColor: ink, flexGrow: 1 }]}>
            <Hint>Simulated dining</Hint>
            <T bold size={18}>
              {food.restaurant} · {money(food.price_paise)}
            </T>
            <T>
              {food.takeaway ? "Takeaway" : "Dine in"} ·{" "}
              {minutes(food.steps.prepare)} prep
            </T>
            <T color={food.fits ? mint : amber}>
              {minutes(food.slack_s)} margin
            </T>
            {p.options
              .filter((o) => o.fits && o.restaurant !== food.restaurant)
              .map((o) => (
                <Hint key={o.restaurant + String(o.takeaway)}>
                  Also fits · {o.restaurant} {o.takeaway ? "to go" : ""} ·{" "}
                  {money(o.price_paise)}
                </Hint>
              ))}
          </View>
        )}
      </View>
      <Timeline p={p} buffer={reply.journey.buffer_seconds} />
      {!reply.proposal && (
        <Button
          onPress={() =>
            void m.load(
              reply.journey,
              {
                charger: port.charger,
                restaurant: food?.restaurant,
                takeaway: food?.takeaway,
              },
              true,
            )
          }
        >
          Use these journey settings
        </Button>
      )}
    </>
  );
}

export function Copilot({ m, visit }: { m: Stop; visit?: Visit }) {
  const [details, showDetails] = useState(false);
  const [open, toggle] = useState(false),
    [input, type] = useState(""),
    [busy, wait] = useState(false),
    [error, fail] = useState(""),
    [mode, setMode] = useState("Checking configuration…");
  const [turns, setTurns] = useState<{ question: string; reply: Reply }[]>([]);
  const reply = turns.at(-1)?.reply,
    t = reply?.trace,
    a = reply?.proposal;
  const journeyKey = JSON.stringify(m.ctx.journey);
  useEffect(() => {
    setTurns([]);
  }, [journeyKey]);
  useEffect(() => {
    if (open)
      void m.client
        .assistantStatus()
        .then((c) =>
          setMode(
            c.enabled
              ? c.provider + " · " + c.model + " configured"
              : "Deterministic · no LLM",
          ),
        )
        .catch(() => setMode("Provider status unavailable"));
  }, [open, m.client]);
  if (m.session.identity === "ops") return null;
  async function run(task: () => Promise<void>) {
    if (busy) return;
    wait(true);
    fail("");
    try {
      await task();
    } catch (e) {
      fail(
        e instanceof Error
          ? e.message
          : "Request failed. Check your visit before retrying.",
      );
    } finally {
      wait(false);
    }
  }
  function ask(question: string) {
    void run(async () => {
      const result = await m.client.ask(
        question,
        reply?.journey ?? m.ctx.journey,
        visit?.id ?? m.ctx.visitId,
      );
      setTurns((prev) => [...prev.slice(-3), { question, reply: result }]);
      type("");
    });
  }
  async function refresh() {
    if (!t) return;
    const trace = await m.client.trace(t._id);
    setTurns((prev) =>
      prev.map((x) =>
        x.reply.trace._id === trace._id
          ? { ...x, reply: { ...x.reply, trace } }
          : x,
      ),
    );
  }
  function decide(yes: boolean) {
    if (!t) return;
    void run(async () => {
      try {
        const result = await m.client.decide(t._id, yes);
        if (result.visit) {
          m.selectVisit(result.visit);
        }
      } finally {
        await m.sync();
        await refresh();
      }
    });
  }
  const superseded =
    t?.confirmation === "pending" &&
    a &&
    a.kind !== "booking" &&
    (reply?.visit?.id !== visit?.id ||
      reply?.visit?.revision !== visit?.revision);
  const pending = t?.confirmation === "pending" && !superseded;
  return (
    <View style={s.card}>
      <View style={[s.spread, { flexWrap: "wrap" }]}>
        <View style={s.row}>
          <Sparkles color={lime} size={19} />
          <T bold size={17}>
            Volt AI Copilot
          </T>
        </View>
        <Button active={open} onPress={() => toggle(!open)}>
          {open ? "Close Copilot" : "Ask Volt"}
        </Button>
      </View>
      {open && (
        <>
          <Hint>
            {mode} · Uses your last planned inputs. With a provider configured,
            prompts go to that provider. Leave out private information.
          </Hint>
          {visit && (
            <View style={{ gap: 5 }}>
              <T color={visit.conflict || !visit.healthy ? amber : mint} bold>
                {visit.charger} · {visit.status} · {mealStatus(visit.order)} ·{" "}
                {minutes(visit.remaining)} charge left
              </T>
              <T>
                {visit.restaurant} · {minutes(visit.dining_remaining)} meal and
                walks left · {signed(visit.margin)} margin
              </T>
              {visit.suggestions.map((x) => (
                <T key={x} color={amber}>
                  {x}
                </T>
              ))}
            </View>
          )}
          {turns.map(({ question, reply: r }) => (
            <View key={r.trace._id} style={{ gap: 6 }}>
              <T color={mint}>{question}</T>
              {r.visit &&
                visit &&
                r.visit.id === visit.id &&
                r.visit.revision !== visit.revision && (
                  <Hint>Earlier assessment · before the visit changed</Hint>
                )}
              <T>{r.answer}</T>
            </View>
          ))}
          {visit?.order && turns.length > 0 && (
            <View accessibilityLiveRegion="polite">
              <T bold color={visit.conflict ? amber : mint}>
                Current visit ·{" "}
                {visit.order.takeaway
                  ? "Takeaway confirmed"
                  : "Dine-in confirmed"}{" "}
                · {mealStatus(visit.order)}
              </T>
              {!visit.closed && (
                <T>
                  {visit.conflict ? "Conflict remains" : "Schedule fits"} ·
                  Margin {signed(visit.margin)} · Extra wait{" "}
                  {minutes(visit.waiting)}
                </T>
              )}
            </View>
          )}
          {reply && t && (
            <>
              <Hint>
                {t.mode === "llm"
                  ? "LLM tool selection · " + t.model
                  : "Deterministic · no LLM output"}{" "}
                {t.error ?? ""} ·{" "}
                {superseded
                  ? "Earlier proposal · visit changed"
                  : t.confirmation}
              </Hint>
              <Recommendation reply={reply} m={m} />
              {reply.menu.map((i) => (
                <T key={i.id}>
                  {i.name} · {money(i.paise)} · {minutes(i.prep)} prep
                </T>
              ))}
              {pending && a && (
                <View style={[s.card, { backgroundColor: ink }]}>
                  <T bold color={amber}>
                    Review{" "}
                    {a.kind === "booking"
                      ? "charger reservation only"
                      : "simulated " + a.kind}{" "}
                    · expires {dateTime(a.expires)}
                  </T>
                  {a.items?.map((i) => (
                    <T key={i.id}>
                      {i.qty} × {i.name}
                    </T>
                  ))}
                  {a.total !== undefined && (
                    <T>
                      {reply.visit?.charger} · {reply.visit?.restaurant} ·{" "}
                      {a.takeaway ? "Takeaway" : "Dine in"} · {money(a.total)} ·{" "}
                      {a.margin !== undefined &&
                        signed(a.margin) + " projected margin"}
                    </T>
                  )}
                  <View style={s.wrap}>
                    <Button
                      disabled={busy}
                      primary
                      onPress={() => decide(true)}
                    >
                      Confirm {a.kind}
                    </Button>
                    <Button disabled={busy} onPress={() => decide(false)}>
                      Decline
                    </Button>
                  </View>
                </View>
              )}
              {t.confirmation === "confirmed" && (
                <T color={lime}>
                  Confirmed · View your stop in Driver or Café.
                </T>
              )}
              <Hint>Tool trace · {t._id}</Hint>
              <Button onPress={() => showDetails(!details)}>
                {details ? "Hide results" : "Show tool results"}
              </Button>
              <View style={s.wrap}>
                {t.tools.map((step, i) => (
                  <Hint key={i}>
                    {step.tool} · {step.status} · {step.duration_ms} ms
                    {details &&
                      step.summary &&
                      " · " + JSON.stringify(step.summary)}
                  </Hint>
                ))}
              </View>
              <Button disabled={busy} onPress={() => void run(refresh)}>
                Refresh trace
              </Button>
            </>
          )}
          {error && <T color={amber}>{error}</T>}
          {busy && <T color={lime}>Checking your stop…</T>}
          {!pending && (
            <>
              <View style={s.wrap}>
                {[
                  "Plan Oak to Bay 40% to 80% veg under ₹300",
                  "Find a restaurant that fits",
                  "Propose a booking A60 Garden",
                  ...(visit
                    ? [
                        "Charging and dining status",
                        "Explain delay and suggest takeaway",
                        "Order one meal",
                      ]
                    : []),
                ].map((x) => (
                  <Button key={x} disabled={busy} onPress={() => ask(x)}>
                    {x}
                  </Button>
                ))}
              </View>
              <View style={s.row}>
                <Field
                  label="Ask about your stop"
                  value={input}
                  change={type}
                />
                <Button
                  primary
                  disabled={busy || !input.trim()}
                  onPress={() => ask(input.trim())}
                >
                  Send
                </Button>
              </View>
            </>
          )}
        </>
      )}
    </View>
  );
}
