import httpx
import pytest
import copilot
from copilot import Question, Agent, Provider, orchestrate, config
from test_backend import journey


def make(message):
    j = dict(journey(), current_pct=51, target_pct=95, max_kw=72, capacity_wh=67000)
    return Agent(Question(message=message, journey=j), lambda *_: None, "asha")


@pytest.mark.parametrize(
    "prompt,current,target",
    [
        ("Target battery 80%", 51, 80),
        ("Target battery 90%", 51, 90),
        ("Current battery 40%, target battery 80%", 40, 80),
        ("Current battery 30%, target battery 75%", 30, 75),
        ("Plan Oak to Bay 40% to 80% veg under INR 300", 40, 80),
        ("Target 75%, currently at 30%", 30, 75),
        ("Use my current settings", 51, 95),
        ("60 kWh vehicle, 120 kW charger, charge to 80%", 51, 80),
        ("from 0% to 100%", 0, 100),
    ],
)
def test_bound(prompt, current, target):
    a = make(prompt)

    class Model:
        def select(self, messages, remaining):
            if len(messages) > 2:
                return []
            return [
                {
                    "id": "1",
                    "function": {
                        "name": "requirements",
                        "arguments": '{"current_pct":25,"target_pct":60,"budget_paise":200,"preferences":["grill"]}',
                    },
                }
            ]

    assert orchestrate(a, dict(config(), enabled=True), Model()) == ("llm", None)
    assert (a.j["current_pct"], a.j["target_pct"]) == (current, target)
    assert a.j["max_kw"] == 72
    assert a.j["capacity_wh"] == (60000 if "kWh" in prompt else 67000)
    if "settings" in prompt:
        assert a.j == a.q.journey.model_dump(mode="json")
    assert a.j["budget_paise"] == 30000


@pytest.mark.parametrize(
    "text",
    [
        "battery 60%",
        "target 0%",
        "current 105%",
        "target 80% or 90%",
        "target -8%",
        "current 40% target 75% target 80%",
        "charge by 20%",
        "target 80",
    ],
)
def test_clarify(text):
    a = make(text)
    assert orchestrate(a, dict(config(), enabled=True), None) == (
        "deterministic",
        "clarification",
    )
    assert not a.trace and "Please specify" in a.note


@pytest.mark.parametrize(
    "status,delay,count",
    [(429, "1", 2), (429, "60", 1), (400, "1", 1), (401, "1", 1), (503, "0", 2)],
)
def test_retry(monkeypatch, caplog, status, delay, count):
    monkeypatch.setenv("AI_API_KEY", "test-placeholder")
    calls = []

    def respond(url, **kwargs):
        calls.append(1)
        return httpx.Response(
            status,
            headers={"Retry-After": delay},
            request=httpx.Request("POST", url),
            text="sensitive-message",
        )

    monkeypatch.setattr(httpx, "post", respond)
    pauses = []
    monkeypatch.setattr(copilot, "sleep", pauses.append)
    cfg = config()
    p = Provider(cfg)
    p.execution = "test-id"
    a = make("vehicle")
    assert orchestrate(a, cfg, p) == ("deterministic", f"http_{status}")
    assert len(calls) == count and pauses == [float(delay)] * (count - 1)
    assert (
        "sensitive-message" not in caplog.text and "test-placeholder" not in caplog.text
    )
    assert caplog.text.count("test-id") == count
    assert a.trace[0]["tool"] == "vehicle"


def test_repeated_requirements(monkeypatch):
    monkeypatch.setenv("AI_API_KEY", "test-placeholder")
    offered = []

    def respond(url, **kwargs):
        offered.append([t["function"]["name"] for t in kwargs["json"]["tools"]])
        call = dict(
            type="function", id="x", function=dict(name="requirements", arguments="{}")
        )
        return httpx.Response(
            200,
            request=httpx.Request("POST", url),
            json={"choices": [{"message": {"tool_calls": [call]}}]},
        )

    monkeypatch.setattr(httpx, "post", respond)
    cfg = config()
    a = make("vehicle")
    assert orchestrate(a, cfg, Provider(cfg)) == ("deterministic", "provider_error")
    assert (
        len(offered) == 2
        and "requirements" in offered[0]
        and "requirements" not in offered[1]
    )
    assert [s["tool"] for s in a.trace] == ["requirements", "vehicle"]


def test_transient_recovers(monkeypatch):
    monkeypatch.setenv("AI_API_KEY", "test-placeholder")
    codes = iter([503, 200, 200])

    def respond(url, **kwargs):
        status = next(codes)
        calls = (
            []
            if len(kwargs["json"]["messages"]) > 2
            else [
                dict(
                    type="function",
                    id="x",
                    function=dict(name="vehicle", arguments="{}"),
                )
            ]
        )
        return httpx.Response(
            status,
            request=httpx.Request("POST", url),
            headers={"Retry-After": "0"},
            json={"choices": [{"message": {"tool_calls": calls}}]},
        )

    monkeypatch.setattr(httpx, "post", respond)
    cfg = config()
    a = make("vehicle")
    assert orchestrate(a, cfg, Provider(cfg)) == ("llm", None)
    assert len(a.trace) == 1
