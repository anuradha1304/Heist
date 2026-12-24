"""Storage: attempts, and a tamper-evident chain of events."""

import hashlib
import json
from pathlib import Path

from sqlalchemy import Engine, ForeignKey, create_engine, select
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


START = "0" * 64


def connect(url: str) -> Engine:
    path = make_url(url).database
    if url.startswith("sqlite") and path:
        Path(path).parent.mkdir(parents=True, exist_ok=True)
    engine = create_engine(url)
    Base.metadata.create_all(engine)
    return engine


def _hash(previous: str, attempt_id: str, content: str) -> str:
    return hashlib.sha256(json.dumps([previous, attempt_id, content]).encode()).hexdigest()


def latest_hash(session: Session) -> str:
    return session.scalar(select(Event.hash).order_by(Event.id.desc()).limit(1)) or START


def save_events(session: Session, attempt_id: str, contents: list[dict]) -> None:
    """Add events to the chain. Only the single worker calls this, so the chain can't fork."""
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
