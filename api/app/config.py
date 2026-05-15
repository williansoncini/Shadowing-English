import json
from pathlib import Path
from typing import Literal

from pydantic import Field, model_validator
from pydantic_settings import BaseSettings, SettingsConfigDict


def _parse_csv_or_json_list(value: str | list[str] | None) -> list[str]:
    if value is None:
        return []
    if isinstance(value, list):
        return [item.strip() for item in value if item and item.strip()]

    raw_value = value.strip()
    if not raw_value:
        return []

    if raw_value.startswith("["):
        parsed = json.loads(raw_value)
        if not isinstance(parsed, list):
            raise ValueError("Expected a JSON array")
        return [str(item).strip() for item in parsed if str(item).strip()]

    return [item.strip() for item in raw_value.split(",") if item.strip()]


class Settings(BaseSettings):
    app_env: Literal["development", "test", "production"] = "development"
    database_url: str = "postgresql+asyncpg://shadowing:shadowing_secret@db:5432/shadowing_db"
    encryption_key: str = ""
    max_upload_size_mb: int = 20
    cors_origins_raw: str = Field(
        default="http://localhost:3000,http://localhost:5173",
        validation_alias="CORS_ORIGINS",
    )
    trusted_hosts_raw: str = Field(
        default="localhost,127.0.0.1,api,web",
        validation_alias="TRUSTED_HOSTS",
    )
    upload_dir: Path = Path("uploads")

    @property
    def cors_origins(self) -> list[str]:
        return _parse_csv_or_json_list(self.cors_origins_raw)

    @property
    def trusted_hosts(self) -> list[str]:
        return _parse_csv_or_json_list(self.trusted_hosts_raw)

    @model_validator(mode="after")
    def validate_security_settings(self) -> "Settings":
        if not self.encryption_key.strip() and self.app_env != "test":
            raise ValueError("ENCRYPTION_KEY must be configured")
        return self

    model_config = SettingsConfigDict(env_file=".env", extra="ignore")


settings = Settings()
