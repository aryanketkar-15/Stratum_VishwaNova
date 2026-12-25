import os
import sys
from pathlib import Path

import psycopg
import pytest

sys.path.insert(0, str(Path(__file__).resolve().parents[1]))
ADMIN = "postgresql://pour:pour-local-only@127.0.0.1:5433/pour"
os.environ["DATABASE_URL"] = ADMIN + "_test"  # never the working database
os.environ["DEMO_MODE"] = "1"
os.environ.pop("TELEGRAM_BOT_TOKEN", None)
os.environ.pop("SEED_PASSWORD", None)
os.environ.pop("GEMINI_API_KEY", None)  # tests never call or bill a real account


@pytest.fixture(scope="session")
def client():
    with psycopg.connect(ADMIN, autocommit=True) as conn:
        conn.execute("DROP DATABASE IF EXISTS pour_test WITH (FORCE)")
        conn.execute("CREATE DATABASE pour_test")
    from fastapi.testclient import TestClient

    from app.main import app
    with TestClient(app) as c:
        yield c
