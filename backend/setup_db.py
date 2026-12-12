import os
from confluent_kafka.admin import AdminClient, NewTopic
from confluent_kafka import KafkaException, KafkaError
import time
from pathlib import Path
import httpx
import psycopg
from psycopg import sql

env = os.environ
with psycopg.connect(
    host="db", dbname="voltstop", user="postgres", password=env["POSTGRES_PASSWORD"]
) as db:
    db.execute("SELECT pg_advisory_xact_lock(207)")
    for role, key in [
        ("voltstop_app", "APP_PASSWORD"),
        ("voltstop_cdc", "CDC_PASSWORD"),
    ]:
        if not db.execute(
            "SELECT 1 FROM pg_roles WHERE rolname=%s", (role,)
        ).fetchone():
            db.execute(
                sql.SQL("CREATE ROLE {} LOGIN PASSWORD {}").format(
                    sql.Identifier(role), sql.Literal(env[key])
                )
            )
    db.execute("ALTER ROLE voltstop_cdc REPLICATION")
    db.execute("CREATE TABLE IF NOT EXISTS migrations(version text PRIMARY KEY)")
    for file in sorted(Path(".").glob("[0-9]*.sql")):
        if db.execute(
            "INSERT INTO migrations VALUES (%s) ON CONFLICT DO NOTHING RETURNING version",
            (file.name,),
        ).fetchone():
            db.execute(file.read_text())
            print("Applied", file.name)
    db.execute(Path("seed.sql").read_text())
    print(
        "Chargers, restaurants:",
        db.execute(
            "SELECT (SELECT count(*) FROM chargers),count(*) FROM restaurants"
        ).fetchone(),
    )

admin = AdminClient({"bootstrap.servers": "broker:9092"})
topics = [
    NewTopic("voltstop.public." + table, num_partitions=1, replication_factor=1)
    for table in ("chargers", "restaurants", "reservations", "visit_events")
]
topics.append(NewTopic("voltstop.telemetry", num_partitions=1, replication_factor=1))
for future in admin.create_topics(topics).values():
    try:
        future.result(timeout=30)
    except KafkaException as err:
        if err.args[0].code() != KafkaError.TOPIC_ALREADY_EXISTS:
            raise

url = "http://connect:8083/connectors/voltstop"
config = {
    "connector.class": "io.debezium.connector.postgresql.PostgresConnector",
    "database.hostname": "db",
    "database.port": "5432",
    "database.dbname": "voltstop",
    "database.user": "voltstop_cdc",
    "database.password": env["CDC_PASSWORD"],
    "topic.prefix": "voltstop",
    "plugin.name": "pgoutput",
    "slot.name": "voltstop_slot",
    "publication.name": "voltstop_pub",
    "publication.autocreate.mode": "disabled",
    "table.include.list": "public.chargers,public.restaurants,public.reservations,public.visit_events",
    "key.converter": "org.apache.kafka.connect.json.JsonConverter",
    "value.converter": "org.apache.kafka.connect.json.JsonConverter",
    "key.converter.schemas.enable": "false",
    "value.converter.schemas.enable": "false",
    "topic.creation.default.replication.factor": "1",
    "topic.creation.default.partitions": "1",
}
httpx.put(url + "/config", json=config, timeout=60).raise_for_status()
for _ in range(60):
    status = httpx.get(url + "/status").json()
    states = [t["state"] for t in status.get("tasks", [])]
    if states == ["RUNNING"] and status["connector"]["state"] == "RUNNING":
        print("Connector and task RUNNING")
        break
    if "FAILED" in states:
        raise RuntimeError("CDC task failed. Inspect connector status locally.")
    time.sleep(1)
else:
    raise RuntimeError("Connector not ready")
