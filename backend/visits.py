"""A reservation is the visit correlation key; all time offsets are virtual seconds."""

import os
import observability as obs
from math import ceil
from typing import Literal
from uuid import uuid4
from fastapi import HTTPException
from pydantic import Field
from psycopg.types.json import Jsonb
from planner import Confirm

SPEED = max(1, min(120, int(os.getenv("SIMULATION_SPEED", "36"))))
OPS = {"accelerate", "delay", "faster", "slower", "fault", "ready", "reset"}


class Command(Confirm):
    action: Literal[
        "start",
        "pause",
        "resume",
        "stop",
        "order",
        "takeaway",
        "leave",
        "accelerate",
        "delay",
        "faster",
        "slower",
        "fault",
        "ready",
        "reset",
    ]
    revision: int = Field(ge=0)
    cart: dict[str, int] = Field(default_factory=dict, max_length=10)
    takeaway: bool = False
    total_paise: int = Field(default=0, ge=0)


def check(test, reason):
    if not test:
        raise HTTPException(409, reason)


def ensure_role(db, user):
    return (
        db.execute("SELECT role FROM drivers WHERE id=%s", (user,)).fetchone()["role"]
        == "operator"
    )


BASE = """SELECT r.id,r.driver,r.charger,c.station,r.start_at,r.end_at,p.plan,p.quote,j.inputs,c.healthy,
 v.state,coalesce(v.revision,0) revision,extract(epoch FROM clock_timestamp())::float8 wall
 FROM reservations r JOIN proposals p ON p.id=r.proposal JOIN plans j ON j.id=p.plan
 JOIN chargers c ON c.id=r.charger LEFT JOIN visits v ON v.id=r.id """


def read(db, vid):
    db.execute("SELECT pg_advisory_xact_lock(hashtextextended(%s,1))", (str(vid),))
    row = db.execute(BASE + " WHERE r.id=%s FOR UPDATE OF c", (vid,)).fetchone()
    if not row:
        raise HTTPException(404, "visit")
    row["state"] = row["state"] or {
        "status": "reserved",
        "elapsed": 0,
        "speed": SPEED,
        "order": None,
        "energy": 0,
    }
    return row


def elapsed(r):
    s = r["state"]
    if "epoch" not in s or s.get("closed"):
        return s["elapsed"]
    return s["elapsed"] + max(0, int((r["wall"] - s["epoch"]) * s["speed"]))


def power(s):
    return s["kw"] if s["status"] == "charging" else 0


def energy(r, t):
    s = r["state"]
    # Watt seconds prevent rounding loss on pause/resume.
    return min(
        r["quote"]["port"]["energy_wh"] * 3600,
        s["energy"] + power(s) * 1000 * (t - s["elapsed"]),
    )


def window(r, t):
    s = r["state"]
    p = r["quote"]["port"]
    if s["status"] == "reserved":
        return p["charge_s"]
    if s["status"] not in ("charging", "paused"):
        return 0
    return ceil((p["energy_wh"] * 3600 - energy(r, t)) / (1000 * s["kw"]))


def anchor(r, t):
    s = r["state"]
    s.update(energy=energy(r, t), elapsed=t, epoch=r["wall"])


def finish(r, t, status):
    s = r["state"]
    anchor(r, t)
    s.update(
        status=status,
        ended=t,
        bill_paise=(s["energy"] * r["quote"]["port"]["paise_per_kwh"] + 1800000)
        // 3600000,
    )


def advance(r):
    s = r["state"]
    t = elapsed(r)
    events = []
    if s["status"] == "charging":
        end = s["elapsed"] + window(r, s["elapsed"])
        if t >= end:
            finish(r, end, "completed")
            s["epoch"] -= (t - end) / s["speed"]
            events.extend(["charging.target", "charging.completed"])
    if s["status"] in ("charging", "paused") and not r["healthy"]:
        finish(r, t, "faulted")
        events.append("charger.fault")
    o = s["order"]
    if o and "epoch" in s:
        for at, status, kind in [
            (o["out"], "preparing", "food.preparing"),
            (o["ready"], "ready", "food.ready"),
            (o["dining"], "dining", "dining.started"),
            (o["done"], "eaten", "dining.completed"),
            (o["back"], "returned", "food.returned"),
        ]:
            if (
                t >= at
                and kind not in o["seen"]
                and not (o["takeaway"] and status == "dining")
            ):
                events.append(kind)
                o["seen"].append(kind)
                o["status"] = status
    return events


def schedule(o):
    o["dining"] = max(o["out"], o["ready"])
    o["done"] = o["dining"] + (0 if o["takeaway"] else o["dine"])
    o["back"] = o["done"] + o["walk"]


def snapshot(r):
    s = r["state"]
    t = elapsed(r)
    p = r["quote"]["port"]
    j = r["inputs"]
    o = s["order"]
    remaining = window(r, t)
    delivered = energy(r, t)
    dining = max(0, o["back"] - t) if o else 0
    margin = remaining - dining - (j["buffer_seconds"] if dining else 0)
    conflict = margin < 0 or not r["healthy"] or s["status"] == "faulted"
    delay = max(0, o["ready"] - o["out"] - o["prep"]) if o else 0
    alternative = None
    if (
        o
        and not o["takeaway"]
        and o["status"] in ("scheduled", "preparing")
        and not s.get("closed")
    ):
        pickup = dict(o, takeaway=True)
        schedule(pickup)
        left = max(0, pickup["back"] - t)
        alternative = dict(
            recovery=dining - left,
            margin=remaining - left - (j["buffer_seconds"] if left else 0),
        )
    suggestions = []
    if not r["healthy"] or s["status"] == "faulted":
        suggestions.append(
            "Charging interrupted or unavailable. Review another healthy port in Planner."
        )
    if dining and margin < 0:
        if alternative and alternative["recovery"]:
            suggestions.append(
                "Switch to takeaway to save " + str(o["dine"] // 60) + " min."
            )
        suggestions.append(
            "Allow extra time for pickup and return. Keep your existing order unless you confirm a change."
        )
    if s["status"] == "paused":
        suggestions.append(
            "Resume charging to update departure. ETA assumes immediate resume."
        )
    if t + remaining > p["charge_s"] and "ended" not in s:
        suggestions.append(
            "Charging exceeds the original slot. Review departure or stop early. No extension booked."
        )
    idle = max(0, t - s.get("ended", t))
    saved = max(0, min(o["back"], s.get("ended", t)) - o["placed"]) if o else 0
    return dict(
        id=str(r["id"]),
        plan_id=str(r["plan"]),
        driver=r["driver"],
        charger=r["charger"],
        arrival=r["start_at"].isoformat(),
        expired=s["status"] == "reserved" and r["wall"] >= r["end_at"].timestamp(),
        prep_delay=delay,
        pickup=alternative,
        ended=s.get("ended"),
        healthy=r["healthy"],
        revision=r["revision"],
        status=s["status"],
        session_id=s.get("session_id"),
        closed=s.get("closed", False),
        speed=s["speed"],
        order=o,
        restaurant=(r["quote"]["food"] or {}).get("restaurant"),
        takeaway=(r["quote"]["food"] or {}).get("takeaway", False),
        budget=j["budget_paise"],
        target=j["target_pct"],
        elapsed=t,
        remaining=remaining,
        kw=power(s),
        nominal_kw=p["effective_kw"],
        estimated_cost=p["cost_paise"],
        kwh=round(delivered / 3600000, 3),
        battery=round((p["arrival_wh"] + delivered / 3600) * 100 / j["capacity_wh"], 2),
        cost=(delivered * p["paise_per_kwh"] + 1800000) // 3600000,
        idle=idle,
        dining_remaining=dining,
        margin=margin,
        conflict=conflict,
        waiting=max(0, dining - remaining),
        suggestions=suggestions,
        saved=saved,
        buffer=j["buffer_seconds"],
    )


def menu(db, r):
    food = r["quote"]["food"]
    if not food:
        return []
    return db.execute(
        """SELECT m.* FROM menu_items m JOIN restaurants x ON x.id=m.restaurant
        WHERE m.restaurant=%s AND x.available ORDER BY paise DESC""",
        (food["restaurant"],),
    ).fetchall()


def place_order(db, r, cmd, t):
    s = r["state"]
    check(not s["order"], "This visit already has a simulated food order.")
    check(s["status"] in ("reserved", "charging", "paused"), "order unavailable")
    items = [
        dict(item, qty=cmd.cart[item["id"]])
        for item in menu(db, r)
        if item["id"] in cmd.cart
    ]
    check(
        items
        and len(items) == len(cmd.cart)
        and all(1 <= i["qty"] <= 9 for i in items),
        "invalid cart",
    )
    total = sum(i["paise"] * i["qty"] for i in items)
    check(
        total == cmd.total_paise and total <= r["inputs"]["budget_paise"],
        "price or budget changed",
    )
    steps = r["quote"]["food"]["steps"]
    prep = max(i["prep"] for i in items)
    out = t + steps["walk_out"]
    o = dict(
        id=str(uuid4()),
        items=items,
        total=total,
        prep=prep,
        placed=t,
        out=out,
        ready=out + prep,
        walk=steps["walk_back"],
        dine=r["inputs"]["dining_seconds"],
        status="scheduled",
        takeaway=cmd.takeaway,
        seen=[],
    )
    schedule(o)
    s["order"] = o


def persist(db, r, events):
    if not events:
        return
    s = r["state"]
    r["revision"] += 1
    db.execute(
        """INSERT INTO visits VALUES (%s,%s,%s,%s,%s,%s)
        ON CONFLICT(id) DO UPDATE SET state=excluded.state,revision=excluded.revision,active=excluded.active""",
        (
            r["id"],
            r["charger"],
            r["driver"],
            r["revision"],
            Jsonb(s),
            s["status"] in ("charging", "paused"),
        ),
    )
    for kind in dict.fromkeys(events + ["itinerary.replanned"]):
        event = db.execute(
            "INSERT INTO visit_events(visit,driver,revision,kind) VALUES (%s,%s,%s,%s) RETURNING id",
            (r["id"], r["driver"], r["revision"], kind),
        ).fetchone()
        obs.log(
            "event_staged",
            kind=kind,
            event_id=str(event["id"]),
            correlation=str(r["id"]),
        )


def command(db, vid, user, key, cmd, staff=None):
    op = staff is not None or ensure_role(db, user)
    a = cmd.action
    if (a in OPS) != op:
        raise HTTPException(403, "role")
    r = read(db, vid)
    seeded = r["driver"] in ("asha", "ravi")
    if staff:
        allowed = (
            staff["role"] == "cafe"
            and a in ("ready", "delay")
            and staff["scope"] == (r["quote"]["food"] or {}).get("restaurant")
        ) or (
            staff["role"] == "operator"
            and a in ("slower", "faster", "reset", "fault")
            and staff["scope"] == r["station"]
        )
        if seeded or not allowed:
            raise HTTPException(403, "scope")
    elif op and not seeded:
        raise HTTPException(404, "visit")
    if not op and r["driver"] != user:
        raise HTTPException(404, "visit")
    payload = dict(visit=str(vid), **cmd.model_dump())
    inserted = db.execute(
        "INSERT INTO visit_commands VALUES (%s,%s,%s) ON CONFLICT DO NOTHING RETURNING key",
        (user, key, Jsonb(payload)),
    ).fetchone()
    if not inserted:
        prior = db.execute(
            "SELECT payload FROM visit_commands WHERE actor=%s AND key=%s", (user, key)
        ).fetchone()
        check(prior["payload"] == payload, "key reused")
        return snapshot(r)
    check(cmd.revision == r["revision"], "stale visit")
    s = r["state"]
    check(not s.get("closed") or a == "reset", "visit closed")
    events = advance(r)
    t = elapsed(r)
    status = s["status"]
    o = s["order"]
    p = r["quote"]["port"]
    if a == "order" or (a in ("delay", "ready", "takeaway") and status == "reserved"):
        check(
            r["healthy"] and r["wall"] < r["end_at"].timestamp(),
            "unavailable or expired booking",
        )
    if a == "order":
        place_order(db, r, cmd, t)
        events.append("food.created")
    elif a in ("start", "accelerate"):
        check(
            status == "reserved"
            and r["healthy"]
            and r["wall"] < r["end_at"].timestamp(),
            "invalid or expired reservation",
        )
        check(
            db.execute(
                "SELECT 1 FROM slot_claims WHERE reservation=%s", (vid,)
            ).fetchone(),
            "missing claim",
        )
        s.update(
            status="charging",
            session_id=str(uuid4()),
            epoch=r["wall"],
            kw=p["effective_kw"],
        )
        events.append("charging.started")
    elif a in ("pause", "resume", "stop"):
        check(
            status in ("charging", "paused")
            and (
                (status == "charging" and a == "pause")
                or (status == "paused" and a == "resume")
                or a == "stop"
            ),
            "invalid transition",
        )
        if a == "stop":
            finish(r, t, "stopped")
        else:
            anchor(r, t)
            s["status"] = "paused" if a == "pause" else "charging"
        events.append(
            "charging." + {"pause": "paused", "resume": "resumed", "stop": "stopped"}[a]
        )
    elif a in ("slower", "faster"):
        check(status == "charging", "inactive")
        anchor(r, t)
        s["kw"] = min(
            p["effective_kw"] * 1.3,
            max(1, round(s["kw"] * (0.7 if a == "slower" else 1.3), 2)),
        )
        events.append("charging.eta_changed")
    elif a in ("delay", "ready", "takeaway"):
        check(
            o and o["status"] in ("scheduled", "preparing"), "kitchen already finished"
        )
        if a == "delay":
            o["ready"] += 360
            events.append("food.delayed")
        elif a == "ready":
            check("epoch" in s, "start first")
            o["ready"] = t
        else:
            check(not o["takeaway"], "already takeaway")
            o["takeaway"] = True
            events.append("food.takeaway")
        schedule(o)
    elif a == "fault":
        check(status in ("charging", "paused"), "inactive")
        db.execute("UPDATE chargers SET healthy=false WHERE id=%s", (r["charger"],))
        r["healthy"] = False
    elif a == "reset" and status in ("paused", "charging"):
        anchor(r, t)
        s["kw"] = p["effective_kw"]
        events.append("charging.eta_changed")
    elif a == "reset":
        check(
            status == "faulted" and not r["healthy"],
            "only a faulted visit can be reset",
        )
        db.execute("UPDATE chargers SET healthy=true WHERE id=%s", (r["charger"],))
        r["healthy"] = True
        events.append("charger.restored")
    elif a == "leave":
        check("ended" in s and (not o or o["status"] == "returned"), "visit unfinished")
        s.update(closed=True, elapsed=t)
        events.append("visit.closed")
    events.extend(advance(r))
    persist(db, r, events)
    return snapshot(r)


def all_visits(db, user):
    op = ensure_role(db, user)
    where = " WHERE r.driver IN ('asha','ravi')" if op else " WHERE r.driver=%s"
    rows = db.execute(
        BASE
        + where
        + " ORDER BY coalesce(v.active,false) DESC,r.created_at DESC NULLS LAST,r.start_at DESC",
        () if op else (user,),
    ).fetchall()
    result = []
    for r in rows:
        if not r["state"]:
            r["state"] = {
                "status": "reserved",
                "elapsed": 0,
                "speed": SPEED,
                "order": None,
                "energy": 0,
            }
        result.append(snapshot(r))
    recent = db.execute(
        """SELECT id,visit,revision,kind,at_time FROM visit_events
           WHERE (%s AND driver IN ('asha','ravi')) OR driver=%s ORDER BY at_time DESC LIMIT 30""",
        (op, user),
    ).fetchall()
    return {"visits": result, "events": recent}


def tick(db):
    rows = db.execute("""SELECT id FROM visits WHERE active OR (state ? 'epoch'
        AND NOT state ? 'closed' AND (state->'order'->>'status' <> 'returned'
        OR (extract(epoch FROM now())-(state->>'epoch')::float8)<120)) ORDER BY id""").fetchall()
    samples = []
    for row in rows:
        r = read(db, row["id"])
        changes = advance(r)
        persist(db, r, changes)
        v = snapshot(r)
        samples.append(
            {
                k: v[k]
                for k in (
                    "id",
                    "driver",
                    "session_id",
                    "revision",
                    "elapsed",
                    "battery",
                    "kw",
                    "kwh",
                    "cost",
                    "remaining",
                    "status",
                )
            }
        )
        db.commit()
    return samples
