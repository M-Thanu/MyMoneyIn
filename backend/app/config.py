import os
from pathlib import Path

ROOT = Path(__file__).resolve().parents[2]
DATA_DIR = Path(os.getenv("DATA_DIR", str(ROOT / "data")))
ARTIFACT_DIR = Path(os.getenv("ARTIFACT_DIR", str(ROOT / "artifacts")))
APP_ENV = os.getenv("APP_ENV", "development")
SERVING_AUTHORIZED = (
    APP_ENV != "production" or os.getenv("SERVING_AUTHORIZED") == "true"
)
LOG_LEVEL = os.getenv("LOG_LEVEL", "INFO")
DEFAULT_ORIGINS = (
    "http://localhost:5173,http://127.0.0.1:5173" if APP_ENV == "development" else ""
)
ALLOWED_ORIGINS = [
    origin.strip()
    for origin in os.getenv("ALLOWED_ORIGINS", DEFAULT_ORIGINS).split(",")
    if origin.strip()
]
EXPLANATION_CACHE_SIZE = min(
    256, max(0, int(os.getenv("EXPLANATION_CACHE_SIZE", "64")))
)
