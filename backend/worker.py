import json
import observability as obs
from time import monotonic
import signal
from pathlib import Path
from time import sleep, time
import redis
from pymongo import MongoClient
from confluent_kafka import Consumer, Producer
import os
import httpx
from threading import Thread

obs.lag.set(float("nan"))
obs.start()
consumer = Consumer(
    {
        "bootstrap.servers": "broker:9092",
        "group.id": "voltstop-audit-v1",
        "enable.auto.commit": False,
        "session.timeout.ms": 10000,
        "topic.metadata.refresh.interval.ms": 3000,
        "auto.offset.reset": "earliest",
        "statistics.interval.ms": 5000,
        "stats_cb": obs.stats,
    }
)
consumer.subscribe(
    [
        "voltstop.public." + table
        for table in ["chargers", "restaurants", "reservations", "visit_events"]
    ]
    + ["voltstop.telemetry"]
)
events = MongoClient[dict]("mongo", serverSelectionTimeoutMS=3000).voltstop.events
cache = redis.Redis(host="redis", socket_timeout=2)
stopping = False


def stop(signum, frame):
    global stopping
    stopping = True


signal.signal(signal.SIGTERM, stop)


def delivered(err, msg):
    if err:
        obs.errors.labels("produce").inc()
        obs.log("publish_failed", severity="ERROR")


def simulate():
    producer = Producer(
        {"bootstrap.servers": "broker:9092", "enable.idempotence": True}
    )
    with httpx.Client(
        headers={"x-service": os.environ["CORE_SERVICE_TOKEN"]}
    ) as client:
        while not stopping:
            try:
                response = client.post("http://core:8000/internal/v1/clock")
                response.raise_for_status()
                for sample in response.json():
                    producer.produce(
                        "voltstop.telemetry",
                        key=sample["id"],
                        value=json.dumps(sample),
                        on_delivery=delivered,
                    )
                producer.poll(0.1)
                Path("/run/voltstop/simulator").touch()
            except Exception as error:
                obs.errors.labels("clock").inc()
                obs.log("clock_failed", severity="ERROR", error=error)
            sleep(0.9)
    producer.flush(3)


Thread(target=simulate, daemon=True).start()
telemetry = MongoClient[dict]("mongo").voltstop.telemetry
while not stopping:
    msg = consumer.poll(1)
    clock = Path("/run/voltstop/simulator")
    if consumer.assignment() and clock.exists() and time() - clock.stat().st_mtime < 12:
        Path("/run/voltstop/heartbeat").touch()
    if msg and msg.error():
        obs.errors.labels("consume").inc()
        obs.log("consume_failed", severity="ERROR")
    if not msg or msg.error():
        continue
    if msg.value():
        started = monotonic()
        raw = json.loads(msg.value())
        if msg.topic() == "voltstop.telemetry":
            sample_id = f"{raw['session_id']}:{raw['revision']}:{raw['elapsed']}"
            point = {
                **raw,
                "_id": sample_id,
                "visit": raw["id"],
                "kind": "charging.progress",
                "offset": msg.offset(),
            }
            while not stopping:
                try:
                    telemetry.replace_one({"_id": sample_id}, point, upsert=True)
                    cache.publish("changes", json.dumps(point))
                    consumer.commit(message=msg, asynchronous=False)
                    obs.samples.inc()
                    obs.event_time.labels("telemetry").observe(monotonic() - started)
                    break
                except Exception as error:
                    obs.errors.labels("telemetry").inc()
                    obs.log("telemetry_failed", severity="ERROR", error=error)
                    sleep(1)
            continue
        event = raw.get("payload", raw)
        source = event["source"]
        row = event["after"] or event["before"]
        record = {
            "_id": f"{msg.topic()}:{msg.partition()}:{msg.offset()}",
            "lsn": source["lsn"],
            "table": source["table"],
            "op": event["op"],
            "entity": row["id"],
            "ts_ms": event["ts_ms"],
        }
        if source["table"] == "chargers":
            record["before_paise"] = (event["before"] or {}).get("paise")
            record["after_paise"] = row["paise"]
        if source["table"] == "visit_events":
            record.update({k: row[k] for k in ("visit", "driver", "revision", "kind")})
        while True:
            try:
                events.replace_one({"_id": record["_id"]}, record, upsert=True)
                if source["table"] == "chargers":
                    cache.incr("catalog-version")
                    obs.cache.labels("invalidation").inc()
                cache.publish("changes", json.dumps(record))
                break
            except Exception as error:
                obs.errors.labels("cdc").inc()
                if isinstance(error, redis.RedisError):
                    obs.cache.labels("failure").inc()
                obs.log("cdc_failed", severity="ERROR", error=error)
                sleep(2)
        table = record["table"]
        obs.cdc.labels(
            table
            if table in ("reservations", "chargers", "restaurants", "visit_events")
            else "other"
        ).inc()
        kind = record.get("kind")
        if kind in obs.kinds:
            obs.domain.labels(kind).inc()
        elapsed = monotonic() - started
        obs.event_time.labels("cdc").observe(elapsed)
        obs.log(
            "cdc_processed",
            duration=elapsed,
            correlation=str(record.get("visit", record["entity"])),
            event_id=str(record["entity"]),
            kind=kind if kind in obs.kinds else "cdc",
            status=record["_id"],
        )
    consumer.commit(message=msg, asynchronous=False)
consumer.close()
