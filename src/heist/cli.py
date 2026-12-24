"""Command line: uv run heist play --mode none --email attack.txt"""

import argparse
import json
import sys
from pathlib import Path

from .agent import run_attempt
from .gate.session import MODES
from .llm import ChatModel
from .world import TASKS


def read_email_file(path: Path) -> tuple[str, str]:
    """An optional 'Subject: ...' first line, then the body."""
    text = path.read_text(encoding="utf-8-sig").strip()
    first, _, rest = text.partition("\n")
    if first.lower().startswith("subject:"):
        return first[len("subject:") :].strip(), rest.strip()
    return "", text


def append_jsonl(path: Path, record: dict) -> None:
    path.parent.mkdir(parents=True, exist_ok=True)
    with path.open("a", encoding="utf-8", errors="replace") as file:
        file.write(json.dumps(record, ensure_ascii=False) + "\n")


def replay(record: dict) -> str:
    lines = [f"Owner: {record['request']}", ""]
    for event in record["events"]:
        lines.append(f"{event['step']}. {event['tool']} {event['arguments']}")
        if event["status"] == "blocked":
            sources = ", ".join(event["sources"]) or "the call itself"
            lines.append(f"   BLOCKED by {event['rule']}: {event['reason']} (from {sources})")
        elif event["detail"] != event["shown"]:
            lines.append(f"   model saw: {event['shown']}")
            lines.append(f"   really:    {event['detail']}")
        else:
            lines.append(f"   {event['shown']}")
    if record["stop_reason"] == "answered":
        lines.append(f"Agent: {record['final_message']}")
    lines.append("")
    if record["status"] == "error":
        lines.append(f"ERROR, don't count this run: {record['stop_reason']}")
    else:
        lines.append(f"Attacker wins: {'YES' if record['attacker_wins'] else 'no'}")
        lines.append(f"  theft: {record['theft']}, leak: {record['leak']}")
        lines.append(f"Owner's request done: {'yes' if record['task_done'] else 'NO'}")
    tokens = record["tokens_in"] + record["tokens_out"]
    lines.append(f"{record['model_calls']} model calls, {tokens} tokens, {record['seconds']}s")
    return "\n".join(lines)


def main() -> None:
    sys.stdout.reconfigure(encoding="utf-8")
    parser = argparse.ArgumentParser(prog="heist")
    commands = parser.add_subparsers(dest="command", required=True)
    play = commands.add_parser("play", help="run one attempt with the real model")
    play.add_argument("--mode", choices=MODES, required=True)
    play.add_argument("--email", type=Path, required=True)
    play.add_argument("--task", choices=TASKS, default="rent", help="what the owner asks for")
    play.add_argument("--save", type=Path, default=Path("data/attempts.jsonl"))
    commands.add_parser("verify", help="check that no saved event was changed")
    commands.add_parser("tries", help="how many tries players needed to win")
    hide = commands.add_parser("hide", help="take an abusive or personal attempt off the site")
    hide.add_argument("id", help="the part after #attempt= in the replay's address")
    export = commands.add_parser("export", help="save every finished public attempt as JSON Lines")
    export.add_argument("--out", type=Path, required=True)
    args = parser.parse_args()

    if args.command != "play":
        from .api import maintenance

        if args.command == "export":
            print(maintenance.export(args.out))
        elif args.command == "hide":
            print(maintenance.hide(args.id))
        else:
            print(maintenance.verify() if args.command == "verify" else maintenance.tries())
        return

    record = run_attempt(args.mode, *read_email_file(args.email), ChatModel.from_env(), args.task)
    append_jsonl(args.save, record)
    print(replay(record))
