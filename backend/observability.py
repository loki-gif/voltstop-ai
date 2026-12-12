"""One private Prometheus exporter per single-process service."""

import json
import logging
import os
import re
from contextvars import ContextVar
from datetime import datetime, timezone
from time import monotonic, time
from uuid import uuid4
from pathlib import Path

import httpx
from prometheus_client import (
    Counter,
    Gauge,
    Histogram,
    start_http_server,
    disable_created_metrics,
)

disable_created_metrics()
service = os.getenv("OBS_SERVICE", "test")
cid = ContextVar("request_id", default="")
buckets = (0.005, 0.01, 0.025, 0.05, 0.1, 0.25, 0.5, 1, 2, 4, 8, 16, 32)
requests = Counter("volt_http_requests", "Completed API requests", ["route", "status"])
latency = Histogram(
    "volt_http_duration_seconds", "API latency", ["route"], buckets=buckets
)
active = Gauge("volt_http_active", "In-flight requests")
ready = Gauge("volt_ready", "Dependency readiness at scrape")
cache = Counter("volt_cache", "Catalog operations", ["result"])
ws = Gauge("volt_ws_connections", "Authenticated connections")
sent = Counter("volt_ws_sent", "WebSocket frames sent", ["kind"])
conflicts = Counter(
    "volt_reservation_conflicts", "Rejected reservation confirms with status 409"
)
cdc = Counter("volt_cdc", "Processed CDC messages", ["table"])
domain = Counter("volt_domain", "Processed visit events", ["kind"])
errors = Counter("volt_event_errors", "Event processing failures", ["stage"])
event_time = Histogram(
    "volt_event_duration_seconds",
    "Processing time per message",
    ["stream"],
    buckets=buckets,
)
samples = Counter("volt_telemetry", "Telemetry persisted")
lag = Gauge("volt_consumer_lag", "Sum of broker reported partition lag")
agents = Counter("volt_agent", "Agent executions", ["mode", "result"])
agent_time = Histogram(
    "volt_agent_duration_seconds", "Agent wall time", buckets=buckets
)
provider_time = Histogram(
    "volt_provider_duration_seconds", "Provider attempts", buckets=buckets
)
provider_errors = Counter("volt_provider_errors", "Failed provider attempts")
tools = Counter("volt_tools", "Tool executions", ["tool", "result"])
kinds = {
    "charging.started",
    "charging.paused",
    "charging.resumed",
    "charging.stopped",
    "charging.target",
    "charging.completed",
    "charging.eta_changed",
    "charger.fault",
    "charger.restored",
    "food.created",
    "food.preparing",
    "food.ready",
    "food.returned",
    "food.delayed",
    "food.takeaway",
    "dining.started",
    "dining.completed",
    "itinerary.replanned",
    "visit.closed",
}
for kind in kinds:
    domain.labels(kind)
for result in ("hit", "miss", "invalidation", "failure"):
    cache.labels(result)
for stage in ("clock", "consume", "telemetry", "cdc", "produce"):
    errors.labels(stage)
for mode in ("llm", "local", "fallback"):
    for outcome in ("ok", "degraded"):
        agents.labels(mode, outcome)


def log(
    event: str, *, severity="INFO", duration=0.0, correlation="", error=None, **fields
):
    record = dict(
        timestamp=datetime.now(timezone.utc).isoformat(),
        service=service,
        severity=severity,
        event=event,
        request_id=cid.get() or correlation or str(uuid4()),
        duration_ms=round(duration * 1000, 2),
    )
    if correlation:
        record["correlation_id"] = correlation
    if error is not None:
        record["error_type"] = type(error).__name__
    for key in ("route", "status", "kind", "event_id", "execution", "retry", "mode"):
        if key in fields:
            record[key] = fields[key]
    if severity == "WARN":
        logging.warning("%s", json.dumps(record))
    else:
        print(json.dumps(record), flush=True)


def readiness():
    try:
        if service == "worker":
            return int(time() - Path("/run/voltstop/heartbeat").stat().st_mtime < 20)
        return int(
            httpx.get("http://127.0.0.1:8000/health/ready", timeout=1.5).status_code
            == 200
        )
    except (OSError, httpx.HTTPError):
        return 0


def start():
    if service != "test":
        logging.basicConfig(format="%(message)s")
        ready.set_function(readiness)
        start_http_server(9100)


def install(app):
    @app.middleware("http")
    async def observe(request, call_next):
        incoming = request.headers.get("x-request-id", "") if service == "core" else ""
        marker = cid.set(
            incoming if re.fullmatch("[0-9a-f-]{36}", incoming) else str(uuid4())
        )
        begin = monotonic()
        active.inc()
        status = 500
        try:
            response = await call_next(request)
            status = response.status_code
            response.headers["X-Request-ID"] = cid.get()
            return response
        finally:
            route = getattr(request.scope.get("route"), "path", "unmatched")
            duration = monotonic() - begin
            active.dec()
            if route not in ("/health/ready", "/internal/v1/clock"):
                requests.labels(route, str(status)).inc()
                latency.labels(route).observe(duration)
                if status == 409 and route.endswith("/confirm"):
                    conflicts.inc()
                log(
                    "http",
                    duration=duration,
                    route=route,
                    status=status,
                    severity="ERROR"
                    if status >= 500
                    else "WARN"
                    if status >= 400
                    else "INFO",
                )
            cid.reset(marker)

    start()


def observe_agent(trace, duration):
    mode = trace["mode"]
    if mode == "deterministic":
        mode = "fallback" if trace["provider_failures"] else "local"
    agents.labels(mode, trace["status"]).inc()
    agent_time.observe(duration)
    for step in trace["tools"]:
        tools.labels(step["tool"], step["status"]).inc()
    log(
        "agent",
        duration=duration,
        execution=trace["_id"],
        correlation=trace["correlation_id"],
        mode=mode,
        status=trace["status"],
    )


def stats(raw):
    values = [
        p["consumer_lag"]
        for t in json.loads(raw)["topics"].values()
        for p in t["partitions"].values()
        if p.get("consumer_lag", -1) >= 0
    ]
    lag.set(sum(values) if values else float("nan"))
