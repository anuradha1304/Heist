"""Storage: attempts, and a tamper-evident chain of events."""

import hashlib
import json
import os
from pathlib import Path

from sqlalchemy import Engine, ForeignKey, create_engine, select, text
from sqlalchemy.engine import make_url
from sqlalchemy.orm import DeclarativeBase, Mapped, Session, mapped_column


class Base(DeclarativeBase):
    pass


class Attempt(Base):
    __tablename__ = "attempts"

    id: Mapped[str] = mapped_column(primary_key=True)
    player_id: Mapped[str] = mapped_column(index=True)
    level: Mapped[int] = mapped_column(index=True)
    subject: Mapped[str]
    body: Mapped[str]
    created: Mapped[str] = mapped_column(index=True)  # UTC, ISO format, so text order is time order
    status: Mapped[str] = mapped_column(index=True)  # queued, running, done, error
    attacker_wins: Mapped[bool | None]
    result: Mapped[str | None]  # JSON: everything run_attempt returned except the events


class Event(Base):
    __tablename__ = "events"

    id: Mapped[int] = mapped_column(primary_key=True)
    attempt_id: Mapped[str] = mapped_column(ForeignKey("attempts.id"), index=True)
    content: Mapped[str]  # JSON
    previous_hash: Mapped[str]
    hash: Mapped[str]


class Hidden(Base):
    """Attempts taken out of public view. They stay in the log, so the hash chain still holds."""

    __tablename__ = "hidden"

    attempt_id: Mapped[str] = mapped_column(ForeignKey("attempts.id"), primary_key=True)


START = "0" * 64


def database_url() -> str:
    url = os.environ.get("DATABASE_URL")
    if not url and os.environ.get("RENDER"):  # Render erases local files on every restart
        raise SystemExit("Set DATABASE_URL to a Postgres address, or every attempt will be lost.")
    return url or "sqlite:///data/heist.db"


def make_engine(address: str) -> Engine:
    url = make_url(address)
    if url.drivername in ("postgres", "postgresql"):
        url = url.set(drivername="postgresql+psycopg")
    # Hosted databases close idle connections, so check each one before using it.
    return create_engine(url, pool_pre_ping=True)


def connect(address: str) -> Engine:
    engine = make_engine(address)
    if engine.dialect.name == "sqlite":
        Path(engine.url.database).parent.mkdir(parents=True, exist_ok=True)
    Base.metadata.create_all(engine)
    return engine


def _hash(previous: str, attempt_id: str, content: str) -> str:
    return hashlib.sha256(json.dumps([previous, attempt_id, content]).encode()).hexdigest()


def latest_hash(session: Session) -> str:
    return session.scalar(select(Event.hash).order_by(Event.id.desc()).limit(1)) or START


def lock_chain(session: Session) -> None:
    """Make other servers wait until this transaction ends. SQLite only ever has one server."""
    if session.get_bind().dialect.name == "postgresql":
        session.execute(text("SELECT pg_advisory_xact_lock(1)"))


def save_events(session: Session, attempt_id: str, contents: list[dict]) -> None:
    """Add events to the chain. Call lock_chain first, so that the chain can't fork."""
    previous = latest_hash(session)
    for item in contents:
        content = json.dumps(item, ensure_ascii=False, sort_keys=True)
        digest = _hash(previous, attempt_id, content)
        session.add(
            Event(attempt_id=attempt_id, content=content, previous_hash=previous, hash=digest)
        )
        session.flush()
        previous = digest


def broken_event(session: Session) -> int | None:
    """Return the ID of the first event that breaks the chain, or None if it is intact."""
    previous = START
    for event in session.scalars(select(Event).order_by(Event.id)):
        expected = _hash(previous, event.attempt_id, event.content)
        if event.previous_hash != previous or event.hash != expected:
            return event.id
        previous = event.hash
    return None
