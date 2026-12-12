from datetime import datetime, timedelta
from typing import Literal
from pydantic import BaseModel, ConfigDict, Field, AwareDatetime, field_validator


class Payload(BaseModel):
    model_config = ConfigDict(extra="forbid")


class Login(Payload):
    identity: Literal["asha", "ravi", "ops"]


class Journey(Payload):
    origin: Literal["Oak"] = "Oak"
    destination: Literal["Bay"] = "Bay"
    departure_at: AwareDatetime
    capacity_wh: int = Field(60000, gt=0, le=300000)
    current_pct: int = Field(40, ge=0, le=100)
    target_pct: int = Field(80, gt=0, le=100)
    connector: Literal["CCS2", "Type 2"] = "CCS2"
    max_kw: int = Field(60, gt=0, le=500)
    wh_per_km: int = Field(200, gt=0, le=1000)
    preferences: list[str] = Field(default_factory=list, max_length=10)
    budget_paise: int = Field(30000, ge=0)
    dining_seconds: int = Field(900, ge=0, le=7200)
    buffer_seconds: int = Field(300, ge=0, le=3600)


class Selection(Payload):
    charger: str
    restaurant: str | None = None
    takeaway: bool = False


class Confirm(Payload):
    confirmed: Literal[True]

    @field_validator("confirmed", mode="before")
    @classmethod
    def require_consent(cls, value):
        if value is not True:
            raise ValueError("explicit consent required")
        return value


def estimate(j: Journey, c: dict) -> dict:
    arrival = j.departure_at + timedelta(seconds=c["drive_s"])
    wh = j.capacity_wh * j.current_pct // 100 - c["km"] * j.wh_per_km
    target = (j.capacity_wh * j.target_pct + 99) // 100
    power = min(j.max_kw, c["kw"])
    energy = target - wh
    result = {
        "charger": c["id"],
        "station": c["station"],
        "arrival": arrival.isoformat(),
        "arrival_wh": wh,
        "effective_kw": power,
        "paise_per_kwh": c["paise"],
    }
    for invalid, reason in [
        (wh < 0, "unreachable"),
        (target < c["onward_km"] * j.wh_per_km, "insufficient_target"),
        (energy <= 0, "no_charge_needed"),
        (j.connector != c["connector"], "incompatible"),
        (not c["healthy"], "fault"),
    ]:
        if invalid:
            return dict(result, reason=reason)
    seconds = (energy * 18 + 5 * power - 1) // (5 * power)
    finish = arrival + timedelta(seconds=seconds)
    return dict(
        result,
        charge_s=seconds,
        energy_wh=energy,
        cost_paise=(energy * c["paise"] + 500) // 1000,
        finish=finish.isoformat(),
        destination_eta=(finish + timedelta(seconds=c["onward_s"])).isoformat(),
    )


def meal(j: Journey, r: dict, window: int, takeaway: bool = False) -> dict:
    steps = {
        "walk_out": r["outbound"],
        "prepare": r["prep"],
        "dine": 0 if takeaway else j.dining_seconds,
        "walk_back": r["inbound"],
    }
    total = sum(steps.values())
    slack = window - total - j.buffer_seconds
    reasons = [
        name
        for flag, name in [
            (slack < 0, "late"),
            (not r["available"], "unavailable"),
            (r["price"] > j.budget_paise, "budget"),
            (not {t.lower() for t in j.preferences}.issubset(r["tags"]), "preferences"),
        ]
        if flag
    ]
    return dict(
        restaurant=r["id"],
        simulated=True,
        tags=r["tags"],
        price_paise=r["price"],
        steps=steps,
        total_s=total,
        slack_s=slack,
        reasons=reasons,
        fits=not reasons,
        takeaway=takeaway,
    )


def itinerary(j: Journey, port: dict, food: dict | None) -> dict:
    events = []

    def add(name: str, when: str):
        events.append({"event": name, "at": when})

    add("depart", j.departure_at.isoformat())
    add("plug_in", port["arrival"])
    cursor = datetime.fromisoformat(port["arrival"])
    duration = 0
    if food:
        for name, seconds in food["steps"].items():
            if seconds:
                cursor += timedelta(seconds=seconds)
                add(name + "_complete", cursor.isoformat())
        duration = food["total_s"]
    add("unplug", port["finish"])
    add("destination", port["destination_eta"])
    return dict(
        port=port,
        food=food,
        timeline=events,
        sequential_s=duration + port["charge_s"],
        combined_s=max(duration, port["charge_s"]),
        saved_s=min(duration, port["charge_s"]),
    )
