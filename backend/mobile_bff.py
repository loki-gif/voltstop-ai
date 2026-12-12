"""Opt-in LAN entry point for the existing demo BFF."""

import os
from urllib.parse import urlsplit

from fastapi.middleware.cors import CORSMiddleware

from bff import app, origins as websocket_origins

address = urlsplit(os.environ["MOBILE_ORIGIN"]).hostname
origins = [
    f"http://{host}:{port}"
    for host in ("localhost", "127.0.0.1", address)
    for port in (5173, 5174, 5175, 5176, 8081, 8000)
]
websocket_origins.update(origins)
app.add_middleware(
    CORSMiddleware,
    allow_origins=origins,
    allow_methods=["GET", "POST"],
    allow_headers=["Authorization", "Content-Type", "Idempotency-Key"],
)
