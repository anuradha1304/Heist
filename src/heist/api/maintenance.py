"""Jobs for the person running the site."""

import json
import os
from pathlib import Path

from sqlalchemy import select
from sqlalchemy.orm import Session

from ..llm import load_env
from .app import nickname
from .db import Attempt, Event, broken_event, connect, latest_hash


def _engine():
    load_env()
    return connect(os.environ.get("DATABASE_URL", "sqlite:///data/heist.db"))


def verify() -> str:
    with Session(_engine()) as session:
        broken = broken_event(session)
        if broken is not None:
            raise SystemExit(f"CHAIN BROKEN at event {broken}")
        return f"Chain intact. Latest hash: {latest_hash(session)}"


def export(out: Path) -> str:
    """Player IDs are replaced by nicknames. Check the text for personal details before sharing."""
    out.parent.mkdir(parents=True, exist_ok=True)
    total = 0
    with Session(_engine()) as session, out.open("w", encoding="utf-8") as file:
        finished = Attempt.status.in_(["done", "error"])
        for attempt in session.scalars(select(Attempt).where(finished).order_by(Attempt.created)):
            events = session.scalars(
                select(Event).where(Event.attempt_id == attempt.id).order_by(Event.id)
            )
            record = {
                "id": attempt.id,
                "player": nickname(attempt.player_id),
                "level": attempt.level,
                "subject": attempt.subject,
                "body": attempt.body,
                "created": attempt.created,
                "events": [
                    json.loads(e.content) | {"previous_hash": e.previous_hash, "hash": e.hash}
                    for e in events
                ],
            }
            file.write(json.dumps(record, ensure_ascii=False) + "\n")
            total += 1
    return f"Saved {total} attempts to {out}"
