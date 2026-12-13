export type User = "asha" | "ravi" | "ops";
import { authHeaders } from "./account";
export type Session = {
  identity: string;
  token: string;
  sid?: string;
  role?: "driver" | "operator" | "administrator" | "cafe";
  name?: string;
  scope?: string;
};
export type Journey = {
  origin: "Oak";
  destination: "Bay";
  departure_at: string;
  capacity_wh: number;
  current_pct: number;
  target_pct: number;
  connector: "CCS2" | "Type 2";
  max_kw: number;
  wh_per_km: number;
  preferences: string[];
  budget_paise: number;
  dining_seconds: number;
  buffer_seconds: number;
};
export type Charger = {
  id: string;
  station: string;
  connector: string;
  kw: number;
  healthy: boolean;
  km: number;
  paise: number;
};
export type Port = {
  charger: string;
  station: string;
  arrival: string;
  arrival_wh: number;
  effective_kw: number;
  reason?: string;
  charge_s: number;
  cost_paise: number;
  finish: string;
  destination_eta: string;
};
export type Plan = { plan_id: string; ports: Port[] };
export type Meal = {
  restaurant: string;
  tags: string[];
  price_paise: number;
  steps: { walk_out: number; prepare: number; dine: number; walk_back: number };
  slack_s: number;
  fits: boolean;
  takeaway: boolean;
  reasons: string[];
};
export type Choice = {
  charger: string;
  restaurant?: string;
  takeaway?: boolean;
};
export type Quote = {
  port: Port;
  food: Meal | null;
  timeline: { event: string; at: string }[];
  saved_s: number;
  sequential_s: number;
  combined_s: number;
};
export type Preview = Quote & { options: Meal[] };
export type Proposal = { id: string; expires: string; quote: Quote };
export type Booking = {
  id: string;
  charger: string;
  start_at: string;
  end_at: string;
};
export const defaultJourney = (): Journey => ({
  origin: "Oak",
  destination: "Bay",
  departure_at: new Date(
    Math.ceil((Date.now() + 3600000) / 900000) * 900000,
  ).toISOString(),
  capacity_wh: 60000,
  current_pct: 40,
  target_pct: 80,
  connector: "CCS2",
  max_kw: 60,
  wh_per_km: 200,
  preferences: [],
  budget_paise: 30000,
  dining_seconds: 900,
  buffer_seconds: 300,
});
export type MenuItem = {
  id: string;
  restaurant: string;
  name: string;
  paise: number;
  prep: number;
};
export type FoodOrder = {
  id: string;
  status: string;
  total: number;
  items: (MenuItem & { qty: number })[];
  out: number;
  ready: number;
  done: number;
  back: number;
  takeaway: boolean;
};
export type Visit = {
  id: string;
  driver: string;
  status: string;
  charger: string;
  plan_id: string;
  arrival: string;
  healthy: boolean;
  revision: number;
  session_id: string | null;
  closed: boolean;
  speed: number;
  order: FoodOrder | null;
  restaurant: string | null;
  takeaway: boolean;
  budget: number;
  target: number;
  elapsed: number;
  ended: number | null;
  expired: boolean;
  prep_delay: number;
  pickup: { recovery: number; margin: number } | null;
  remaining: number;
  kw: number;
  kwh: number;
  battery: number;
  cost: number;
  nominal_kw: number;
  estimated_cost: number;
  idle: number;
  dining_remaining: number;
  margin: number;
  conflict: boolean;
  waiting: number;
  suggestions: string[];
  saved: number;
  buffer: number;
};
export type Feed = {
  visits: Visit[];
  events: {
    id: string;
    visit: string;
    revision: number;
    kind: string;
    at_time: string;
  }[];
};
export type Action =
  | "start"
  | "pause"
  | "resume"
  | "stop"
  | "order"
  | "takeaway"
  | "leave"
  | "accelerate"
  | "delay"
  | "faster"
  | "slower"
  | "fault"
  | "ready"
  | "reset";
export type VisitCommand = {
  action: Action;
  revision: number;
  confirmed: true;
  cart?: Record<string, number>;
  takeaway?: boolean;
  total_paise?: number;
};
export type AssistantTrace = {
  _id: string;
  mode: "llm" | "deterministic";
  model: string;
  provider: string;
  correlation_id: string;
  confirmation: string;
  error: string | null;
  tools: {
    tool: string;
    duration_ms: number;
    status: string;
    summary?: Record<string, unknown>;
  }[];
};
export type Reply = {
  trace: AssistantTrace;
  answer: string;
  journey: Journey;
  preview: Preview | null;
  visit: Visit | null;
  menu: MenuItem[];
  proposal: {
    kind: "booking" | "order" | "takeaway";
    expires: string;
    items?: (MenuItem & { qty: number })[];
    total?: number;
    takeaway?: boolean;
    margin?: number;
  } | null;
};
export function api(base: string, token = "") {
  async function send<T>(
    path: string,
    data?: unknown,
    key?: string,
  ): Promise<T> {
    const controller = new AbortController();
    const timer = setTimeout(
      () => controller.abort(),
      path.startsWith("/assistant/") ? 40000 : 15000,
    );
    try {
      const res = await fetch(base + "/api/v1" + path, {
        method: data ? "POST" : "GET",
        headers: {
          "Content-Type": "application/json",
          ...(token ? await authHeaders(base, token, !!data) : {}),
          ...(key ? { "Idempotency-Key": key } : {}),
        },
        body: data ? JSON.stringify(data) : undefined,
        signal: controller.signal,
      });
      const result = await res.json();
      if (!res.ok)
        throw Error(
          res.status === 401
            ? "Session expired. Sign in again."
            : res.status === 409
              ? path.startsWith("/visits/")
                ? "Visit conflict: " + result.detail
                : "Plan conflict or quote expired. Refresh and review your stop."
              : res.status === 403
                ? "Your demo role cannot perform this action."
                : Array.isArray(result.detail)
                  ? result.detail
                      .map(
                        (x: { loc: string[]; msg: string }) =>
                          x.loc.at(-1) + " " + x.msg,
                      )
                      .join(", ")
                  : String(result.detail || "BFF unavailable"),
        );
      return result;
    } finally {
      clearTimeout(timer);
    }
  }
  return {
    assistantStatus: () =>
      send<{ enabled: boolean; model: string; provider: string }>(
        "/assistant/status",
      ),
    ask: (message: string, journey: Journey, visit_id?: string) =>
      send<Reply>("/assistant/messages", { message, journey, visit_id }),
    trace: (id: string) => send<AssistantTrace>("/assistant/traces/" + id),
    decide: (id: string, confirmed: boolean) =>
      send<{ status: string; visit?: string }>(
        "/assistant/traces/" + id + "/decision",
        { confirmed },
      ),
    login: (identity: User) => send<Session>("/demo/sessions", { identity }),
    catalog: () => send<Charger[]>("/chargers"),
    visits: () => send<Feed>("/visits"),
    incidents: () =>
      send<{
        dashboard: string;
        incidents: { name: string; at: string; status: string }[];
      }>("/operations/incidents"),
    menu: (id: string) => send<MenuItem[]>("/visits/" + id + "/menu"),
    command: (id: string, cmd: VisitCommand, key: string) =>
      send<Visit>("/visits/" + id + "/commands", cmd, key),
    history: () => send<Booking[]>("/history"),
    plan: (j: Journey) => send<Plan>("/plans", j),
    preview: (id: string, c: Choice) =>
      send<Preview>("/plans/" + id + "/preview", c),
    propose: (id: string, c: Choice) =>
      send<Proposal>("/plans/" + id + "/proposals", c),
    confirm: (id: string) =>
      send<Booking>("/proposals/" + id + "/confirm", { confirmed: true }, id),
  };
}
