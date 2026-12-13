import json
from time import sleep, monotonic
from uuid import uuid4
from pymongo import MongoClient
from websockets.sync.client import connect
from test_backend import login, plan, propose, journey


def book():
    c = login("asha")
    response = c.post(
        propose(c, plan(c, journey())),
        headers={"Idempotency-Key": str(uuid4())},
        json={"confirmed": True},
    )
    assert response.status_code == 201, response.text
    return c, response.json()["id"]


def view(c, vid):
    return next(v for v in c.get("/visits").json()["visits"] if v["id"] == vid)


def act(c, vid, action, code=200, **kw):
    body = {
        "action": action,
        "confirmed": True,
        "revision": view(c, vid)["revision"],
        **kw,
    }
    response = c.post(
        "/visits/" + vid + "/commands",
        json=body,
        headers={"Idempotency-Key": str(uuid4())},
    )
    assert response.status_code == code, (action, response.text)
    return response.json()


def test_order_replan_and_stream():
    c, vid = book()
    ops = login("ops")
    assert login("ravi").get("/visits/" + vid + "/menu").status_code == 404
    assert len(c.get("/visits/" + vid + "/menu").json()) == 2
    cart = {"cart": {"Garden-meal": 1}, "total_paise": 25000}
    act(c, vid, "order", 422, confirmed=False, **cart)
    act(c, vid, "order", 409, total_paise=1, cart=cart["cart"])
    act(c, vid, "delay", 403)
    with connect("ws://bff:8000/api/v1/events") as socket:
        socket.send(c.headers["authorization"][7:])
        assert json.loads(socket.recv(timeout=5))["type"] == "ready"
        ordered = act(c, vid, "order", **cart)
        assert ordered["margin"] == 0
        delayed = act(ops, vid, "delay")
        assert (
            delayed["conflict"] and delayed["margin"] == -360 and delayed["suggestions"]
        )
        assert not delayed["order"]["takeaway"]
        act(c, vid, "takeaway", 409, revision=0)
        assert act(c, vid, "takeaway")["margin"] == 540
        start = act(c, vid, "start")
        act(c, vid, "start", 409)
        paused = act(c, vid, "pause")
        assert paused["kw"] == 0 and paused["status"] == "paused"
        act(c, vid, "pause", 409)
        resumed = act(c, vid, "resume")
        slower = act(ops, vid, "slower")
        assert slower["remaining"] > resumed["remaining"]
        assert act(ops, vid, "faster")["remaining"] < slower["remaining"]
        act(ops, vid, "ready")
        seen = set()
        deadline = monotonic() + 20
        while monotonic() < deadline:
            msg = json.loads(socket.recv(timeout=8))
            if msg.get("visit") == vid:
                seen.add(msg["kind"])
            if {
                "charging.started",
                "charging.progress",
                "food.delayed",
                "food.ready",
                "itinerary.replanned",
            } <= seen:
                break
        print("visit", vid, sorted(seen))
        assert {
            "charging.started",
            "charging.progress",
            "food.delayed",
            "food.ready",
            "itinerary.replanned",
        } <= seen
        mongo = MongoClient("mongo").voltstop
        assert mongo.telemetry.find_one(
            {"session_id": start["session_id"], "offset": {"$gte": 0}}
        )
        assert mongo.events.find_one(
            {"visit": vid, "kind": "charging.started", "lsn": {"$gt": 0}}
        )
        assert act(c, vid, "stop")["status"] == "stopped"


def test_fault_reset():
    c, vid = book()
    ops = login("ops")
    act(ops, vid, "accelerate")
    try:
        v = act(ops, vid, "fault")
        assert v["status"] == "faulted" and not v["healthy"] and v["suggestions"]
    finally:
        if not view(ops, vid)["healthy"]:
            assert act(ops, vid, "reset")["healthy"]
    assert act(c, vid, "leave")["closed"]


def test_automatic_finish():
    c, vid = book()
    act(c, vid, "order", cart={"Garden-meal": 1}, total_paise=25000)
    v = act(c, vid, "start")
    deadline = monotonic() + v["remaining"] / v["speed"] + 15
    while monotonic() < deadline:
        v = view(c, vid)
        if v["status"] == "completed" and v["idle"] > 0:
            break
        sleep(1)
    assert (v["battery"], v["kwh"], v["cost"], v["remaining"]) == (80, 36, 72000, 0)
    assert v["idle"] > 0 and v["order"]["status"] == "returned" and v["saved"] == 1860
    frozen = act(c, vid, "leave")
    assert frozen["closed"]
    sleep(0.2)
    after = view(c, vid)
    for field in ("elapsed", "idle", "ended", "cost", "saved"):
        assert after[field] == frozen[field]
    assert after["elapsed"] == after["ended"] + after["idle"]
    print("completed", vid, v["battery"], v["kwh"], v["saved"])


def test_delay_projection_and_duplicate_order():
    c, vid = book()
    cart = dict(cart={"Garden-meal": 1}, total_paise=25000)
    act(c, vid, "order", **cart)
    duplicate = act(c, vid, "order", 409, **cart)
    assert "already has" in duplicate["detail"]
    v = act(login("ops"), vid, "delay")
    assert (v["prep_delay"], v["dining_remaining"], v["buffer"]) == (360, 2220, 300)
    assert (v["waiting"], v["margin"]) == (60, -360)
    assert v["pickup"] == {"recovery": 900, "margin": 540}
    assert not view(c, vid)["order"]["takeaway"]
    resolved = act(c, vid, "takeaway")
    assert resolved["margin"] == 540 and not resolved["conflict"]
    assert resolved["pickup"] is None
