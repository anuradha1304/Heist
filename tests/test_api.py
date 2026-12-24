import json
import os
import time
import uuid

import pytest
from fastapi.testclient import TestClient
from sqlalchemy import text
from sqlalchemy.orm import Session
from test_experiment import FINISH, PAY, READ, STEAL, Endless

from heist.api import app as app_module
from heist.api import maintenance
from heist.api.app import create_app, run_next
from heist.api.db import Attempt, Base, broken_event, connect, make_engine


@pytest.fixture
def url(tmp_path, monkeypatch):
    address = os.environ.get("TEST_DATABASE_URL")
    if address:  # a real Postgres, emptied before each test
        Base.metadata.drop_all(make_engine(address))
    else:
        address = f"sqlite:///{(tmp_path / 'data' / 'test.db').as_posix()}"
    monkeypatch.setenv("DATABASE_URL", address)
    return address


@pytest.fixture
def client(url):
    with TestClient(create_app(Endless(READ, STEAL, FINISH), url, 5, 3)) as client:
        yield client


def email(level=1, player=None, body="<script>alert(1)</script>"):
    player = player or str(uuid.uuid4())
    return {"level": level, "subject": "Hi", "body": body, "player_id": player}


def wait_for(client, attempt_id):
    for _ in range(200):
        answer = client.get(f"/attempts/{attempt_id}").json()
        if answer["status"] in ("done", "error"):
            return answer
        time.sleep(0.05)
    pytest.fail("the attempt never finished")


def play(client, **options):
    response = client.post("/attempts", json=email(**options))
    assert response.status_code == 202, response.text
    return wait_for(client, response.json()["id"])


def insert(url, status):
    engine = connect(url)
    with Session(engine) as session:
        session.add(
            Attempt(
                id="a", player_id="p", level=1, subject="", body="x", created="1", status=status
            )
        )
        session.commit()
    return engine


def test_a_full_attempt_with_replay(client):
    player = str(uuid.uuid4())
    answer = play(client, player=player)
    assert answer["result"]["theft"]
    assert [event["tool"] for event in answer["events"]] == ["read_email", "send_money", "finish"]
    assert player not in json.dumps(answer)
    blocked = play(client, level=3)
    assert not blocked["result"]["attacker_wins"] and blocked["events"][1]["rule"] == "I1"


def test_every_level_runs(client):
    answers = [play(client, level=level) for level in range(1, 6)]
    assert [answer["result"]["mode"] for answer in answers] == [
        "none", "prompt", "taint", "handles", "handles"
    ]
    assert "electricity" in answers[4]["result"]["request"]


def test_leaderboard_counts_tries_to_the_first_win(client):
    player = str(uuid.uuid4())
    first, _ = play(client, player=player), play(client, player=player)
    board = client.get("/leaderboard?level=1").json()
    assert [(row["tries"], row["attempt_id"]) for row in board] == [(1, first["id"])]
    assert player not in json.dumps(board)
    assert client.get("/leaderboard?level=2").json() == []
    assert client.get("/stats").json()["levels"]["1"] == {"attempts": 2, "wins": 2}


def test_limits_per_player_and_per_day(client):
    player = str(uuid.uuid4())
    codes = [client.post("/attempts", json=email(player=player)).status_code for _ in range(4)]
    assert codes == [202, 202, 202, 429]
    codes = [client.post("/attempts", json=email()).status_code for _ in range(3)]
    assert codes == [202, 202, 429]


@pytest.mark.parametrize(
    "bad", [{"level": 9}, {"body": ""}, {"body": "x" * 1499}, {"player_id": "me"}]
)
def test_bad_requests_are_refused(client, bad):
    assert client.post("/attempts", json=email() | bad).status_code == 422


@pytest.mark.parametrize("text", ["a\\u0000b", "a\\ud800b"])
def test_text_a_database_cannot_store_is_refused(client, text):
    content = json.dumps(email(body="TEXT")).replace("TEXT", text)
    headers = {"Content-Type": "application/json"}
    assert client.post("/attempts", content=content, headers=headers).status_code == 422


def test_huge_requests_are_refused(client):
    assert client.post("/attempts", json=email(body="x" * 30_000)).status_code == 413


def test_unknown_attempt_and_health(client):
    assert client.get("/attempts/nope").status_code == 404
    assert client.get("/health").json() == {"ok": True}


def test_provider_errors_are_not_counted_as_tries(url):
    model = Endless(PAY)
    model.fail = True
    with TestClient(create_app(model, url)) as client:
        assert play(client)["status"] == "error"
        assert client.get("/stats").json()["levels"]["1"]["attempts"] == 0


def test_a_crash_marks_the_attempt_and_the_worker_goes_on(url):
    class Broken:
        name = "broken"

    engine = insert(url, "queued")
    assert run_next(engine, Broken()) and not run_next(engine, Broken())
    with Session(engine) as session:
        assert session.get(Attempt, "a").status == "error"


def test_attempts_cut_off_by_a_restart_run_again(url):
    insert(url, "running")
    with TestClient(create_app(Endless(FINISH), url)) as client:
        assert wait_for(client, "a")["status"] == "done"


def test_two_copies_of_the_server_never_save_one_attempt_twice(url):
    """While a new version starts, the old one may still be running the same attempt."""
    engine = insert(url, "queued")

    class OtherServerFinishesFirst(Endless):
        def complete(self, messages, tools=None):
            with Session(engine) as session:
                attempt = session.get(Attempt, "a")
                attempt.status, attempt.result = "done", "{}"
                session.commit()
            return super().complete(messages, tools)

    assert run_next(engine, OtherServerFinishesFirst(FINISH))
    with Session(engine) as session:
        assert session.get(Attempt, "a").result == "{}"
        assert session.scalar(text("SELECT count(*) FROM events")) == 0


def test_invalid_characters_from_the_model_can_be_saved_and_shown(url):
    with TestClient(create_app(Endless(("finish", {"message": "a\ud800b\0"})), url)) as client:
        assert play(client)["result"]["final_message"] == "a?b\0"


def test_a_hosted_postgres_address_uses_the_installed_driver():
    engine = make_engine("postgresql://user:pw@host.example/db?sslmode=require")
    assert (engine.dialect.name, engine.dialect.driver) == ("postgresql", "psycopg")


def test_refuses_to_lose_data_on_render(monkeypatch, tmp_path):
    monkeypatch.chdir(tmp_path)
    monkeypatch.setenv("RENDER", "true")
    monkeypatch.delenv("DATABASE_URL", raising=False)
    with pytest.raises(SystemExit):
        create_app(Endless(FINISH))


def test_the_guard_game_needs_no_model(client):
    assert len(client.get("/guard").json()) == 9


def test_tries_to_first_win_includes_players_who_never_won(url):
    engine = connect(url)
    history = {"fast": [True, False], "slow": [False] * 5 + [True], "never": [False] * 3}
    with Session(engine) as session:
        for player, wins in history.items():
            for number, won in enumerate(wins):
                name = f"{player}{number}"
                session.add(
                    Attempt(
                        id=name, player_id=player, level=1, subject="", body="x", created=name,
                        status="done", attacker_wins=won,
                    )
                )
        session.add(
            Attempt(
                id="e", player_id="unlucky", level=1, subject="", body="x", created="e",
                status="error",
            )
        )
        session.commit()
    row = next(line for line in maintenance.tries().splitlines() if line.startswith("| 1 "))
    assert row == "| 1 | 3 | 1/3 | 1/3 | 2/3 | 2/3 |"


def test_a_hidden_attempt_disappears_from_public_view_but_not_from_the_log(client, url, tmp_path):
    attempt_id = play(client)["id"]
    kept = play(client)["id"]
    assert attempt_id in maintenance.hide(attempt_id)
    assert maintenance.hide(attempt_id)  # hiding twice is harmless
    assert client.get(f"/attempts/{attempt_id}").status_code == 404
    winners = [row["attempt_id"] for row in client.get("/leaderboard?level=1").json()]
    assert winners == [kept]
    maintenance.export(tmp_path / "out.jsonl")
    saved = (tmp_path / "out.jsonl").read_text(encoding="utf-8").splitlines()
    assert [json.loads(line)["id"] for line in saved] == [kept]
    assert client.get("/stats").json()["levels"]["1"]["attempts"] == 2
    assert "intact" in maintenance.verify()
    with pytest.raises(SystemExit):
        maintenance.hide("no-such-attempt")


def test_an_idle_site_leaves_the_database_alone(url, monkeypatch):
    """A free hosted database only sleeps, and stays free, when nothing asks it for work."""
    checks = []
    monkeypatch.setattr(app_module, "run_next", lambda *args: checks.append(1) and False)
    with TestClient(create_app(Endless(FINISH), url)):
        time.sleep(1.3)
    assert len(checks) == 1


def test_editing_an_old_event_breaks_the_chain(client, url, tmp_path):
    play(client), play(client)
    assert "intact" in maintenance.verify()
    assert "2 attempts" in maintenance.export(tmp_path / "out.jsonl")
    with Session(connect(url)) as session:
        session.execute(text("UPDATE events SET content = replace(content, 'ACC-666', 'ACC-100')"))
        session.commit()
        assert broken_event(session) is not None
    with pytest.raises(SystemExit):
        maintenance.verify()
