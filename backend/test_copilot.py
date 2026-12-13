import json
from concurrent.futures import ThreadPoolExecutor
import httpx
import pytest
from pydantic import ValidationError
from copilot import Agent, Question, TOOLS, Provider, config, orchestrate, runs
from test_backend import login, journey, base
from test_visits import act, view


def agent():
    return Agent(
        Question(message="vehicle", journey=journey()), lambda path: None, "asha"
    )


def test_registry():
    a = agent()
    assert len(TOOLS) == 17
    for key, (schema, _) in TOOLS.items():
        assert schema.model_json_schema()["additionalProperties"] is False
    with pytest.raises(ValueError):
        a.run("confirm", {}, 2)
    with pytest.raises(ValidationError):
        a.run("requirements", {"current_pct": 150}, 2)
    with pytest.raises(ValidationError):
        a.run("propose_order", {"item": "meal", "quantity": 0}, 2)
    with pytest.raises(ValidationError):
        a.run("vehicle", {"url": "http://invalid"}, 2)
    a.run("vehicle", {}, 1)
    with pytest.raises(OverflowError):
        a.run("vehicle", {}, 1)


@pytest.mark.parametrize(
    "behavior,reason",
    [
        ("timeout", "timeout"),
        ("invalid", "provider_error"),
        ("bad_http", "provider_error"),
        ("limit", "limit"),
        ("ok", None),
    ],
)
def test_provider_protocol_double(monkeypatch, behavior, reason):
    monkeypatch.setenv("AI_API_KEY", "unit-placeholder")
    monkeypatch.setenv("AI_MAX_TOOL_CALLS", "2")
    cfg = config()

    def fake(url, **kw):
        if behavior == "timeout":
            raise httpx.ReadTimeout("test")
        if behavior == "bad_http":
            raise httpx.ConnectError("test")
        calls = [
            dict(
                id="abc",
                type="function",
                function={
                    "name": "shell" if behavior == "invalid" else "vehicle",
                    "arguments": "{}",
                },
            )
        ]
        if behavior == "ok" and kw["json"]["messages"][-1]["role"] == "tool":
            calls = []
        return httpx.Response(
            200,
            request=httpx.Request("POST", url),
            json={"choices": [{"message": {"tool_calls": calls}}]},
        )

    monkeypatch.setattr(httpx, "post", fake)
    a = agent()
    mode, error = orchestrate(a, cfg, Provider(cfg))
    assert error == reason and len(a.trace) <= 2
    assert mode == ("llm" if behavior in ("limit", "ok") else "deterministic")


def test_local(monkeypatch):
    monkeypatch.delenv("AI_API_KEY", raising=False)
    a = agent()
    assert orchestrate(a, config(), None) == ("deterministic", None)
    assert a.trace[0]["tool"] == "vehicle"


def test_copilot_flow():
    c = login("asha")
    other = login("ravi")
    j = journey()
    assert httpx.get(base + "/assistant/status").status_code == 401
    if c.get("/assistant/status").json()["enabled"]:
        pytest.skip("Requires offline BFF")

    def ask(text, vid=None):
        result = c.post(
            "/assistant/messages", json=dict(message=text, journey=j, visit_id=vid)
        )
        assert result.status_code == 200, result.text
        a = result.json()
        assert a["trace"]["mode"] == "deterministic"
        return a, "/assistant/traces/" + a["trace"]["_id"]

    def decide(path, yes=True, user=c):
        return user.post(path + "/decision", json={"confirmed": yes})

    before = len(c.get("/history").json())
    a, path = ask(
        "Plan Oak to Bay 40% to 80% veg budget ₹300 Garden confidential-marker"
    )
    assert a["preview"]["saved_s"] == 1860
    trace = c.get(path).json()
    assert "confidential-marker" not in json.dumps(trace) and c.headers[
        "authorization"
    ][7:] not in json.dumps(trace)
    assert other.get(path).status_code == 404
    a, path = ask("Propose a booking A60 Garden")
    assert decide(path, False).json()["status"] == "declined"
    assert decide(path).status_code == 409
    a, path = ask("Propose a booking A60 Garden")
    runs.update_one(
        {"_id": a["trace"]["_id"]},
        {"$set": {"private_action.expires": "2000-01-01T00:00:00+00:00"}},
    )
    assert decide(path).status_code == 409
    assert c.get(path).json()["confirmation"] == "expired"
    a, path = ask("Propose a booking A60 Garden")
    assert decide(path, True, other).status_code == 409
    assert len(c.get("/history").json()) == before
    assert c.post(path + "/decision", json={"confirmed": "true"}).status_code == 422
    with ThreadPoolExecutor(max_workers=2) as pool:
        decisions = list(pool.map(decide, [path, path]))
    assert sorted(r.status_code for r in decisions) == [200, 409]
    vid = next(r.json()["visit"] for r in decisions if r.status_code == 200)
    assert (
        decide(path).status_code == 409
        and c.get(path).json()["confirmation"] == "confirmed"
    )
    a, path = ask("Order one meal", vid)
    assert "Charging time left: 36 minutes" in a["answer"]
    assert "Meal and walks: 31 minutes" in a["answer"]
    assert "Safety buffer: 5 minutes" in a["answer"]
    assert a["proposal"]["total"] == 25000
    assert view(c, vid)["order"] is None
    assert decide(path).status_code == 200
    assert view(c, vid)["order"]["total"] == 25000
    duplicate, _ = ask("Order one meal", vid)
    assert not duplicate["proposal"] and "already has" in duplicate["answer"]
    ops = login("ops")
    act(ops, vid, "delay")
    a, path = ask("Explain the delay and suggest takeaway", vid)
    assert "Expected extra wait" in a["answer"]
    assert "Current meal and walks: 37 minutes" in a["answer"]
    assert "Extra wait beyond charging: 1 minute" in a["answer"]
    assert "Safety deficit: 6 minutes" in a["answer"]
    assert "Takeaway recovers 15 minutes" in a["answer"]
    assert "Safety margin: 9 minutes" in a["answer"]
    assert a["visit"]["margin"] == -360 and a["proposal"]["margin"] == 540
    act(ops, vid, "delay")
    assert decide(path).status_code == 409
    assert not view(c, vid)["order"]["takeaway"]
    a, path = ask("Explain conflict", vid)
    assert decide(path).status_code == 200
    assert view(c, vid)["order"]["takeaway"]
    print("Confirmed trace", path, "visit", vid)


def test_duration_preserves_seconds():
    from copilot import duration

    assert duration(2220) == "37 minutes"
    assert duration(61) == "1 minute 1 second"
    assert duration(0) == "0 minutes"
