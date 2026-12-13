import re
from typing import Literal
from pydantic import BaseModel, ConfigDict, Field, field_validator, SecretStr


class Strict(BaseModel):
    model_config = ConfigDict(extra="forbid", strict=True)


class Credentials(Strict):
    email: str = Field(min_length=5, max_length=254)
    password: SecretStr = Field(min_length=12, max_length=128)

    @field_validator("email")
    @classmethod
    def normalize(cls, v):
        v = v.strip().lower()
        if not re.fullmatch(r"[a-z0-9._%+-]{1,64}@[a-z0-9-]+(?:\.[a-z0-9-]+)+", v):
            raise ValueError("email")
        return v


class Profile(Strict):
    display_name: str = Field(min_length=1, max_length=48, pattern=r"^[^\p{C}]+$")


class Assignment(Strict):
    role: Literal["cafe", "operator", "administrator", "driver"]
    scope: str | None = Field(None, max_length=80)
    enabled: bool
