import os
import json
import asyncio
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


def call(req: Request, payload=None, path=None):
    route = path or req.url.path[len(prefix) :]
    headers = {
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
            return JSONResponse(json.loads(value), headers={"X-Cache": "HIT"})
        result = call(request)
        if result.status_code == 200:
            cache.setex(key, 15, bytes(result.body))
        result.headers["X-Cache"] = "MISS"
        return result
    except redis.RedisError:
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
    await ws.accept()
    try:
        token = await asyncio.wait_for(ws.receive_text(), timeout=5)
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
        async with aioredis.Redis(host="redis") as broker, broker.pubsub() as channel:
            await channel.subscribe("changes")
            while True:
                msg = await channel.get_message(timeout=10)
                if msg is None:
                    await ws.send_json({"type": "heartbeat"})
                    continue
                if msg["type"] == "subscribe":
                    await ws.send_json({"type": "ready"})
                elif msg["type"] == "message":
                    event = json.loads(msg["data"])
                    if "driver" in event:
                        if response.json()["user"] in (event["driver"], "ops"):
                            await ws.send_json(
                                {
                                    "type": "visit.changed",
                                    "event_id": event["_id"],
                                    "visit": event["visit"],
                                    "revision": event["revision"],
                                    "kind": event["kind"],
                                }
                            )
                        continue
                    await ws.send_json(
                        {
                            "type": "availability.changed",
                            "event_id": event["_id"],
                            "table": event["table"],
                        }
                    )
    except (WebSocketDisconnect, TimeoutError, redis.RedisError):
        return
