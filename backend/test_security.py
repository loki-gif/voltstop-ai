"""Security boundaries against the running isolated demo stack."""

from uuid import uuid4

import httpx
import pytest
from websockets.exceptions import ConnectionClosed, InvalidStatus
from websockets.sync.client import connect

from test_backend import login, base, plan, journey, propose
from test_visits import book, view


@pytest.mark.parametrize(
    "endpoint", ["/history", "/visits", "/chargers", "/assistant/status"]
)
def test_private(endpoint):
    response = httpx.get(base + endpoint)
    assert response.status_code == 401
    assert response.headers["cache-control"] == "no-store"
    assert response.headers["x-content-type-options"] == "nosniff"


def test_consent_owner():
    c = login("asha")
    other = login("ravi")
    path = propose(c, plan(c, journey()))
    headers = {"Idempotency-Key": str(uuid4())}
    assert c.post(path, headers=headers, json={"confirmed": 1}).status_code == 422
    assert (
        other.post(path, headers=headers, json={"confirmed": True}).status_code == 404
    )
    assert (
        c.post(
            f"/proposals/{uuid4()}/confirm", headers=headers, json={"confirmed": True}
        ).status_code
        == 404
    )
    assert c.post(path, headers=headers, json={"confirmed": True}).status_code == 201
    assert (
        c.post(
            path, headers={"Idempotency-Key": str(uuid4())}, json={"confirmed": True}
        ).status_code
        == 409
    )


def test_order_owner():
    c, vid = book()
    other = login("ravi")
    command = dict(
        action="order",
        revision=0,
        confirmed=True,
        cart={"Garden-meal": 1},
        total_paise=25000,
    )
    assert (
        other.post(
            f"/visits/{vid}/commands",
            json=command,
            headers={"Idempotency-Key": str(uuid4())},
        ).status_code
        == 404
    )
    assert view(c, vid)["order"] is None


def test_ai_boundary():
    request = dict(message="vehicle", journey=journey())
    assert login("ops").post("/assistant/messages", json=request).status_code == 403
    assert (
        login("asha")
        .post("/assistant/messages", json=dict(request, tool="confirm"))
        .status_code
        == 422
    )
    assert (
        httpx.post(
            base + f"/assistant/traces/{uuid4()}/decision", json={"confirmed": True}
        ).status_code
        == 401
    )


def test_validation_redacts():
    c = login("asha")
    r = c.post("/plans", json=dict(journey(), target_pct="private-marker"))
    assert r.status_code == 422 and "private-marker" not in r.text
    assert c.post("/plans", content=b"x" * 33000).status_code == 413


def test_browser_boundaries():
    origin = "https://untrusted.invalid"
    r = httpx.options(
        base + "/history",
        headers={"origin": origin, "access-control-request-method": "GET"},
    )
    assert "access-control-allow-origin" not in r.headers
    url = "ws://bff:8000/api/v1/events"
    with pytest.raises(InvalidStatus):
        with connect(url, origin=origin):
            pytest.fail("origin accepted")
    with connect(url) as ws:
        ws.send("a" * 43)
        with pytest.raises(ConnectionClosed) as closed:
            ws.recv(timeout=5)
        assert closed.value.rcvd and closed.value.rcvd.code == 1008


def test_limit():
    # Invalid input exercises the assistant quota without consuming provider tokens.
    with httpx.Client(base_url=base) as c:
        results = [c.post("/assistant/messages", json={}) for _ in range(21)]
    assert results[-1].status_code == 429
    assert int(results[-1].headers["retry-after"]) > 0
    assert httpx.get("http://bff:8000/health/ready").status_code == 200
