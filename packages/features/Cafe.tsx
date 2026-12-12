import React from "react";
import { VisitPanel } from "./VisitPanel";
import { Props, Screen, useStop } from "./shared";
import { Meals, Timeline } from "./Cards";
import { T, Hint, money } from "../ui";
export default function Cafe(props: Props) {
  const m = useStop(props);
  return (
    <Screen model={m} title="Stop café">
      <VisitPanel m={m} />
      <T>
        Food preferences · {m.ctx.journey.preferences.join(", ") || "Any"} ·{" "}
        {money(m.ctx.journey.budget_paise)} budget
      </T>
      <Hint>
        Edit preferences in Planner. Choose a restaurant to compare your dining
        schedule.
      </Hint>
      <Meals m={m} />
      {m.preview && (
        <Timeline p={m.preview} buffer={m.ctx.journey.buffer_seconds} />
      )}
    </Screen>
  );
}
