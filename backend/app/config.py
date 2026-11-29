"""Application settings loaded from environment variables (prefix LINA_) and backend/.env."""

from __future__ import annotations

from functools import lru_cache
from pathlib import Path

from pydantic_settings import BaseSettings, SettingsConfigDict

REPO_ROOT = Path(__file__).resolve().parents[2]


class Settings(BaseSettings):
    model_config = SettingsConfigDict(env_prefix="LINA_", env_file=".env", extra="ignore")

    corpus_dir: Path = REPO_ROOT / "corpus" / "official"
    scenarios_dir: Path = REPO_ROOT / "corpus" / "scenarios"
    cache_dir: Path = REPO_ROOT / ".cache"

    embedding_model: str = "intfloat/multilingual-e5-small"
    retrieval_top_n: int = 5
    retrieval_candidates: int = 20
    rrf_k: int = 60


@lru_cache
def get_settings() -> Settings:
    return Settings()
