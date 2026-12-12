import json
from uuid import UUID
import httpx
import pytest
import observability as obs
from test_backend import login, base


def test_log_allowlist(capsys):
    marker = obs.cid.set("test-request")
    try:
        obs.log(
            "error",
            error=RuntimeError("private-marker"),
            token="private-marker",
            password="private-marker",
            message="private-marker",
            duration=0.12,
        )
        line = capsys.readouterr().out
        assert "private-marker" not in line
        row = json.loads(line)
        assert (
            row["request_id"] == "test-request" and row["error_type"] == "RuntimeError"
        )
        assert row["duration_ms"] == 120 and row["timestamp"]
    finally:
        obs.cid.reset(marker)


def test_bounded_routes():
    c = login("asha")
    r = c.get("/history")
    assert UUID(r.headers["x-request-id"])
    assert c.get("/private-marker").status_code == 404
    data = httpx.get("http://bff:9100/metrics").text
    assert "private-marker" not in data and c.headers["authorization"][7:] not in data
    assert 'route="/api/v1/history"' in data
    assert "volt_http_duration_seconds_bucket" in data
    assert c.get("/operations/incidents").status_code == 403
    assert "incidents" in login("ops").get("/operations/incidents").json()
    assert httpx.get(base.replace("/api/v1", "/metrics")).status_code == 404


@pytest.mark.parametrize("service", ["bff", "core", "worker"])
def test_private_exporter(service):
    result = httpx.get(f"http://{service}:9100/metrics", timeout=6)
    assert result.status_code == 200 and "volt_ready 1.0" in result.text
    if service == "core":
        assert (
            "volt_faulty_chargers " in result.text
            and "volt_reservations " in result.text
        )


def test_lag():
    obs.stats(
        json.dumps(
            {
                "topics": {
                    "t": {
                        "partitions": {
                            "0": {"consumer_lag": 3},
                            "1": {"consumer_lag": -1},
                        }
                    }
                }
            }
        )
    )
    assert obs.lag.collect()[0].samples[0].value == 3
