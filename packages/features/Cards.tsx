import React from "react";
import { View } from "react-native";
import {
  Check,
  PlugZap,
  Utensils,
  Timer,
  ArrowRight,
} from "lucide-react-native";
import {
  s,
  T,
  Button,
  Hint,
  lime,
  ink,
  edge,
  muted,
  amber,
  mint,
  white,
  time,
  money,
  minutes,
  dateTime,
} from "../ui";
import { Stop } from "./shared";
import { Preview } from "../api";

export function Ports({ m }: { m: Stop }) {
  const list = m.plan?.ports ?? [];
  return (
    <View style={{ gap: 11 }}>
      <View style={s.spread}>
        <View style={s.row}>
          <PlugZap color={lime} size={20} />
          <T bold size={18}>
            Charging stops
          </T>
        </View>
        <Hint>{list.filter((p) => !p.reason).length} ports available</Hint>
      </View>
      {list.map((p) => {
        const id = p.charger,
          c = m.ports.find((v) => v.id === id);
        const selected = m.preview?.port.charger === id;
        return (
          <Button
            key={id}
            disabled={!!p.reason || m.busy}
            onPress={() => void m.load(m.ctx.journey, { charger: id }, true)}
            active={selected}
            style={{
              justifyContent: "space-between",
              paddingVertical: 12,
              borderRadius: 13,
              backgroundColor: selected ? "#203121" : "#191e1c",
              opacity: p.reason ? 0.72 : 1,
            }}
          >
            <View style={[s.flex, { gap: 6 }]}>
              <T bold color={selected ? lime : white}>
                {p.station} · {id}
              </T>
              <Hint>
                {c?.connector} · {c?.kw} kW · {time(p.arrival)}{" "}
                {p.arrival_wh >= 0
                  ? "at " +
                    Math.round(
                      (100 * p.arrival_wh) / m.ctx.journey.capacity_wh,
                    ) +
                    "%"
                  : ""}
              </Hint>
            </View>
            {p.reason ? (
              <T color={amber} size={12}>
                {p.reason.replaceAll("_", " ")}
              </T>
            ) : (
              <View style={{ alignItems: "flex-end", gap: 6 }}>
                <T bold>{money(p.cost_paise)}</T>
                <Hint>
                  {minutes(p.charge_s)} · {p.effective_kw} kW
                </Hint>
              </View>
            )}
          </Button>
        );
      })}
    </View>
  );
}

export function Meals({ m }: { m: Stop }) {
  const p = m.preview;
  if (!p) return null;
  const take = m.ctx.choice?.takeaway ?? false;
  return (
    <View style={s.card}>
      <View style={s.row}>
        <Utensils size={18} color={lime} />
        <T bold size={18}>
          Nearby dining
        </T>
      </View>
      <Hint>{p.port.station} · Simulated restaurants & prices</Hint>
      <View style={s.row}>
        {[false, true].map((v) => (
          <Button
            key={String(v)}
            active={v === take}
            onPress={() => {
              const option = p.options.find((o) => o.takeaway === v && o.fits);
              if (option)
                void m.load(
                  m.ctx.journey,
                  {
                    charger: p.port.charger,
                    restaurant: option.restaurant,
                    takeaway: v,
                  },
                  true,
                );
              else
                m.report(
                  "No matching meals for that mode. Try another port or budget.",
                );
            }}
          >
            {v ? "Takeaway" : "Dine in"}
          </Button>
        ))}
      </View>
      {p.options
        .filter((o) => o.takeaway === take)
        .map((o) => {
          const selected = p.food?.restaurant === o.restaurant;
          return (
            <Button
              key={o.restaurant}
              active={selected}
              disabled={!o.fits || m.busy}
              style={{
                flexDirection: "column",
                alignItems: "stretch",
                paddingVertical: 13,
                opacity: 1,
                backgroundColor: selected ? "#233320" : ink,
              }}
              onPress={() =>
                void m.load(
                  m.ctx.journey,
                  {
                    charger: p.port.charger,
                    restaurant: o.restaurant,
                    takeaway: take,
                  },
                  true,
                )
              }
            >
              <View style={s.spread}>
                <View style={s.row}>
                  {selected && <Check color={lime} size={16} />}
                  <T bold>{o.restaurant}</T>
                </View>
                <T bold>{money(o.price_paise)}</T>
              </View>
              <Hint>
                {o.tags.join(" · ")} / {minutes(o.steps.walk_out)} out +{" "}
                {minutes(o.steps.walk_back)} back
              </Hint>
              <Hint>
                Prep {minutes(o.steps.prepare)} · Dining {minutes(o.steps.dine)}
              </Hint>
              <T color={o.fits ? lime : amber} size={12}>
                {o.fits
                  ? "Fits · " + minutes(o.slack_s) + " spare"
                  : o.reasons.join(", ") +
                    (o.slack_s < 0
                      ? " · " + minutes(-o.slack_s) + " short"
                      : "")}
              </T>
            </Button>
          );
        })}
      {!p.options.length && <Hint>No seeded restaurants here.</Hint>}
      <Button
        onPress={() =>
          void m.load(
            m.ctx.journey,
            { charger: p.port.charger, restaurant: "" },
            true,
          )
        }
      >
        Charge only
      </Button>
    </View>
  );
}

export function Timeline({ p, buffer }: { p: Preview; buffer: number }) {
  const steps = p.food?.steps;
  const blocks = steps
    ? ([
        ["Walk out", steps.walk_out, mint],
        ["Prep", steps.prepare, "#83afff"],
        ["Dine", steps.dine, "#e8bc86"],
        ["Walk back", steps.walk_back, mint],
        ["Buffer", buffer, "#819088"],
      ] as const)
    : [];
  return (
    <View style={s.card}>
      <View style={s.spread}>
        <T size={17} bold>
          Stop timeline
        </T>
        <T bold color={lime}>
          {minutes(p.saved_s)} saved
        </T>
      </View>
      <View style={s.spread}>
        <Hint>{time(p.port.arrival)} · Arrive</Hint>
        <Hint>{time(p.port.finish)} · Resume</Hint>
      </View>
      <View style={{ gap: 8 }}>
        <View style={{ backgroundColor: lime, borderRadius: 7, padding: 8 }}>
          <T size={12} bold color={ink}>
            Charging · {minutes(p.port.charge_s)}
          </T>
        </View>
        {steps && (
          <View
            style={{
              flexDirection: "row",
              height: 24,
              backgroundColor: edge,
              borderRadius: 6,
              overflow: "hidden",
            }}
          >
            {blocks.map(([name, duration, color]) => (
              <View
                key={name}
                style={{
                  width: `${(100 * duration) / p.port.charge_s}%`,
                  backgroundColor: color,
                  borderRightColor: ink,
                  borderRightWidth: duration ? 2 : 0,
                }}
              />
            ))}
          </View>
        )}
      </View>
      <View style={s.wrap}>
        {blocks
          .filter((b) => b[1])
          .map(([name, duration, color]) => (
            <View key={name} style={[s.row, { gap: 4 }]}>
              <T color={color}>●</T>
              <Hint>
                {name} {minutes(duration)}
              </Hint>
            </View>
          ))}
      </View>
      <Hint>
        Sequential {minutes(p.sequential_s)} · Together {minutes(p.combined_s)}{" "}
        · Bay ETA {time(p.port.destination_eta)}
      </Hint>
      <View style={s.line} />
      {p.timeline.map(({ event, at }) => (
        <View key={event} style={s.spread}>
          <T size={13}>
            {(
              {
                depart: "Leave Oak",
                plug_in: "Arrive and plug in",
                walk_out_complete: "Arrive at restaurant",
                prepare_complete: "Food ready",
                dine_complete: "Finish dining",
                walk_back_complete: "Return to charger",
                unplug: "Charging complete · resume journey",
                destination: "Arrive at Bay",
              } as Record<string, string>
            )[event] ?? event}
          </T>
          <T color={mint} size={13}>
            {time(at)}
          </T>
        </View>
      ))}
    </View>
  );
}

export function Book({ m }: { m: Stop }) {
  const p = m.quote?.quote ?? m.preview;
  if (!p || m.booked) return null;
  return (
    <View style={s.card}>
      <T bold size={17}>
        Reserve your port
      </T>
      <T>
        {p.port.station} · {p.port.charger} · {money(p.port.cost_paise)}
      </T>
      <Hint>
        {dateTime(p.port.arrival)} – {time(p.port.finish)} · Charging only
      </Hint>
      {m.quote && (
        <>
          <T color={amber}>
            Review before confirming. Expires {time(m.quote.expires)}. No food
            order or payment.
          </T>
          <Button onPress={() => m.review(undefined)}>Decline</Button>
        </>
      )}
      <Button
        primary
        disabled={m.busy || m.session.identity === "ops"}
        onPress={() => void m.reserve()}
      >
        <T color={ink} bold>
          {m.quote ? "Confirm reservation" : "Review reservation"}
        </T>
        <ArrowRight color={ink} size={16} />
      </Button>
    </View>
  );
}
export function Summary({ p }: { p: Preview }) {
  return (
    <View
      style={[
        s.card,
        { backgroundColor: "#223421", borderColor: "#354d2f", gap: 10 },
      ]}
    >
      <View style={s.row}>
        <Timer color={lime} size={18} />
        <T size={12} bold cap color={lime}>
          Time saved
        </T>
      </View>
      <View style={s.spread}>
        <T size={34} bold>
          {minutes(p.saved_s)}
        </T>
        <View>
          <Hint>Stop duration</Hint>
          <T bold>{minutes(p.combined_s)}</T>
        </View>
      </View>
      <T color={muted} size={13}>
        {p.food ? p.food.restaurant + " + charging" : "Charging only"} ·{" "}
        {p.port.station}
      </T>
    </View>
  );
}
