from concurrent.futures import ThreadPoolExecutor
from datetime import datetime, timezone, timedelta
import os
from uuid import uuid4
from time import sleep
import json
from websockets.sync.client import connect

import httpx
import psycopg
from pymongo import MongoClient
from planner import Journey, meal, estimate
import pytest

base = "http://bff:8000/api/v1"


def login(name):
    c = httpx.Client(base_url=base, timeout=15)
    c.headers["authorization"] = (
        "Bearer " + c.post("/demo/sessions", json={"identity": name}).json()["token"]
    )
    return c


def journey():
    return {
        "departure_at": (
            datetime.now(timezone.utc) + timedelta(days=1, minutes=uuid4().int % 400000)
        )
        .replace(second=0, microsecond=0)
        .isoformat()
    }


def plan(c, j):
    result = c.post("/plans", json=j)
    assert result.status_code == 201, result.text
    return "/plans/" + result.json()["plan_id"]


def propose(c, path):
    r = c.post(path + "/proposals", json={"charger": "A60", "restaurant": "Garden"})
    assert r.status_code == 201, r.text
    return "/proposals/" + r.json()["id"] + "/confirm"


def test_boundary():
    j = Journey(**journey())
    r = dict(
        id="Garden",
        outbound=240,
        prep=480,
        inbound=240,
        price=30000,
        tags=["veg"],
        available=True,
    )
    assert meal(j, r, 2160)["fits"]
    assert not meal(j, r, 2159)["fits"]
    assert not meal(j, dict(r, price=30001), 2160)["fits"]
    assert not meal(j, dict(r, available=False), 2160)["fits"]
    slow = dict(r, prep=840)
    assert meal(j, slow, 2160)["slack_s"] == -360
    assert meal(j, slow, 2160, True)["slack_s"] == 540
    assert (
        "preferences"
        in meal(j.model_copy(update={"preferences": ["vegan"]}), r, 2160)["reasons"]
    )


def test_power_and_reach():
    j = Journey(**journey())
    c = dict(
        id="x",
        station="River",
        paise=2000,
        drive_s=2700,
        onward_s=4500,
        km=60,
        onward_km=100,
        kw=120,
        connector="CCS2",
        healthy=True,
    )
    p = estimate(j, c)
    assert (p["arrival_wh"], p["effective_kw"], p["charge_s"], p["cost_paise"]) == (
        12000,
        60,
        2160,
        72000,
    )
    for key, v, reason in [
        ("healthy", False, "fault"),
        ("connector", "Type 2", "incompatible"),
        ("km", 140, "unreachable"),
        ("onward_km", 300, "insufficient_target"),
    ]:
        assert estimate(j, dict(c, **{key: v}))["reason"] == reason


def test_planner():
    c = login("asha")
    path = plan(c, journey())
    res = c.post(
        path + "/preview", json={"charger": "A120", "restaurant": "Garden"}
    ).json()
    assert (res["saved_s"], res["combined_s"], res["sequential_s"]) == (
        1860,
        2160,
        4020,
    )
    assert res["food"]["slack_s"] == 0
    times = [datetime.fromisoformat(e["at"]) for e in res["timeline"]]
    assert [(t - times[0]).total_seconds() / 60 for t in times] == [
        0,
        45,
        49,
        57,
        72,
        76,
        81,
        156,
    ]
    late = c.post(path + "/preview", json={"charger": "A120", "restaurant": "Grill"})
    assert late.status_code == 409 and late.json()["detail"]["alternatives"]


def test_access():
    assert httpx.get(base + "/history").status_code == 401
    c = login("asha")
    assert c.post("/plans", json=dict(journey(), max_kw=0)).status_code == 422
    assert (
        c.post("/plans", json={"departure_at": "2020-01-01T00:00:00Z"}).status_code
        == 422
    )
    path = plan(c, journey())
    assert (
        login("ravi").post(path + "/preview", json={"charger": "A60"}).status_code
        == 404
    )
    ops = login("ops")
    assert (
        ops.post(
            plan(ops, journey()) + "/proposals", json={"charger": "A60"}
        ).status_code
        == 403
    )


def test_reservation_race():
    clients = [login(n) for n in ("asha", "ravi")]
    # The persistent demo database may already contain a claim at a random time.
    for _ in range(8):
        j = journey()
        candidate = clients[0].post("/plans", json=j)
        assert candidate.status_code == 201
        if any(
            p["charger"] == "A60" and not p.get("reason")
            for p in candidate.json()["ports"]
        ):
            break
    else:
        pytest.fail("No free A60 slot for the reservation race")
    paths = [propose(c, plan(c, j)) for c in clients]
    key = {"Idempotency-Key": str(uuid4())}

    def submit(i, consent=True):
        return clients[i].post(paths[i], headers=key, json={"confirmed": consent})

    assert submit(0, False).status_code == 422
    assert (
        clients[1].post(paths[0], headers=key, json={"confirmed": True}).status_code
        == 404
    )
    with ThreadPoolExecutor(2) as pool:
        responses = list(pool.map(submit, [0, 1]))
    codes = [r.status_code for r in responses]
    assert sorted(codes) == [201, 409], [r.text for r in responses]
    i = codes.index(201)
    winner = responses[i].json()
    assert submit(i).json() == winner
    assert winner in clients[i].get("/history").json()
    assert winner not in clients[1 - i].get("/history").json()
    with psycopg.connect(
        host="db",
        dbname="voltstop",
        user="voltstop_app",
        password=os.environ["APP_PASSWORD"],
    ) as db:
        assert db.execute(
            "SELECT count(*) FROM slot_claims WHERE reservation=%s", (winner["id"],)
        ).fetchone()[0] in (3, 4)
        assert (
            db.execute(
                "SELECT count(*) FROM reservations WHERE retry_key=%s",
                (key["Idempotency-Key"],),
            ).fetchone()[0]
            == 1
        )
    print("Race", codes, winner["id"])


def test_cache():
    c = login("asha")
    c.get("/chargers").raise_for_status()
    assert c.get("/chargers").headers["x-cache"] == "HIT"


def test_direct_wal():
    if not os.getenv("POSTGRES_PASSWORD"):
        pytest.skip("Run in setup container for controlled SQL proof")
    events = MongoClient[dict]("mongo").voltstop.events
    c = login("asha")
    with (
        psycopg.connect(
            host="db",
            dbname="voltstop",
            user="postgres",
            password=os.environ["POSTGRES_PASSWORD"],
            autocommit=True,
        ) as db,
        connect("ws://bff:8000/api/v1/events") as socket,
    ):
        socket.send(c.headers["authorization"][7:])
        assert json.loads(socket.recv(timeout=5))["type"] == "ready"
        before = db.execute("SELECT paise FROM chargers WHERE id='A60'").fetchone()[0]
        pending = propose(c, plan(c, journey()))
        c.get("/chargers")
        marker = db.execute("SELECT pg_current_wal_lsn()-'0/0'::pg_lsn").fetchone()[0]
        try:
            db.execute("UPDATE chargers SET paise=paise+1 WHERE id='A60'")
            for _ in range(60):
                event = events.find_one(
                    {
                        "entity": "A60",
                        "op": "u",
                        "lsn": {"$gte": int(marker)},
                        "before_paise": before,
                        "after_paise": before + 1,
                    }
                )
                if event:
                    print("WAL", event)
                    break
                sleep(0.2)
            assert event
            for _ in range(10):
                frame = json.loads(socket.recv(timeout=5))
                if frame.get("event_id") == event["_id"]:
                    break
            assert frame.get("event_id") == event["_id"]
            print("Socket", frame)
            response = c.get("/chargers")
            assert response.headers["x-cache"] == "MISS"
            assert (
                next(row["paise"] for row in response.json() if row["id"] == "A60")
                == before + 1
            )
            assert (
                c.post(
                    pending,
                    headers={"Idempotency-Key": str(uuid4())},
                    json={"confirmed": True},
                ).status_code
                == 409
            )
        finally:
            db.execute(
                "UPDATE chargers SET paise=%s WHERE id='A60' AND paise=%s",
                (before, before + 1),
            )
