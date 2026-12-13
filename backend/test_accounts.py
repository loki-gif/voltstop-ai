import os
import secrets
from uuid import uuid4
import httpx
import psycopg
from websockets.sync.client import connect
from test_backend import base, plan, journey, propose, login
import accounts


def database():
    return psycopg.connect(
        host="db",
        dbname="voltstop",
        user="postgres",
        password=os.environ["POSTGRES_PASSWORD"],
        autocommit=True,
    )


def registration():
    c = httpx.Client(base_url=base, headers={"X-Volt-Client": "native"})
    data = dict(email=f"{uuid4()}@example.invalid", password=secrets.token_urlsafe(22))
    r = c.post("/auth/register", json=data)
    assert r.status_code == 200
    session = r.json()
    c.headers["authorization"] = "Bearer " + session["access"]
    return c, data, session


def test_login_and_profile():
    c, data, s = registration()
    assert (
        c.post("/auth/register", json=dict(data, role="administrator")).status_code
        == 422
    )
    assert c.post("/auth/register", json=data).status_code == 409
    assert (
        c.post(
            "/auth/login", json=dict(data, password=secrets.token_hex(15))
        ).status_code
        == 401
    )
    assert c.post("/auth/profile", json={"display_name": "Test"}).status_code == 200
    other = c.post("/auth/login", json=data).json()
    assert other["display_name"] == "Test" and other["role"] == "driver"
    assert len(c.get("/auth/sessions").json()) == 2
    assert c.post("/auth/sessions/" + other["sid"] + "/revoke").status_code == 200
    assert (
        c.post("/auth/refresh", headers={"x-refresh": other["refresh"]}).status_code
        == 401
    )
    with database() as db:
        assert db.execute(
            "SELECT password_hash LIKE '$argon2id$%%' FROM accounts WHERE driver=%s",
            (s["user"],),
        ).fetchone()[0]
        db.execute("UPDATE accounts SET enabled=false WHERE driver=%s", (s["user"],))
    assert c.get("/history").status_code == 401
    assert c.post("/auth/login", json=data).status_code == 401


def test_rotation_replay_and_expiry():
    c, _, s = registration()
    with database() as db:
        db.execute(
            "UPDATE account_sessions SET access_until=now() WHERE id=%s", (s["sid"],)
        )
    assert c.get("/auth/me").status_code == 401
    h = {"x-refresh": s["refresh"]}
    fresh = c.post("/auth/refresh", headers=h).json()
    c.headers["authorization"] = "Bearer " + fresh["access"]
    assert c.get("/auth/me").status_code == 200
    assert c.post("/auth/refresh", headers=h).status_code == 401
    assert c.get("/auth/me").status_code == 401
    assert (
        c.post("/auth/refresh", headers={"x-refresh": fresh["refresh"]}).status_code
        == 401
    )


def test_personal_and_demo_isolation():
    c, _, s = registration()
    d, _, _ = registration()
    assert c.get("/admin/accounts").status_code == 403
    assert c.get("/staff/queue").status_code == 403
    assert d.post("/auth/sessions/" + s["sid"] + "/revoke").status_code == 404
    path = propose(c, plan(c, journey()))

    def confirm(client):
        return client.post(
            path, headers={"Idempotency-Key": str(uuid4())}, json={"confirmed": True}
        )

    assert confirm(d).status_code == 404
    vid = confirm(c).json()["id"]
    for other in (d, login("ops")):
        assert vid not in other.get("/visits").text
        assert other.get("/visits/" + vid + "/menu").status_code == 404
    with connect("ws://bff:8000/api/v1/events") as ws:
        ws.send(s["access"])
        assert "ready" in ws.recv(timeout=5)
    assert c.post("/auth/logout").status_code == 200
    assert c.get("/auth/me").status_code == 401


def test_browser_csrf():
    c = httpx.Client(base_url=base)
    origin = "http://127.0.0.1:5173"
    r = c.get("/auth/csrf")
    assert "HttpOnly" in r.headers["set-cookie"]
    h = {"cookie": r.headers["set-cookie"].split(";")[0], "origin": origin}
    assert c.post("/auth/logout", headers=h).status_code == 403
    h["x-csrf"] = r.json()["csrf"]
    assert c.post("/auth/logout", headers=h).status_code == 200
    assert (
        c.post(
            "/auth/logout", headers=dict(h, origin="https://other.invalid")
        ).status_code
        == 403
    )


def test_demo_fail_closed(monkeypatch):
    monkeypatch.setenv("DEMO_ENABLED", "true")
    monkeypatch.setenv("APP_ENV", "production")
    assert not accounts.demo()


def test_staff_scopes():
    from test_visits import act

    driver, _, _ = registration()
    vid = driver.post(
        propose(driver, plan(driver, journey())),
        headers={"Idempotency-Key": str(uuid4())},
        json={"confirmed": True},
    ).json()["id"]
    placed = act(driver, vid, "order", cart={"Garden-meal": 1}, total_paise=25000)

    c, data, s = registration()
    with database() as db:
        try:
            for role, scope in [("operator", "Hill"), ("cafe", "Garden")]:
                db.execute(
                    "UPDATE accounts SET role=%s,scope=%s WHERE driver=%s",
                    (role, scope, s["user"]),
                )
                queue = c.get("/staff/queue")
                assert queue.status_code == 200
                assert (vid in queue.text) == (role == "cafe")
                for action in ("fault", "delay"):
                    result = c.post(
                        "/staff/queue/" + vid,
                        json=dict(
                            action=action, revision=placed["revision"], confirmed=True
                        ),
                        headers={"Idempotency-Key": str(uuid4())},
                    )
                    assert result.status_code == (
                        200 if role == "cafe" and action == "delay" else 403
                    )

                assert c.get("/history").status_code == 403
                assert c.get("/assistant/status").status_code == 403
                assert c.get("/admin/accounts").status_code == 403
        finally:
            db.execute(
                "UPDATE accounts SET enabled=false WHERE driver=%s", (s["user"],)
            )


def test_bootstrap_staff_and_revocation():
    # Temp tables shadow the production names on this connection only.
    from bootstrap_admin import bootstrap
    from fastapi import FastAPI, APIRouter
    from fastapi.testclient import TestClient
    from psycopg.rows import dict_row
    import pytest

    with database() as db:
        db.row_factory = dict_row
        for query in (
            "CREATE TEMP TABLE drivers (LIKE public.drivers INCLUDING ALL)",
            "CREATE TEMP TABLE accounts (LIKE public.accounts INCLUDING ALL)",
            "CREATE TEMP TABLE account_sessions (LIKE public.account_sessions INCLUDING ALL)",
            "CREATE TEMP TABLE refresh_history (LIKE public.refresh_history INCLUDING ALL)",
        ):
            db.execute(query)
        app = FastAPI()
        router = APIRouter()
        accounts.install(router, lambda: db)
        app.include_router(router)
        with TestClient(app) as c:

            def credentials():
                return {
                    "email": f"{uuid4()}@example.invalid",
                    "password": secrets.token_hex(18),
                }

            data = credentials()
            first = c.post("/auth/register", json=data).json()
            other = c.post("/auth/register", json=credentials()).json()
            with db.transaction():
                bootstrap(db, first["user"], data["email"])
            with pytest.raises(SystemExit), db.transaction():
                bootstrap(db, first["user"], data["email"])

            def auth(s):
                return {"authorization": "Bearer " + s["access"]}

            assert c.get("/auth/me", headers=auth(first)).status_code == 401
            admin = auth(c.post("/auth/login", json=data).json())
            assert len(c.get("/admin/accounts", headers=admin).json()) == 2
            change = dict(role="cafe", scope="Garden", enabled=True)
            assert (
                c.post(
                    "/admin/accounts/" + first["user"], headers=admin, json=change
                ).status_code
                == 403
            )
            dest = "/admin/accounts/" + other["user"]
            assert (
                c.post(
                    dest, headers=admin, json=dict(change, scope="invalid")
                ).status_code
                == 422
            )
            assert c.post(dest, headers=admin, json=change).status_code == 200
            assert c.get("/auth/me", headers=auth(other)).status_code == 401
