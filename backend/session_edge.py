"""Browser and native transport for Core-issued opaque credentials."""

import hmac
import os
import secrets
import httpx
from fastapi import Header, HTTPException, Request
from fastapi.responses import JSONResponse
from uuid import UUID
from account_models import Credentials, Assignment, Profile
from visits import Command
import observability as obs

origins = set(filter(None, os.getenv("AUTH_ORIGINS", "").split(",")))
ACCESS = "__Host-volt-access"
REFRESH = "__Host-volt-refresh"
NONCE = "__Host-volt-nonce"


def csrf(nonce):
    return hmac.digest(
        os.environ["CORE_SERVICE_TOKEN"].encode(), nonce.encode(), "sha256"
    ).hex()


def native(req):
    return (
        req.headers.get("x-volt-client") == "native"
        and "origin" not in req.headers
        and "sec-fetch-mode" not in req.headers
    )


def guard(req):
    path = req.url.path.rstrip("/")
    if not path.startswith("/api/v1/"):
        return None
    if (
        os.getenv("MOBILE_ORIGIN")
        and path.startswith("/api/v1/auth/")
        and not path.endswith("/config")
        and req.scope["scheme"] != "https"
    ):
        return JSONResponse({"detail": "tls_required"}, 403)
    expected = req.headers.get("x-volt-session")
    if expected and expected != req.cookies.get("__Host-volt-sid"):
        return JSONResponse({"detail": "session_changed"}, 401)
    web = not native(req)
    cookie = req.cookies.get(ACCESS)
    protected = path.startswith("/api/v1/auth/") or (
        cookie and "authorization" not in req.headers
    )
    if web and protected and req.method != "GET":
        nonce = req.cookies.get(NONCE)
        if (
            req.headers.get("origin") not in origins
            or not nonce
            or not secrets.compare_digest(csrf(nonce), req.headers.get("x-csrf", ""))
        ):
            return JSONResponse({"detail": "csrf"}, 403)
    if web and cookie and "authorization" not in req.headers:
        req.scope["headers"].append(
            (b"authorization", b"Bearer " + cookie.encode("ascii"))
        )
    return None


def set_cookie(response, key, value, age):
    response.set_cookie(
        key, value, max_age=age, secure=True, httponly=True, samesite="strict", path="/"
    )


def install(app, client, prefix, call):
    @app.get(prefix + "/auth/csrf")
    def challenge(request: Request):
        nonce = request.cookies.get(NONCE) or secrets.token_urlsafe(32)
        response = JSONResponse({"csrf": csrf(nonce)})
        set_cookie(response, NONCE, nonce, 14 * 86400)
        return response

    def exchange(req, data=None):
        mobile = native(req)
        headers = {
            "x-service": os.environ["CORE_SERVICE_TOKEN"],
            "x-request-id": obs.cid.get(),
            "authorization": req.headers.get("authorization", ""),
            "x-refresh": req.headers.get("x-refresh", "")
            if mobile
            else req.cookies.get(REFRESH, ""),
        }
        try:
            r = client.post(
                "/internal/v1/auth/" + req.url.path.split("/")[-1],
                headers=headers,
                json=dict(email=data.email, password=data.password.get_secret_value())
                if data
                else None,
            )
            if r.status_code != 200:
                return JSONResponse({"detail": "authentication_failed"}, r.status_code)
            body = r.json()
        except (ValueError, httpx.HTTPError):
            raise HTTPException(503, "core_unavailable")
        if mobile:
            return body
        if "access" in body:
            access, refresh = body.pop("access"), body.pop("refresh")
            result = JSONResponse(body)
            set_cookie(result, "__Host-volt-sid", body["sid"], 14 * 86400)
            set_cookie(result, ACCESS, access, 600)
            set_cookie(result, REFRESH, refresh, 14 * 86400)
            set_cookie(result, NONCE, secrets.token_urlsafe(32), 14 * 86400)
            return result
        result = JSONResponse(body)
        for k in (ACCESS, REFRESH, NONCE, "__Host-volt-sid"):
            set_cookie(result, k, "", 0)
        return result

    @app.post(prefix + "/auth/register")
    @app.post(prefix + "/auth/login")
    def credentials(request: Request, data: Credentials):
        return exchange(request, data)

    @app.post(prefix + "/auth/refresh")
    @app.post(prefix + "/auth/logout")
    def rotate(request: Request):
        return exchange(request)

    @app.get(prefix + "/auth/config")
    def config(request: Request):
        result = call(request)
        if REFRESH in request.cookies:
            result.headers["X-Volt-Restore"] = "1"
        return result

    @app.get(prefix + "/auth/me")
    @app.get(prefix + "/auth/sessions")
    @app.get(prefix + "/admin/accounts")
    @app.get(prefix + "/staff/queue")
    def read(request: Request):
        return call(request)

    @app.post(prefix + "/auth/profile")
    def profile(request: Request, data: Profile):
        return call(request, data)

    @app.post(prefix + "/auth/sessions/{sid}/revoke")
    def revoke(request: Request, sid: UUID):
        return call(request)

    @app.post(prefix + "/admin/accounts/{uid}")
    def assign(request: Request, uid: UUID, data: Assignment):
        return call(request, data)

    @app.post(prefix + "/staff/queue/{vid}")
    def change(
        request: Request,
        vid: UUID,
        data: Command,
        idempotency_key: str = Header(min_length=1, max_length=100),
    ):
        return call(request, data)
