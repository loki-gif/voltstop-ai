import os
import session_edge
import json
import asyncio
import observability as obs
import re
from time import monotonic
from fastapi.exceptions import RequestValidationError
from typing import cast
import redis.asyncio as aioredis
from fastapi import WebSocket, WebSocketDisconnect
from uuid import UUID
import httpx
import redis
from fastapi import FastAPI, HTTPException, Request, Header
from fastapi.responses import JSONResponse
from planner import Journey, Login, Selection, Confirm
from visits import Command
from copilot import router as copilot_router

app = FastAPI(title="VoltStop Smart Stop Planner")
app.include_router(copilot_router)
cache = redis.Redis(host="redis", socket_connect_timeout=0.4, socket_timeout=0.4)
client = httpx.Client(base_url="http://core:8000", timeout=10)
prefix = "/api/v1"
limits = aioredis.Redis(host="redis", socket_timeout=1, socket_connect_timeout=1)
origins = {
    f"http://{host}:{port}"
    for host in ("localhost", "127.0.0.1")
    for port in range(5173, 5177)
}


@app.exception_handler(RequestValidationError)
async def invalid(request: Request, exc: RequestValidationError):
    return JSONResponse({"detail": "invalid_request"}, 422)


async def limited(host: str, group: str, maximum: int) -> bool:
    # Set the TTL atomically, even if the client disconnects.
    key = f"limit:{group}:{host}"
    async with limits.pipeline(transaction=True) as pipe:
        pipe.incr(key)
        pipe.expire(key, 60, nx=True)
        count, _ = await pipe.execute()
    return count > maximum


@app.middleware("http")
async def protect(request: Request, call_next):
    path = request.url.path
    group, maximum = {
        prefix + "/auth/login": ("password", 15),
        prefix + "/auth/register": ("registration", 12),
        prefix + "/demo/sessions": ("login", 60),
        prefix + "/assistant/messages": ("assistant", 20),
    }.get(path.rstrip("/"), ("api", 600))
    try:
        if int(request.headers.get("content-length", "0")) > 32768:
            response = JSONResponse({"detail": "too_large"}, 413)
        elif path.startswith(prefix) and await limited(
            request.client.host if request.client else "unknown", group, maximum
        ):
            response = JSONResponse(
                {"detail": "rate_limit"}, 429, headers={"Retry-After": "60"}
            )
        elif request.method == "POST" and request.headers.get("content-length") is None:
            response = JSONResponse({"detail": "length_required"}, 411)
        else:
            response = session_edge.guard(request) or await call_next(request)
    except redis.RedisError:
        response = JSONResponse({"detail": "temporarily_unavailable"}, 503)
    except Exception as exc:
        obs.log("request_failed", severity="ERROR", error=exc)
        response = JSONResponse({"detail": "internal_error"}, 500)
    if response.status_code in (401, 403, 429):
        obs.log("security", severity="WARN", kind=group, status=response.status_code)
    response.headers.update(
        {
            "X-Content-Type-Options": "nosniff",
            "X-Frame-Options": "DENY",
            "Referrer-Policy": "no-referrer",
            "Cache-Control": "no-store",
        }
    )
    return response


obs.install(app)


def call(req: Request, payload=None, path=None):
    route = path or req.url.path[len(prefix) :]
    headers = {
        "x-request-id": obs.cid.get(),
        "x-service": os.environ["CORE_SERVICE_TOKEN"],
        "authorization": req.headers.get("authorization", ""),
        "idempotency-key": req.headers.get("idempotency-key", ""),
    }
    try:
        result = client.request(
            req.method,
            "/internal/v1" + route,
            headers=headers,
            json=payload.model_dump(mode="json") if payload else None,
        )
        return JSONResponse(result.json(), status_code=result.status_code)
    except (httpx.HTTPError, ValueError):
        raise HTTPException(503, "core_unavailable")


session_edge.install(app, client, prefix, call)


@app.get("/health/ready")
def health():
    client.get("/health/ready").raise_for_status()
    return {"ready": True}


@app.post(prefix + "/demo/sessions")
def login(request: Request, data: Login):
    return call(request, data)


@app.get(prefix + "/chargers")
def chargers(request: Request):
    auth = call(request, path="/identity")
    if auth.status_code != 200:
        return auth
    try:
        generation = cast(bytes | None, cache.get("catalog-version")) or b"0"
        key = b"chargers:" + generation
        value = cast(bytes | None, cache.get(key))
        if value:
            obs.cache.labels("hit").inc()
            return JSONResponse(json.loads(value), headers={"X-Cache": "HIT"})
        obs.cache.labels("miss").inc()
        result = call(request)
        if result.status_code == 200:
            cache.setex(key, 15, bytes(result.body))
        result.headers["X-Cache"] = "MISS"
        return result
    except redis.RedisError:
        obs.cache.labels("failure").inc()
        return call(request)


@app.post(prefix + "/plans", status_code=201)
def plan(request: Request, data: Journey):
    return call(request, data)


@app.post(prefix + "/plans/{pid}/preview")
def preview(pid: UUID, request: Request, data: Selection):
    return call(request, data)


@app.post(prefix + "/plans/{pid}/proposals", status_code=201)
def proposal(pid: UUID, request: Request, data: Selection):
    return call(request, data)


@app.post(prefix + "/proposals/{pid}/confirm", status_code=201)
def confirm(
    pid: UUID,
    request: Request,
    data: Confirm,
    idempotency_key: str = Header(min_length=1, max_length=100),
):
    return call(request, data)


@app.get(prefix + "/operations/incidents")
def incidents(request: Request):
    return call(request)


@app.get(prefix + "/history")
def history(request: Request):
    return call(request)


@app.get(prefix + "/visits")
def visits(request: Request):
    return call(request)


@app.get(prefix + "/visits/{vid}/menu")
def menu(vid: UUID, request: Request):
    return call(request)


@app.post(prefix + "/visits/{vid}/commands")
def change(
    vid: UUID,
    data: Command,
    request: Request,
    idempotency_key: str = Header(min_length=1, max_length=100),
):
    return call(request, data)


@app.websocket(prefix + "/events")
async def events(ws: WebSocket):
    """Send public availability hints only, never another driver's booking ID."""
    if ws.headers.get("origin") not in (None, *origins, *session_edge.origins):
        await ws.close(code=1008)
        return
    await ws.accept()
    connected = False
    try:
        if await limited(ws.client.host if ws.client else "unknown", "socket", 60):
            await ws.close(code=1008)
            return
        token = await asyncio.wait_for(ws.receive_text(), timeout=5)
        if (
            token.startswith("cookie:")
            and token[7:] == ws.cookies.get("__Host-volt-sid")
            and ws.headers.get("origin") in session_edge.origins
        ):
            token = ws.cookies.get(session_edge.ACCESS, "")
        if not re.fullmatch(r"[A-Za-z0-9_-]{43}", token):
            await ws.close(code=1008)
            return
        async with httpx.AsyncClient() as auth:
            response = await auth.get(
                "http://core:8000/internal/v1/identity",
                headers={
                    "x-service": os.environ["CORE_SERVICE_TOKEN"],
                    "authorization": "Bearer " + token,
                },
            )
        if response.status_code != 200:
            await ws.close(code=1008)
            return
        connected = True
        obs.ws.inc()
        async with aioredis.Redis(host="redis") as broker, broker.pubsub() as channel:
            await channel.subscribe("changes")
            refresh = monotonic() + 60
            while True:
                msg = await channel.get_message(timeout=10)
                if monotonic() >= refresh or (
                    msg
                    and msg["type"] == "message"
                    and response.json()["user"] not in ("asha", "ravi", "ops")
                ):
                    async with httpx.AsyncClient() as auth:
                        response = await auth.send(response.request)
                    if response.status_code != 200:
                        await ws.close(code=1008)
                        return
                    refresh = monotonic() + 60
                if msg is None:
                    await ws.send_json({"type": "heartbeat"})
                    obs.sent.labels("heartbeat").inc()
                    continue
                if msg["type"] == "subscribe":
                    await ws.send_json({"type": "ready"})
                    obs.sent.labels("ready").inc()
                elif msg["type"] == "message":
                    event = json.loads(msg["data"])
                    if "driver" in event:
                        if response.json()["user"] == event["driver"] or (
                            response.json()["user"] == "ops"
                            and event["driver"] in ("asha", "ravi")
                        ):
                            await ws.send_json(
                                {
                                    "type": "visit.changed",
                                    "event_id": event["_id"],
                                    "visit": event["visit"],
                                    "revision": event["revision"],
                                    "kind": event["kind"],
                                }
                            )
                            obs.sent.labels("visit").inc()
                        continue
                    await ws.send_json(
                        {
                            "type": "availability.changed",
                            "event_id": event["_id"],
                            "table": event["table"],
                        }
                    )
                    obs.sent.labels("availability").inc()
    except WebSocketDisconnect:
        return
    except (TimeoutError, KeyError, redis.RedisError, httpx.HTTPError):
        await ws.close(code=1008)
    finally:
        if connected:
            obs.ws.dec()
