import React from "react";
import { Copilot } from "./Copilot";
import { VisitPanel } from "./VisitPanel";
import { View, useWindowDimensions } from "react-native";
import { Form } from "./Form";
import { Book, Meals, Ports, Summary, Timeline } from "./Cards";
import { RouteMap } from "./RouteMap";
import { Props, Screen, useStop } from "./shared";
export default function Planner(props: Props) {
  const m = useStop(props),
    p = m.preview,
    w = useWindowDimensions().width;
  const map = (
    <RouteMap
      station={p?.port.station}
      pick={(name) => {
        const port = m.plan?.ports.find((v) => v.station === name && !v.reason);
        if (port) void m.load(m.ctx.journey, { charger: port.charger }, true);
        else m.report("No compatible, reachable port available at " + name);
      }}
    />
  );
  const schedule = p && (
    <Timeline p={p} buffer={m.ctx.journey.buffer_seconds} />
  );
  const summary = p && <Summary p={p} />;
  return (
    <Screen model={m} title="Smart Stop Planner">
      <Copilot
        m={m}
        visit={
          m.feed.visits.find((v) => v.id === m.booked?.id) ??
          m.feed.visits.find((v) => !v.closed)
        }
      />
      {m.booked && <VisitPanel m={m} focus={m.booked.id} />}
      {w >= 1100 ? (
        <View style={{ flexDirection: "row", gap: 20 }}>
          <View style={{ width: "25%", minWidth: 288, gap: 18 }}>
            <Form key={JSON.stringify(m.ctx.journey)} m={m} />
            <Book m={m} />
          </View>
          <View style={{ flex: 1, gap: 18 }}>
            {map}
            <Ports m={m} />
            {schedule}
          </View>
          <View style={{ width: "27%", minWidth: 296, gap: 18 }}>
            {summary}
            <Meals m={m} />
          </View>
        </View>
      ) : (
        <>
          <Form key={JSON.stringify(m.ctx.journey)} m={m} />
          {map}
          {summary}
          <Ports m={m} />
          <Meals m={m} />
          {schedule}
          <Book m={m} />
        </>
      )}
    </Screen>
  );
}
