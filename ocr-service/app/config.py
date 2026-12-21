from functools import lru_cache
from typing import Literal

from pydantic import Field
from pydantic_settings import BaseSettings, SettingsConfigDict


class Settings(BaseSettings):
    model_config = SettingsConfigDict(
        env_file=".env",
        env_file_encoding="utf-8",
        extra="ignore",
    )

    app_name: str = "My Dairy PP-StructureV3 OCR Service"
    app_version: str = "1.0.0"
    host: str = "0.0.0.0"
    port: int = 8000

    # Security & Authentication
    ocr_require_auth: bool = True
    ocr_api_key: str = ""
    supabase_url: str = ""
    supabase_anon_key: str = ""
    cors_allowed_origins: str = "http://localhost:8081,http://localhost:19006,https://kaviraj-27.github.io"

    # Upload, Timeout & Rate Limits
    max_upload_bytes: int = Field(default=10 * 1024 * 1024, ge=1024)
    ocr_timeout_seconds: float = Field(default=45.0, ge=5.0, le=300.0)
    rate_limit_rpm: int = Field(default=30, ge=1, le=600)

    # Logging & Startup
    log_format: Literal["json", "text"] = "json"
    ocr_warmup_on_startup: bool = False

    # PaddleOCR PP-StructureV3 Settings
    ocr_device: str = "cpu"
    ocr_model_profile: Literal["fast", "balanced", "accurate"] = "fast"
    ocr_lang: str = "en"
    ocr_use_table_recognition: bool = True
    ocr_use_doc_orientation: bool = True
    ocr_use_textline_orientation: bool = False
    ocr_enable_tamil_fallback: bool = False
    paddle_disable_model_source_check: bool = True

    def parsed_cors_origins(self) -> list[str]:
        return [
            origin.strip()
            for origin in self.cors_allowed_origins.split(",")
            if origin.strip()
        ]


@lru_cache(maxsize=1)
def get_settings() -> Settings:
    return Settings()
