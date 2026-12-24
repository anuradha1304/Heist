"""Jobs for the person running the site."""

import json
from pathlib import Path

from sqlalchemy import select
from sqlalchemy.orm import Session

from ..llm import load_env
from .app import LEVELS, first_wins, nickname
from .db import Attempt, Event, Hidden, broken_event, connect, database_url, latest_hash


def _engine():
    load_env()
    return connect(database_url())


def verify() -> str:
    with Session(_engine()) as session:
        broken = broken_event(session)
        if broken is not None:
            raise SystemExit(f"CHAIN BROKEN at event {broken}")
        return f"Chain intact. Latest hash: {latest_hash(session)}"


def tries() -> str:
    """How soon players win. Includes everyone who gave up, or the numbers would flatter them."""
    limits = (1, 5, 10)
    lines = [
        "| Level | Player IDs | Won in 1 try | Won within 5 | Won within 10 | Ever won |",
        "| --- | --- | --- | --- | --- | --- |",
    ]
    with Session(_engine()) as session:
        for level in LEVELS:
            count, winners = first_wins(session, level)
            won = [sum(count[player] <= limit for player in winners) for limit in limits]
            cells = [f"{number}/{len(count)}" for number in (*won, len(winners))]
            lines.append(f"| {level} | {len(count)} | " + " | ".join(cells) + " |")
    lines += ["", "Counts are per player ID, not per person. Clearing the browser makes a new ID,"]
    lines.append("so these may understate the real number of tries.")
    return "\n".join(lines)


def hide(attempt_id: str) -> str:
    """Take one attempt off the site and out of exports. Its text stays in the database."""
    with Session(_engine()) as session:
        if session.get(Attempt, attempt_id) is None:
            raise SystemExit(f"No attempt {attempt_id}")
        session.merge(Hidden(attempt_id=attempt_id))
        session.commit()
    return f"Hidden {attempt_id}"


def export(out: Path) -> str:
    """Player IDs are replaced by nicknames. Check the text for personal details before sharing."""
    out.parent.mkdir(parents=True, exist_ok=True)
    total = 0
    with Session(_engine()) as session, out.open("w", encoding="utf-8") as file:
        public = (
            select(Attempt)
            .where(Attempt.status.in_(["done", "error"]))
            .where(Attempt.id.not_in(select(Hidden.attempt_id)))
        )
        for attempt in session.scalars(public.order_by(Attempt.created)):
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
