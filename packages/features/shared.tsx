import { Credentials, ProfileButton } from "./Account";
import React, { useEffect, useMemo, useRef, useState } from "react";
import {
  ActivityIndicator,
  ScrollView,
  Text,
  View,
  useWindowDimensions,
} from "react-native";
import {
  Zap,
  ArrowRight,
  LogOut,
  Route,
  PlugZap,
  Coffee,
} from "lucide-react-native";
import {
  api,
  Booking,
  Feed,
  Charger,
  Journey,
  Choice,
  Session,
  Plan,
  Preview,
  Proposal,
  User,
} from "../api";
import { T, s, Button, Hint, lime, ink, edge, muted, amber } from "../ui";
export const names = ["Planner", "Driver", "Café"];
export type Context = { journey: Journey; choice?: Choice; visitId?: string };
export type Props = {
  session: Session;
  base: string;
  initial: Context;
  save: (v: Context) => void;
  logout: () => void;
};
export function Login({
  base,
  enter,
}: {
  base: string;
  enter: (v: Session) => void;
}) {
  const [error, set] = useState("");
  const [demo, showDemo] = useState(false);
  const [user, select] = useState<User>("asha");
  const [busy, wait] = useState(false);
  return (
    <ScrollView
      style={{ backgroundColor: ink }}
      contentContainerStyle={{
        flexGrow: 1,
        backgroundColor: ink,
        alignItems: "center",
        justifyContent: "center",
        padding: 22,
      }}
    >
      <View
        style={[s.card, { maxWidth: 460, width: "100%", padding: 24, gap: 14 }]}
      >
        <Brand />
        <T bold size={32}>
          Recharge your vehicle.{"\n"}Refresh yourself.{"\n"}Resume your
          journey.
        </T>
        <Credentials {...{ base, enter, showDemo }} />
        {demo && (
          <>
            <View style={s.line} />
            <Hint>Demo access · choose a local demo identity</Hint>
            <View style={s.wrap}>
              {(["asha", "ravi", "ops"] as const).map((v) => (
                <Button key={v} onPress={() => select(v)} active={user === v}>
                  {v === "ops" ? "Operator" : v === "asha" ? "Asha" : "Ravi"}
                </Button>
              ))}
            </View>
            {!!error && <T color={amber}>{error}</T>}
            <Button
              primary
              disabled={busy}
              onPress={async () => {
                wait(true);
                try {
                  enter(await api(base).login(user));
                } catch {
                  set("Cannot reach the BFF. Check the server address.");
                } finally {
                  wait(false);
                }
              }}
            >
              <T bold color={ink}>
                {busy ? "Connecting…" : "Open planner"}
              </T>
              <ArrowRight size={17} color={ink} />
            </Button>
          </>
        )}
      </View>
    </ScrollView>
  );
}
export function Header({
  index,
  select,
  logout,
  session,
  bottom = false,
  base,
  rename,
}: {
  index: number;
  select?: (i: number) => void;
  logout: () => void;
  session: Session;
  bottom?: boolean;
  base?: string;
  rename?: (name: string) => void;
}) {
  const small = useWindowDimensions().width < 760;
  const nav = (
    <View style={[s.row, { gap: 4, justifyContent: "center" }]}>
      {[Route, PlugZap, Coffee].map((Icon, i) => (
        <Button
          key={i}
          style={{
            backgroundColor: index === i ? "#263421" : ink,
            borderWidth: 0,
            paddingHorizontal: small ? 9 : 16,
          }}
          onPress={() => select?.(i)}
        >
          <Icon size={16} color={index === i ? lime : muted} />
          <T size={13} bold color={index === i ? lime : muted}>
            {names[i]}
          </T>
        </Button>
      ))}
    </View>
  );
  if (bottom && !small) return null;
  return (
    <View
      style={[
        bottom ? { alignItems: "center" } : s.spread,
        {
          paddingHorizontal: small ? 12 : "4%",
          paddingVertical: 12,
          borderColor: edge,
          borderBottomWidth: 1,
          backgroundColor: ink,
        },
      ]}
    >
      {bottom ? (
        nav
      ) : (
        <>
          <Brand />
          {!small && select && nav}
          {base && rename && session.sid && (
            <ProfileButton {...{ base, rename, session }} />
          )}
          <Button label="Sign out" onPress={logout}>
            <T size={13}>
              {small && session.sid
                ? ""
                : (session.name || session.identity).slice(0, 12).toUpperCase()}
            </T>
            <LogOut color={muted} size={15} />
          </Button>
        </>
      )}
    </View>
  );
}
export function useStop({ base, session, initial, save }: Props) {
  const client = useMemo(() => api(base, session.token), [base, session.token]);
  const [ctx, set] = useState(initial);
  const [ports, catalog] = useState<Charger[]>([]);
  const [plan, planned] = useState<Plan>();
  const [preview, show] = useState<Preview>();
  const [quote, review] = useState<Proposal>();
  const [booked, success] = useState<Booking>();
  const [history, list] = useState<Booking[]>([]);
  const [busy, wait] = useState(false);
  const [error, report] = useState("");
  const [live, status] = useState("Connecting");
  const [last, event] = useState("");
  const seq = useRef(0);
  const current = useRef(ctx);
  const pending = useRef(false);
  const [feed, setFeed] = useState<Feed>({ visits: [], events: [] });
  const [visitError, setVisitError] = useState("");
  const readId = useRef(0);
  function selectVisit(visitId: string) {
    current.current = { ...current.current, visitId };
    set(current.current);
    save(current.current);
  }
  async function sync() {
    const request = ++readId.current;
    try {
      const fresh = await client.visits();
      if (request === readId.current) {
        setFeed(fresh);
        setVisitError("");
      }
    } catch {
      if (request === readId.current)
        setVisitError("Visit connection interrupted. Retrying…");
    }
  }
  async function load(
    journey = current.current.journey,
    choice = current.current.choice,
    reset = false,
  ) {
    const id = ++seq.current;
    wait(true);
    report("");
    review(undefined);
    if (reset) {
      success(undefined);
      planned(undefined);
      show(undefined);
    }
    try {
      const [all, p, h] = await Promise.all([
        client.catalog(),
        client.plan(journey),
        client.history(),
      ]);
      if (id !== seq.current) return;
      catalog(all);
      planned(p);
      list(h);
      const available = p.ports.filter((port) => !port.reason);
      const port =
        available.find((port) => port.charger === choice?.charger) ??
        available[0];
      let selection: Choice | undefined;
      let data: Preview | undefined;
      if (port) {
        selection = { charger: port.charger };
        data = await client.preview(p.plan_id, selection);
        const options = data.options.filter((o) => o.fits);
        const food =
          options.find(
            (o) =>
              o.restaurant === choice?.restaurant &&
              o.takeaway === !!choice.takeaway,
          ) ??
          options.find((o) => !o.takeaway && o.slack_s === 0) ??
          options[0];
        if (food && choice?.restaurant !== "") {
          selection = {
            ...selection,
            restaurant: food.restaurant,
            takeaway: food.takeaway,
          };
          data = await client.preview(p.plan_id, selection);
        }
      }
      if (id !== seq.current) return;
      if (
        choice?.charger &&
        choice.charger !== selection?.charger &&
        !pending.current
      )
        report(
          "Port no longer available. Review the refreshed recommendations.",
        );
      else if (
        choice?.restaurant &&
        choice.restaurant !== selection?.restaurant &&
        !pending.current
      )
        report("Meal no longer fits. Review the alternatives.");
      current.current = {
        journey,
        choice: selection,
        visitId: current.current.visitId,
      };
      set(current.current);
      save(current.current);
      show(data);
    } catch (e) {
      if (id === seq.current) {
        show(undefined);
        report(String(e));
      }
    } finally {
      if (id === seq.current) wait(false);
    }
  }
  useEffect(() => {
    let closed = false,
      timer: ReturnType<typeof setTimeout>,
      socket: WebSocket,
      connected = false;
    void load();
    void sync();
    const recovery = setInterval(() => void sync(), 5000);
    function open() {
      socket = new WebSocket(base.replace(/^http/, "ws") + "/api/v1/events");
      socket.onopen = () => socket.send(session.token);
      socket.onmessage = (e) => {
        if (closed) return;
        const msg = JSON.parse(e.data);
        if (msg.type === "ready") {
          void sync();
          status("Live");
          if (connected) void load();
          connected = true;
        }
        if (msg.type === "visit.changed") {
          event(msg.event_id);
          void sync();
        }
        if (msg.type === "availability.changed") {
          void sync();
          event(msg.event_id);
          if (!pending.current) void load();
        }
      };
      socket.onclose = () => {
        if (!closed) {
          status("Reconnecting");
          timer = setTimeout(open, 4000);
        }
      };
    }
    open();
    return () => {
      closed = true;
      seq.current++;
      clearTimeout(timer);
      clearInterval(recovery);
      socket.close();
    };
  }, [client]);
  async function reserve() {
    if (!plan || !ctx.choice || pending.current) return;
    pending.current = true;
    wait(true);
    report("");
    try {
      if (quote) {
        if (Date.parse(quote.expires) <= Date.now()) {
          review(undefined);
          throw Error("Quote expired. Request a new review.");
        }
        const result = await client.confirm(quote.id);
        selectVisit(result.id);
        success(result);
        void sync();
        review(undefined);
        await load();
      } else review(await client.propose(plan.plan_id, ctx.choice));
    } catch (e) {
      report(String(e));
      if (String(e).includes("conflict")) review(undefined);
    } finally {
      pending.current = false;
      wait(false);
    }
  }
  return {
    client,
    selectVisit,
    feed,
    sync,
    visitError,
    ctx,
    ports,
    plan,
    preview,
    quote,
    review,
    booked,
    history,
    busy,
    error,
    live,
    last,
    load,
    reserve,
    report,
    session,
  };
}
export type Stop = ReturnType<typeof useStop>;
export function Screen({
  model: m,
  title,
  children,
}: {
  model: Stop;
  title: string;
  children: React.ReactNode;
}) {
  const narrow = useWindowDimensions().width < 690;
  return (
    <ScrollView
      style={{ flex: 1, backgroundColor: ink }}
      contentContainerStyle={{
        paddingHorizontal: narrow ? 14 : "4%",
        paddingTop: narrow ? 18 : 26,
        paddingBottom: 48,
      }}
    >
      <View
        style={{ gap: 18, width: "100%", maxWidth: 1540, alignSelf: "center" }}
      >
        <View style={s.spread}>
          <T size={narrow ? 23 : 31} bold>
            {title}
          </T>
          <Button
            label="Refresh"
            onPress={() => void m.load()}
            disabled={m.busy}
          >
            {m.busy ? (
              <ActivityIndicator color={lime} />
            ) : (
              <T size={12} color={m.live === "Live" ? lime : amber}>
                ● {m.live} ↻
              </T>
            )}
          </Button>
        </View>
        {!!m.error && <T color={amber}>{m.error}</T>}
        {!!m.visitError && <T color={amber}>{m.visitError}</T>}
        {m.booked && (
          <T color={lime}>
            Reservation confirmed · {m.booked.charger} ·{" "}
            {m.booked.id.slice(0, 8)} · See Driver for history.
          </T>
        )}
        {!m.busy && m.plan && !m.preview && (
          <T color={amber}>
            No suitable stop. Check your battery, connector or departure.
          </T>
        )}
        {children}
        <Hint>
          Recharge your vehicle. Refresh yourself. Resume your journey.
        </Hint>
      </View>
    </ScrollView>
  );
}

export function Brand() {
  return (
    <View style={[s.row, { gap: 7 }]}>
      <View style={{ backgroundColor: lime, borderRadius: 10, padding: 6 }}>
        <Zap color={ink} fill={ink} size={21} />
      </View>
      <T size={20} bold>
        VoltStop <Text style={{ color: lime }}>AI</Text>
      </T>
    </View>
  );
}
