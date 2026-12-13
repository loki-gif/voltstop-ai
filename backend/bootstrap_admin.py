"""Run only in the private setup container. Match the registered UUID and email."""

import os
from uuid import UUID
import psycopg


def bootstrap(db, uid, email):
    db.execute("LOCK TABLE accounts IN EXCLUSIVE MODE")
    if not db.execute(
        """UPDATE accounts SET role='administrator'
    WHERE driver=%s AND email=%s AND enabled AND role='driver'
    AND NOT EXISTS (SELECT 1 FROM accounts WHERE role='administrator') RETURNING driver""",
        (uid, email),
    ).fetchone():
        raise SystemExit("Account mismatch or administrator already exists")
    db.execute("UPDATE account_sessions SET revoked=true WHERE driver=%s", (uid,))


if __name__ == "__main__":
    uid = str(UUID(input("Verified account UUID: ").strip()))
    email = input("Verified email: ").strip().lower()
    with psycopg.connect(
        host="db",
        dbname="voltstop",
        user="postgres",
        password=os.environ["POSTGRES_PASSWORD"],
    ) as db:
        bootstrap(db, uid, email)
    print("Administrator bootstrapped. Sign in again.")
