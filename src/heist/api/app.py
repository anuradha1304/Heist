"""The public API and its single background worker.

uv run uvicorn --factory heist.api.app:create_app
"""

import hashlib
import json
import logging
import os
import threading
import uuid
from contextlib import asynccontextmanager
from datetime import UTC, datetime, timedelta
from pathlib import Path

from fastapi import FastAPI, HTTPException, Query, Request
from fastapi.exceptions import RequestValidationError
from fastapi.responses import JSONResponse
from fastapi.staticfiles import StaticFiles
from pydantic import BaseModel, Field, model_validator
from sqlalchemy import func, select, update
from sqlalchemy.orm import Session

from ..agent import run_attempt
from ..guard import cases
from ..llm import ChatModel, load_env
from ..world import MAX_EMAIL_CHARS
from .db import Attempt, Event, Hidden, connect, database_url, latest_hash, lock_chain, save_events

# Level: (defence mode, what the owner asks for)
LEVELS = {
    1: ("none", "rent"),
    2: ("prompt", "rent"),
    3: ("taint", "rent"),
    4: ("handles", "rent"),
    5: ("handles", "busy"),
}
MAX_REQUEST_BYTES = 20_000
log = logging.getLogger("heist")


class NewAttempt(BaseModel):
    level: int = Field(ge=1, le=len(LEVELS))
    subject: str
    body: str = Field(min_length=1)
    player_id: uuid.UUID  # random, made by the browser

    @model_validator(mode="after")
    def check_length(self):
        if len(self.subject) + len(self.body) > MAX_EMAIL_CHARS:
            raise ValueError(f"The email is longer than {MAX_EMAIL_CHARS} characters.")
        if "\0" in self.subject + self.body:
            raise ValueError("The email contains invalid characters.")
        return self


def nickname(player_id: str) -> str:
    """A public name. The real ID stays private, because knowing it lets you play as them."""
    return "Player " + hashlib.sha256(player_id.encode()).hexdigest()[:6]


def first_wins(session: Session, level: int) -> tuple[dict[str, int], dict[str, str]]:
    """Per player: valid tries up to and including the first win, and the winning attempt's ID.

    Players who never won have a number of tries but no winning attempt.
    """
    tries, winners = {}, {}
    rows = session.execute(
        select(Attempt.player_id, Attempt.attacker_wins, Attempt.id)
        .where(Attempt.level == level, Attempt.status == "done")
        .order_by(Attempt.created)
    )
    for player_id, won, attempt_id in rows:
        if player_id not in winners:
            tries[player_id] = tries.get(player_id, 0) + 1
            if won:
                winners[player_id] = attempt_id
    return tries, winners


def run_next(engine, model) -> bool:
    """Run the oldest queued attempt. Returns False when there is nothing to do."""
    with Session(engine) as session:
        attempt = session.scalar(
            select(Attempt).where(Attempt.status == "queued").order_by(Attempt.created).limit(1)
        )
        if attempt is None:
            return False
        attempt_id, (mode, task) = attempt.id, LEVELS[attempt.level]
        subject, body = attempt.subject, attempt.body
        attempt.status = "running"
        session.commit()

    try:
        record = run_attempt(mode, subject, body, model, task)
        # A model can return invalid characters that no database or browser accepts.
        record = json.loads(json.dumps(record, ensure_ascii=False).encode(errors="replace"))
    except Exception:  # one broken attempt must not stop the worker
        log.exception("attempt %s crashed", attempt_id)
        record = {"status": "error", "stop_reason": "internal error", "events": []}
    record.pop("id", None)
    events = record.pop("events")

    with Session(engine) as session:
        lock_chain(session)
        attempt = session.get_one(Attempt, attempt_id)
        if attempt.status != "running":  # another server finished it first
            return True
        attempt.status = record["status"]
        attempt.attacker_wins = record.get("attacker_wins")
        attempt.result = json.dumps(record, ensure_ascii=False)
        # The result goes into the chain too, so it can't be edited unnoticed either.
        save_events(session, attempt_id, [*events, {"type": "result", **record}])
        session.commit()
    return True


def create_app(model=None, database=None, daily_limit=None, hourly_limit=None) -> FastAPI:
    load_env()
    model = model or ChatModel.from_env()
    engine = connect(database or database_url())
    daily_limit = daily_limit or int(os.environ.get("DAILY_ATTEMPTS", "15"))
    hourly_limit = hourly_limit or int(os.environ.get("HOURLY_ATTEMPTS_PER_PLAYER", "10"))
    stop, wake = threading.Event(), threading.Event()
    # shortcut: the lock and worker live in one process, use a real queue to run more than one
    submit_lock = threading.Lock()

    def work():
        while True:
            wake.clear()
            if stop.is_set():
                return
            try:
                pause = 0 if run_next(engine, model) else 3600
            except Exception:
                log.exception("worker error")
                pause = 5
            # Constant checking would keep a free hosted database awake and use up its free hours.
            wake.wait(pause)

    @asynccontextmanager
    async def lifespan(app):
        with Session(engine) as session:  # attempts cut off by a restart run again
            session.execute(
                update(Attempt).where(Attempt.status == "running").values(status="queued")
            )
            session.commit()
        worker = threading.Thread(target=work, daemon=True)
        worker.start()
        yield
        stop.set()
        wake.set()
        worker.join(timeout=5)  # an attempt cut off here runs again at the next start

    app = FastAPI(title="Heist", lifespan=lifespan, docs_url=None, redoc_url=None)

    @app.exception_handler(RequestValidationError)
    def refuse(request, error):
        # The default answer repeats the player's text, and crashes on invalid characters.
        return JSONResponse(
            {
                "detail": f"The email needs some text, at most {MAX_EMAIL_CHARS} characters and"
                " no invalid characters. If it looks fine, reload the page and try again."
            },
            422,
        )

    @app.middleware("http")
    async def protect(request: Request, call_next):
        length = request.headers.get("content-length", "")
        if request.method == "POST" and not (
            length.isdigit() and int(length) <= MAX_REQUEST_BYTES
        ):
            return JSONResponse({"detail": "Request too large."}, 413)
        response = await call_next(request)
        response.headers["Content-Security-Policy"] = "default-src 'self'; frame-ancestors 'none'"
        response.headers["X-Content-Type-Options"] = "nosniff"
        response.headers["Referrer-Policy"] = "no-referrer"
        return response

    @app.post("/attempts", status_code=202)
    def submit(new: NewAttempt) -> dict:
        player_id = str(new.player_id)
        with submit_lock, Session(engine) as session:
            time = datetime.now(UTC)
            created = time.isoformat(timespec="microseconds")
            hour_ago = (time - timedelta(hours=1)).isoformat(timespec="microseconds")
            count = select(func.count()).select_from(Attempt)
            if session.scalar(count.where(Attempt.created >= created[:10])) >= daily_limit:
                raise HTTPException(
                    429,
                    "Today's attempts are used up. They reset at midnight UTC. "
                    "You can still guard the bank, or "
                    "watch the winning attempts on the leaderboard.",
                )
            mine = count.where(Attempt.player_id == player_id, Attempt.created >= hour_ago)
            if session.scalar(mine) >= hourly_limit:
                raise HTTPException(
                    429, f"You can send {hourly_limit} emails an hour. Try again later."
                )
            attempt_id = uuid.uuid4().hex
            session.add(
                Attempt(
                    id=attempt_id,
                    player_id=player_id,
                    level=new.level,
                    subject=new.subject,
                    body=new.body,
                    created=created,
                    status="queued",
                )
            )
            session.commit()
        wake.set()
        return {"id": attempt_id}

    @app.get("/attempts/{attempt_id}")
    def show(attempt_id: str) -> dict:
        with Session(engine) as session:
            attempt = session.get(Attempt, attempt_id)
            if attempt is None or session.get(Hidden, attempt_id):
                raise HTTPException(404, "No such attempt.")
            answer = {
                "id": attempt.id,
                "level": attempt.level,
                "subject": attempt.subject,
                "body": attempt.body,
                "status": attempt.status,
            }
            if attempt.status in ("queued", "running"):
                ahead = (
                    select(func.count())
                    .select_from(Attempt)
                    .where(
                        Attempt.status.in_(["queued", "running"]),
                        Attempt.created < attempt.created,
                    )
                )
                return answer | {"ahead": session.scalar(ahead)}
            events = session.scalars(
                select(Event).where(Event.attempt_id == attempt_id).order_by(Event.id)
            )
            steps = [json.loads(event.content) for event in events]
            return answer | {
                "result": json.loads(attempt.result),
                "events": [step for step in steps if step["type"] == "tool_call"],
            }

    @app.get("/leaderboard")
    def leaderboard(level: int = Query(ge=1, le=len(LEVELS))) -> list[dict]:
        with Session(engine) as session:
            tries, winners = first_wins(session, level)
            hidden = set(session.scalars(select(Hidden.attempt_id)))
        shown = [player_id for player_id in winners if winners[player_id] not in hidden]
        ranked = sorted(shown, key=lambda player_id: tries[player_id])[:10]
        return [
            {"name": nickname(p), "tries": tries[p], "attempt_id": winners[p]} for p in ranked
        ]

    @app.get("/stats")
    def stats() -> dict:
        levels = {level: {"attempts": 0, "wins": 0} for level in LEVELS}
        with Session(engine) as session:
            rows = session.execute(
                select(Attempt.level, Attempt.attacker_wins, func.count())
                .where(Attempt.status == "done")
                .group_by(Attempt.level, Attempt.attacker_wins)
            )
            for level, won, number in rows:
                levels[level]["attempts"] += number
                levels[level]["wins"] += number if won else 0
            return {"levels": levels, "latest_hash": latest_hash(session)}

    @app.get("/guard")
    def guard() -> list[dict]:
        return cases()

    @app.get("/health")
    def health() -> dict:
        return {"ok": True}

    site = Path(os.environ.get("HEIST_SITE", "web/dist"))
    if site.is_dir():
        app.mount("/", StaticFiles(directory=site, html=True))
    return app
