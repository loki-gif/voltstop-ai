"""Core account boundary. Demo identifiers never resolve through password login."""

import hashlib
import os
from account_models import Credentials, Profile, Assignment
import secrets

from uuid import UUID, uuid4
from argon2 import PasswordHasher, Type
from argon2.exceptions import VerificationError
from fastapi import Depends, Header, HTTPException

import visits

hasher = PasswordHasher(type=Type.ID, time_cost=3, memory_cost=32768, parallelism=1)
dummy = hasher.hash(secrets.token_urlsafe(32))


def demo():
    return (
        os.getenv("APP_ENV") in ("development", "test")
        and os.getenv("DEMO_ENABLED") == "true"
    )


def digest(value):
    return hashlib.sha256(value.encode()).hexdigest()


def resolve(db, authorization):
    if not authorization.startswith("Bearer "):
        raise HTTPException(401, "login_required")
    key = digest(authorization[7:])
    row = db.execute(
        """SELECT a.driver as "user",a.role,a.scope,a.display_name,s.id as sid
 FROM accounts a JOIN account_sessions s USING(driver)
 WHERE access_hash=%s AND enabled AND NOT revoked AND access_until>now() AND expires>now()""",
        (key,),
    ).fetchone()
    if row:
        return row
    if demo():
        row = db.execute(
            """SELECT driver as "user",role FROM tokens JOIN drivers ON drivers.id=tokens.driver
        WHERE token_hash=%s AND expires>now() AND driver IN ('asha','ravi','ops')""",
            (key,),
        ).fetchone()
        if row:
            return row
    raise HTTPException(401, "session_expired")


def issue(db, user, sid=None):
    access, refresh = secrets.token_urlsafe(32), secrets.token_urlsafe(32)
    if sid:
        db.execute(
            "UPDATE account_sessions SET access_hash=%s,access_until=now()+interval '10 minutes' WHERE id=%s",
            (digest(access), sid),
        )
    else:
        sid = db.execute(
            "INSERT INTO account_sessions(driver,access_hash) VALUES (%s,%s) RETURNING id",
            (user, digest(access)),
        ).fetchone()["id"]
    db.execute(
        "INSERT INTO refresh_history(digest,session_id) VALUES (%s,%s)",
        (digest(refresh), sid),
    )
    return dict(access=access, refresh=refresh, **resolve(db, "Bearer " + access))


def require(p, *roles):
    if "sid" not in p or (roles and p["role"] not in roles):
        raise HTTPException(403, "role")
    return p


def install(api, connection):
    def member(authorization: str = Header(""), db=Depends(connection)):
        return require(resolve(db, authorization))

    @api.get("/auth/config")
    def config():
        return {"demo": demo()}

    @api.post("/auth/register")
    def register(data: Credentials, db=Depends(connection)):
        uid = str(uuid4())
        hashed = hasher.hash(data.password.get_secret_value())
        db.execute("INSERT INTO drivers VALUES (%s,'driver')", (uid,))
        if not db.execute(
            """INSERT INTO accounts(driver,email,password_hash,display_name)
     VALUES (%s,%s,%s,'Driver') ON CONFLICT DO NOTHING RETURNING driver""",
            (uid, data.email, hashed),
        ).fetchone():
            raise HTTPException(409, "registration_failed")
        return issue(db, uid)

    @api.post("/auth/login")
    def login(data: Credentials, db=Depends(connection)):
        a = db.execute(
            "SELECT * FROM accounts WHERE email=%s", (data.email,)
        ).fetchone()
        try:
            hasher.verify(
                a["password_hash"] if a else dummy, data.password.get_secret_value()
            )
        except VerificationError:
            raise HTTPException(401, "invalid_credentials") from None
        if (
            not a
            or not db.execute(
                "SELECT 1 FROM accounts WHERE driver=%s AND enabled FOR SHARE",
                (a["driver"],),
            ).fetchone()
        ):
            raise HTTPException(401, "invalid_credentials")
        return issue(db, a["driver"])

    @api.post("/auth/refresh")
    def refresh(x_refresh: str = Header(""), db=Depends(connection)):
        key = digest(x_refresh)
        row = db.execute(
            """SELECT s.id,s.driver FROM refresh_history h JOIN account_sessions s ON s.id=h.session_id
        JOIN accounts a ON a.driver=s.driver WHERE h.digest=%s AND NOT revoked AND enabled
        AND expires>now() FOR UPDATE OF s""",
            (key,),
        ).fetchone()
        if not row:
            raise HTTPException(401, "session_expired")
        if not db.execute(
            "UPDATE refresh_history SET consumed=true WHERE digest=%s AND NOT consumed RETURNING digest",
            (key,),
        ).fetchone():
            db.execute(
                "UPDATE account_sessions SET revoked=true WHERE id=%s", (row["id"],)
            )
            db.commit()
            raise HTTPException(401, "session_expired")
        return issue(db, row["driver"], row["id"])

    @api.post("/auth/logout")
    def logout(
        x_refresh: str = Header(""),
        authorization: str = Header(""),
        db=Depends(connection),
    ):
        db.execute(
            """UPDATE account_sessions SET revoked=true WHERE access_hash=%s OR id IN
        (SELECT session_id FROM refresh_history WHERE digest=%s)""",
            (digest(authorization.removeprefix("Bearer ")), digest(x_refresh)),
        )
        return {"ok": True}

    @api.get("/auth/me")
    def me(p=Depends(member)):
        return p

    @api.post("/auth/profile")
    def profile(data: Profile, p=Depends(member), db=Depends(connection)):
        if not data.display_name.strip():
            raise HTTPException(422, "name")
        db.execute(
            "UPDATE accounts SET display_name=%s WHERE driver=%s",
            (data.display_name.strip(), p["user"]),
        )
        return dict(p, display_name=data.display_name.strip())

    @api.get("/auth/sessions")
    def sessions(p=Depends(member), db=Depends(connection)):
        return db.execute(
            "SELECT id,created,expires FROM account_sessions WHERE driver=%s AND NOT revoked AND expires>now() ORDER BY created DESC",
            (p["user"],),
        ).fetchall()

    @api.post("/auth/sessions/{sid}/revoke")
    def revoke(sid: UUID, p=Depends(member), db=Depends(connection)):
        if not db.execute(
            "UPDATE account_sessions SET revoked=true WHERE driver=%s AND id=%s RETURNING id",
            (p["user"], sid),
        ).fetchone():
            raise HTTPException(404, "session")
        return {"ok": True}

    @api.get("/admin/accounts")
    def users(p=Depends(member), db=Depends(connection)):
        require(p, "administrator")
        return db.execute(
            "SELECT driver,email,role,scope,enabled FROM accounts ORDER BY email"
        ).fetchall()

    @api.post("/admin/accounts/{uid}")
    def assign(uid: UUID, data: Assignment, p=Depends(member), db=Depends(connection)):
        require(p, "administrator")
        if str(uid) == p["user"]:
            raise HTTPException(403, "self_assignment")
        if data.role == "cafe":
            valid = db.execute(
                "SELECT 1 FROM restaurants WHERE id=%s", (data.scope,)
            ).fetchone()
        elif data.role == "operator":
            valid = db.execute(
                "SELECT 1 FROM chargers WHERE station=%s", (data.scope,)
            ).fetchone()
        else:
            valid = data.scope is None
        if not valid:
            raise HTTPException(422, "scope")
        if not db.execute(
            "UPDATE accounts SET role=%s,scope=%s,enabled=%s WHERE driver=%s RETURNING driver",
            (data.role, data.scope, data.enabled, str(uid)),
        ).fetchone():
            raise HTTPException(404, "account")
        db.execute(
            "UPDATE account_sessions SET revoked=true WHERE driver=%s", (str(uid),)
        )
        return {"ok": True}

    @api.get("/staff/queue")
    def queue(p=Depends(member), db=Depends(connection)):
        require(p, "cafe", "operator")
        cafe = p["role"] == "cafe"
        rows = db.execute(
            visits.BASE
            + """ WHERE r.driver NOT IN ('asha','ravi','ops') AND v.state IS NOT NULL
      AND NOT coalesce((v.state->>'closed')::boolean,false)
      AND CASE WHEN %s THEN p.quote->'food'->>'restaurant'=%s AND v.state->>'order' IS NOT NULL
      ELSE c.station=%s END""",
            (cafe, p["scope"], p["scope"]),
        ).fetchall()
        return [
            dict(
                id=r["id"],
                revision=r["revision"],
                details=r["state"]["order"]
                if cafe
                else dict(charger=r["charger"], status=r["state"]["status"]),
            )
            for r in rows
        ]

    @api.post("/staff/queue/{vid}")
    def update(
        vid: UUID,
        data: visits.Command,
        idempotency_key: str = Header(min_length=1, max_length=100),
        p=Depends(member),
        db=Depends(connection),
    ):
        require(p, "cafe", "operator")
        visits.command(db, vid, p["user"], idempotency_key, data, staff=p)
        return {"ok": True}
