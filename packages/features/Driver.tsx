import React, { useState } from "react";
import { View } from "react-native";
import { Props, Screen, useStop } from "./shared";
import { s, T, Hint, dateTime, time, lime, Button } from "../ui";
import { Ports, Book } from "./Cards";
import { VisitPanel } from "./VisitPanel";
export default function Driver(props: Props) {
  const m = useStop(props);
  const [history, expand] = useState(false);
  return (
    <Screen model={m} title="Driver dashboard">
      <VisitPanel m={m} />
      <View style={s.card}>
        <Button active={history} onPress={() => expand(!history)}>
          Reservation history ({m.history.length})
        </Button>
        {!m.history.length && <Hint>No reservations yet.</Hint>}
        {history &&
          m.history.map((b) => (
            <View style={s.spread} key={b.id}>
              <T bold color={lime}>
                {b.charger}
              </T>
              <Hint>
                {dateTime(b.start_at)} – {time(b.end_at)}
              </Hint>
              <Hint>{b.id.slice(0, 8)}</Hint>
            </View>
          ))}
      </View>
      <View style={s.card}>
        <T bold>
          Operations · {m.ports.filter((c) => c.healthy).length}/
          {m.ports.length} ports healthy
        </T>
        <Hint>
          Event stream · {m.live} · {m.last || "Listening for changes"}
        </Hint>
      </View>
      <Ports m={m} />
      <Book m={m} />
    </Screen>
  );
}
