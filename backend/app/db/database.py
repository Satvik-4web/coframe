import os
import shutil
import importlib.util
from sqlalchemy import create_engine
from sqlalchemy.orm import declarative_base, sessionmaker

is_serverless = (
    bool(os.getenv("VERCEL"))
    or bool(os.getenv("VERCEL_ENV"))
    or bool(os.getenv("AWS_LAMBDA_FUNCTION_NAME"))
    or bool(os.getenv("LAMBDA_TASK_ROOT"))
    or "/var/task" in os.path.abspath(__file__).replace("\\", "/")
    or not os.access(".", os.W_OK)
)


def _normalize_database_url(raw_url: str) -> str:
    url = raw_url.strip()
    if url.startswith("postgres://"):
        url = "postgresql://" + url[len("postgres://"):]
    if url.startswith("postgresql://") and "+" not in url.split("://", 1)[0]:
        if importlib.util.find_spec("psycopg") is not None:
            url = "postgresql+psycopg://" + url[len("postgresql://"):]
        elif importlib.util.find_spec("psycopg2") is not None:
            url = "postgresql+psycopg2://" + url[len("postgresql://"):]
    return url


raw_db_url = os.getenv("DATABASE_URL", "").strip()

if raw_db_url and (raw_db_url.startswith("postgresql") or raw_db_url.startswith("postgres://")):
    DATABASE_URL = _normalize_database_url(raw_db_url)
elif is_serverless and (not raw_db_url or "sqlite" in raw_db_url.lower()):
    tmp_db = "/tmp/coframe.db"
    if not os.path.exists(tmp_db):
        candidates = [
            os.path.abspath(os.path.join(os.path.dirname(__file__), "../../../coframe.db")),
            os.path.abspath("coframe.db"),
            "/var/task/coframe.db",
        ]
        for candidate in candidates:
            if os.path.exists(candidate):
                try:
                    shutil.copyfile(candidate, tmp_db)
                    break
                except Exception:
                    pass
    DATABASE_URL = f"sqlite:///{tmp_db}"
elif raw_db_url:
    DATABASE_URL = raw_db_url
else:
    DATABASE_URL = "sqlite:///./coframe.db"

connect_args = {}
engine_kwargs = {"echo": False, "future": True}
if DATABASE_URL.startswith("sqlite"):
    connect_args = {"check_same_thread": False}
else:
    engine_kwargs["pool_pre_ping"] = True
    engine_kwargs["pool_recycle"] = 300

engine = create_engine(
    DATABASE_URL,
    connect_args=connect_args,
    **engine_kwargs,
)

SessionLocal = sessionmaker(
    autocommit=False,
    autoflush=False,
    bind=engine,
    future=True,
)

Base = declarative_base()


def get_db():
    db = SessionLocal()
    try:
        yield db
    finally:
        db.close()
