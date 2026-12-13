import React, { useState } from "react";
import { View } from "react-native";
import {
  BatteryCharging,
  MapPin,
  ArrowRight,
  Utensils,
  SlidersHorizontal,
} from "lucide-react-native";
import { s, T, Field, Button, Hint, lime, ink, amber } from "../ui";
import { Journey } from "../api";
import { Stop } from "./shared";
function local(iso: string) {
  const d = new Date(iso);
  return new Date(+d - d.getTimezoneOffset() * 60000)
    .toISOString()
    .slice(0, 16)
    .replace("T", " ");
}
export function Form({ m }: { m: Stop }) {
  const j = m.ctx.journey;
  const [draft, set] = useState({
    date: local(j.departure_at),
    current: String(j.current_pct),
    target: String(j.target_pct),
    capacity: String(j.capacity_wh / 1000),
    power: String(j.max_kw),
    consumption: String(j.wh_per_km),
    tags: j.preferences.join(", "),
    budget: String(j.budget_paise / 100),
    dine: String(j.dining_seconds / 60),
    buffer: String(j.buffer_seconds / 60),
  });
  const [connector, plug] = useState(j.connector);
  const [more, expand] = useState(false);
  const [error, warn] = useState("");
  const field = (label: string, key: keyof typeof draft) => (
    <Field
      label={label}
      numeric={key !== "date" && key !== "tags"}
      value={draft[key]}
      change={(value) => set({ ...draft, [key]: value })}
    />
  );
  function submit() {
    const entered = draft.date.trim();
    const twelve =
      /^(\d{4}-\d\d-\d\d) (0?[1-9]|1[0-2]):([0-5]\d)\s*(am|pm)$/i.exec(entered);
    const normalized = twelve
      ? twelve[1] +
        " " +
        String(
          (Number(twelve[2]) % 12) +
            (twelve[4].toLowerCase() === "pm" ? 12 : 0),
        ).padStart(2, "0") +
        ":" +
        twelve[3]
      : entered;
    const date = new Date(normalized.replace(" ", "T"));
    if (
      !Number.isFinite(+date) ||
      local(date.toISOString()) !== normalized ||
      +date <= Date.now()
    )
      return warn(
        "Enter a future local date and time, YYYY-MM-DD followed by 14:30 or 02:30 PM.",
      );
    for (const [key, v] of Object.entries(draft))
      if (
        !["date", "tags"].includes(key) &&
        (!v.trim() || !Number.isFinite(Number(v)))
      )
        return warn("Enter a number for " + key);
    const next: Journey = {
      ...j,
      departure_at: date.toISOString(),
      current_pct: +draft.current,
      target_pct: +draft.target,
      capacity_wh: Math.round(+draft.capacity * 1000),
      max_kw: +draft.power,
      wh_per_km: +draft.consumption,
      connector,
      preferences: draft.tags
        .split(",")
        .map((t) => t.trim())
        .filter(Boolean),
      budget_paise: Math.round(+draft.budget * 100),
      dining_seconds: +draft.dine * 60,
      buffer_seconds: +draft.buffer * 60,
    };
    warn("");
    void m.load(next, { charger: "" }, true);
  }
  return (
    <View style={s.card}>
      <View style={s.row}>
        <SlidersHorizontal size={18} color={lime} />
        <T size={18} bold>
          Your journey
        </T>
      </View>
      <View
        style={[
          s.row,
          {
            backgroundColor: ink,
            borderRadius: 11,
            padding: 12,
            justifyContent: "space-between",
          },
        ]}
      >
        <MapPin size={17} color={lime} />
        <T bold>Oak</T>
        <ArrowRight size={16} color={lime} />
        <T bold>Bay</T>
        <Hint>Seeded</Hint>
      </View>
      {field("Local departure · YYYY-MM-DD HH:mm", "date")}
      <T size={13}>Local time · 09:00 AM or 21:00</T>
      <View style={s.line} />
      <View style={s.spread}>
        <View style={s.row}>
          <BatteryCharging size={18} color={lime} />
          <T bold>Vehicle</T>
        </View>
        <Button onPress={() => expand(!more)}>
          {more ? "Done" : connector + "  ›"}
        </Button>
      </View>
      <View style={s.row}>
        {field("Battery now %", "current")}
        {field("Target %", "target")}
      </View>
      {more ? (
        <>
          <View style={s.row}>
            {(["CCS2", "Type 2"] as const).map((v) => (
              <Button key={v} active={connector === v} onPress={() => plug(v)}>
                {v}
              </Button>
            ))}
          </View>
          <View style={s.row}>
            {field("Capacity kWh", "capacity")}
            {field("Max kW", "power")}
          </View>
          {field("Consumption Wh/km", "consumption")}
        </>
      ) : (
        <Hint>
          {draft.capacity} kWh · {draft.power} kW · {draft.consumption} Wh/km
        </Hint>
      )}
      <View style={s.line} />
      <View style={s.row}>
        <Utensils color={lime} size={17} />
        <T bold>Dining preferences</T>
      </View>
      {field("Food tags · veg, indian or grill", "tags")}
      <View style={s.row}>
        {field("Budget ₹", "budget")}
        {field("Dining min", "dine")}
        {field("Buffer min", "buffer")}
      </View>
      {!!error && <T color={amber}>{error}</T>}
      <Button primary disabled={m.busy} onPress={submit}>
        <T bold color={ink}>
          Plan my stop
        </T>
        <ArrowRight size={17} color={ink} />
      </Button>
    </View>
  );
}
