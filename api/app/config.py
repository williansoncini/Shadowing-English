from pydantic_settings import BaseSettings


class Settings(BaseSettings):
    database_url: str = "postgresql+asyncpg://shadowing:shadowing_secret@db:5432/shadowing_db"
    encryption_key: str = ""
    max_upload_size_mb: int = 20
    cors_origins: list[str] = ["http://localhost:3000", "http://localhost:5173"]

    model_config = {"env_file": ".env", "extra": "ignore"}


settings = Settings()
