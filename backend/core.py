from typing import cast
import accounts
import os
import json
import redis
import observability as obs
from prometheus_client import REGISTRY
from prometheus_client.core import GaugeMetricFamily
from prometheus_client.registry import Collector
import visits
import hashlib
import secrets
from datetime import datetime, timezone
from uuid import UUID

import psycopg
from psycopg.rows import dict_row
from psycopg.types.json import Jsonb
from fastapi import APIRouter, FastAPI, Header, Depends, HTTPException, Request
from fastapi.responses import JSONResponse
from planner import Journey, Login, Selection, Confirm, estimate, meal, itinerary


def service(x_service: str = Header("")):
    if not secrets.compare_digest(x_service, os.environ["CORE_SERVICE_TOKEN"]):
        raise HTTPException(403, "private")


app = FastAPI()
api = APIRouter(prefix="/internal/v1", dependencies=[Depends(service)])


def connection():
    with psycopg.connect(
        host="db",
        dbname="voltstop",
        user="voltstop_app",
        password=os.environ["APP_PASSWORD"],
        row_factory=dict_row,
    ) as db:
        yield db


class StopMetrics(Collector):
    def describe(self):
        return []

    def collect(self):
        # Read committed snapshots only. Never advance simulation or preview writes.
        with psycopg.connect(
            host="db",
            dbname="voltstop",
            user="voltstop_app",
            password=os.environ["APP_PASSWORD"],
            row_factory=dict_row,
            connect_timeout=2,
            options="-c statement_timeout=1500",
        ) as db:
            counts = db.execute("""SELECT
                (SELECT count(*) FROM chargers WHERE NOT healthy) AS faulty_chargers,
                (SELECT count(*) FROM reservations) AS reservations,
                (SELECT count(*) FROM visits WHERE active) AS active_sessions,
                (SELECT count(*) FROM visits WHERE state->>'status'='completed') AS completed_sessions,
                (SELECT count(*) FROM visits WHERE state->>'order' IS NOT NULL) AS orders""").fetchone()
            rows = db.execute(visits.BASE + " WHERE v.state IS NOT NULL").fetchall()
            views = [visits.snapshot(r) for r in rows]
            counts["saved_seconds"] = sum(v["saved"] for v in views if v["closed"])
            counts["schedule_conflicts"] = sum(
                1
                for v in views
                if not v["closed"] and v["dining_remaining"] and v["margin"] < 0
            )
        for name, value in counts.items():
            yield GaugeMetricFamily(
                "volt_" + name, "Committed stop data: " + name, value=value
            )


REGISTRY.register(StopMetrics())
obs.install(app)
incident_store = redis.Redis(host="redis", socket_timeout=2)


@app.post("/monitor/alerts")
def receive(body: dict):
    # This route is reachable only inside Compose and has no BFF proxy.
    for item in body["alerts"]:
        labels = item["labels"]
        name = labels["alertname"]
        status = item["status"]
        if name not in {
            "BackendDown",
            "ApiErrors",
            "ApiSlow",
            "ChargerFault",
            "ConsumerFailure",
            "ProviderFailure",
        } or status not in {"firing", "resolved"}:
            raise HTTPException(422, "unknown_alert")
        record = dict(
            name=name, status=status, at=datetime.now(timezone.utc).isoformat()
        )
        with incident_store.pipeline() as pipe:
            pipe.lpush("monitor:incidents", json.dumps(record))
            pipe.ltrim("monitor:incidents", 0, 49)
            pipe.execute()
        obs.log("alert_received", kind=name, status=status)
    return {"accepted": True}


@app.get("/health/ready")
def ready(db=Depends(connection)):
    db.execute("SELECT id FROM chargers LIMIT 1")
    return {"ready": True}


def digest(value: str):
    return hashlib.sha256(value.encode()).hexdigest()


def actor(authorization: str = Header(""), db=Depends(connection)):
    p = accounts.resolve(db, authorization)
    if p["role"] != "driver" and p["user"] != "ops":
        raise HTTPException(403, "driver_only")
    return p["user"]


accounts.install(api, connection)


@api.post("/demo/sessions")
def login(data: Login, db=Depends(connection)):
    if not accounts.demo():
        raise HTTPException(403, "demo_disabled")
    token = secrets.token_urlsafe(32)
    db.execute(
        "INSERT INTO tokens VALUES (%s,%s,now()+interval '4 hours')",
        (digest(token), data.identity),
    )
    return {"token": token, "identity": data.identity}


@api.get("/identity")
def identity(user=Depends(actor)):
    return {"user": user}


@api.get("/operations/incidents")
def incidents(authorization: str = Header(""), db=Depends(connection)):
    p = accounts.resolve(db, authorization)
    if p["user"] != "ops" and p["role"] != "administrator":
        raise HTTPException(403, "operator_only")
    return {
        "dashboard": os.getenv("GRAFANA_URL", "http://127.0.0.1:3000/d/volt-overview"),
        "incidents": [
            json.loads(row)
            for row in cast(list, incident_store.lrange("monitor:incidents", 0, 9))
        ],
    }


@api.get("/chargers")
def chargers(user=Depends(actor), db=Depends(connection)):
    return db.execute("SELECT * FROM chargers ORDER BY id").fetchall()


def evaluate(db, j, c):
    p = estimate(j, c)
    if "reason" not in p:
        busy = db.execute(
            """SELECT 1 FROM slot_claims WHERE charger=%s AND
        slot_start < %s::timestamptz AND slot_start + interval '15 minutes' > %s::timestamptz LIMIT 1""",
            (c["id"], p["finish"], p["arrival"]),
        ).fetchone()
        if busy:
            p["reason"] = "occupied"
    return p


@api.post("/plans", status_code=201)
def create(j: Journey, user=Depends(actor), db=Depends(connection)):
    if j.departure_at <= datetime.now(timezone.utc):
        raise HTTPException(422, "past_departure")
    pid = db.execute(
        "INSERT INTO plans(driver,inputs) VALUES (%s,%s) RETURNING id",
        (user, Jsonb(j.model_dump(mode="json"))),
    ).fetchone()["id"]
    ports = [evaluate(db, j, c) for c in chargers(user, db)]
    ports.sort(
        key=lambda p: (
            "reason" in p,
            p.get("destination_eta", ""),
            p.get("cost_paise", 0),
        )
    )
    return {"plan_id": pid, "source": "seeded", "ports": ports}


def build(db, pid, user, s):
    plan = db.execute(
        "SELECT inputs FROM plans WHERE id=%s AND driver=%s", (pid, user)
    ).fetchone()
    if not plan:
        raise HTTPException(404, "unknown_plan")
    j = Journey(**plan["inputs"])
    c = db.execute(
        "SELECT * FROM chargers WHERE id=%s FOR UPDATE", (s.charger,)
    ).fetchone()
    if not c:
        raise HTTPException(404, "unknown_charger")
    port = evaluate(db, j, c)
    if "reason" in port:
        raise HTTPException(409, port["reason"])
    if datetime.fromisoformat(port["arrival"]) <= datetime.now(timezone.utc):
        raise HTTPException(409, "missed_arrival")
    rows = db.execute(
        "SELECT * FROM restaurants WHERE station=%s ORDER BY price FOR SHARE",
        (c["station"],),
    ).fetchall()
    options = [
        meal(j, r, port["charge_s"], mode) for mode in (False, True) for r in rows
    ]
    selected = None
    if s.restaurant is not None:
        selected = next(
            (
                o
                for o in options
                if o["restaurant"] == s.restaurant and o["takeaway"] == s.takeaway
            ),
            None,
        )
        if not selected or not selected["fits"]:
            raise HTTPException(
                409,
                {
                    "conflict": selected,
                    "alternatives": [o for o in options if o["fits"]],
                },
            )
    return itinerary(j, port, selected), options


@api.post("/plans/{pid}/preview")
def preview(pid: UUID, s: Selection, user=Depends(actor), db=Depends(connection)):
    quote, options = build(db, pid, user, s)
    return dict(quote, options=options)


@api.post("/plans/{pid}/proposals", status_code=201)
def propose(pid: UUID, s: Selection, user=Depends(actor), db=Depends(connection)):
    if user == "ops":
        raise HTTPException(403, "driver_only")
    quote, _ = build(db, pid, user, s)
    row = db.execute(
        "INSERT INTO proposals(plan,quote) VALUES (%s,%s) RETURNING id,expires",
        (pid, Jsonb(quote)),
    ).fetchone()
    return dict(row, quote=quote, action="reserve_charger_only")


@app.exception_handler(psycopg.errors.UniqueViolation)
def conflict(request: Request, exc: Exception):
    return JSONResponse({"detail": "conflict"}, status_code=409)


@api.post("/proposals/{pid}/confirm", status_code=201)
def confirm(
    pid: UUID,
    body: Confirm,
    idempotency_key: str = Header(min_length=1, max_length=100),
    user=Depends(actor),
    db=Depends(connection),
):
    db.execute(
        "SELECT pg_advisory_xact_lock(hashtextextended(%s,0))",
        (user + ":" + idempotency_key,),
    )
    existing = db.execute(
        "SELECT * FROM reservations WHERE driver=%s AND retry_key=%s",
        (user, idempotency_key),
    ).fetchone()
    if existing:
        if existing["proposal"] != pid:
            raise HTTPException(409, "key_reused")
        return existing
    row = db.execute(
        """SELECT p.*,expires>clock_timestamp() AS valid FROM proposals p JOIN plans j ON j.id=p.plan
    WHERE p.id=%s AND j.driver=%s""",
        (pid, user),
    ).fetchone()
    if not row:
        raise HTTPException(404, "unknown_proposal")
    if not row["valid"]:
        raise HTTPException(409, "expired")
    quote = row["quote"]
    food = quote["food"] or {}
    port = quote["port"]
    s = Selection(
        charger=port["charger"],
        restaurant=food.get("restaurant"),
        takeaway=food.get("takeaway", False),
    )
    if build(db, row["plan"], user, s)[0] != quote:
        raise HTTPException(409, "stale_quote")
    record = db.execute(
        """INSERT INTO reservations(driver,proposal,charger,start_at,end_at,retry_key)
    VALUES (%s,%s,%s,%s,%s,%s) RETURNING *""",
        (user, pid, s.charger, port["arrival"], port["finish"], idempotency_key),
    ).fetchone()
    db.execute(
        """INSERT INTO slot_claims SELECT charger,t,id FROM reservations
    CROSS JOIN LATERAL generate_series(date_bin('15 minutes',start_at,timestamptz '2000-01-01 UTC'),
    end_at-interval '1 microsecond',interval '15 minutes') t WHERE id=%s""",
        (record["id"],),
    )
    db.commit()
    return record


@api.get("/history")
def history(user=Depends(actor), db=Depends(connection)):
    return db.execute(
        "SELECT * FROM reservations WHERE driver=%s ORDER BY start_at DESC", (user,)
    ).fetchall()


@api.get("/visits")
def visit_list(user=Depends(actor), db=Depends(connection)):
    return visits.all_visits(db, user)


@api.get("/visits/{vid}/menu")
def visit_menu(vid: UUID, user=Depends(actor), db=Depends(connection)):
    row = visits.read(db, vid)
    if row["driver"] != user:
        raise HTTPException(404, "visit")
    return visits.menu(db, row)


@api.post("/visits/{vid}/commands")
def change_visit(
    vid: UUID,
    data: visits.Command,
    idempotency_key: str = Header(min_length=1, max_length=100),
    user=Depends(actor),
    db=Depends(connection),
):
    value = visits.command(db, vid, user, idempotency_key, data)
    db.commit()
    return value


@api.post("/visits/{vid}/preview")
def preview_change(
    vid: UUID, data: visits.Command, user=Depends(actor), db=Depends(connection)
):
    """Run the same validation and projection as confirmation, without a commit."""
    if data.action not in ("order", "takeaway"):
        raise HTTPException(403, "unsupported proposal")
    try:
        return visits.command(db, vid, user, "preview-" + secrets.token_hex(16), data)
    finally:
        db.rollback()


@api.post("/clock")
def advance_clock(db=Depends(connection)):
    return visits.tick(db)


app.include_router(api)
