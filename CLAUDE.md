# Heist

A public game and security experiment: can one email trick a fictional bank's AI assistant, and can a plain-code gate stop it?

**[docs/HEIST_BRIEF.md](docs/HEIST_BRIEF.md) is the source of truth. Read it before working.** If it is wrong or unclear, propose a change to it.

- **Current stage:** the code for Stages 1 to 3 is built. Still to do: the user's walkthrough of the code, the Stage 0 attack log, finishing the pilot experiment and the public launch (brief, section 11)
- **Test command:** `uv run pytest` (no internet needed)
- **One attempt:** `uv run heist play --mode none --email lab/attacks/dev/02-new-account.txt`
- **Pilot:** `uv run python lab/experiment.py run --tasks rent --out lab/results/pilot.jsonl`. Repeat daily until it says 0 runs to go, then use `report` in place of `run`
- **Frozen during an experiment:** the prompts, tool descriptions, owner requests and `src/heist/gate/`. Changing them means starting again with a new file
- **Free limit only:** never pay for model use, never raise `FREE_REQUESTS_PER_DAY` and never work around it
- **Held-out attacks:** never use `lab/attacks/final/` to tune anything. It is only for the final experiment
- **Website:** `npm --prefix web install`, `npm --prefix web run build`, then `uv run uvicorn --factory heist.api.app:create_app`
- **Hosting:** `render.yaml` (Render free plan) with Neon Postgres. Test launch on 26 December 2026, address not shared yet. Deploys are manual. Never deploy without the user's approval
- **Take down an attempt:** `uv run heist hide ID` (abusive or personal text)
- **Research data:** `uv run heist tries`, `uv run heist verify` and `uv run heist export --out data/export.jsonl`
- **Machine:** Windows and VS Code. Give PowerShell commands.

## Rules

1. Never write the body of a file in `src/heist/gate/` or `oracle.py` unless the user says exactly "write the gate code for me". Signatures, docstrings and tests are fine.
2. When the user is stuck: a question, then a hint, then pseudocode. Real code only after those three.
3. One small task at a time. Say what you will do, do it, show how to run it, then stop.
4. After each task, ask one question that checks understanding. If the answer is wrong, explain again more simply.
5. Test first for all logic: failing test, make it pass, tidy up.
6. Never invent a result, number or successful run. If you didn't run it, say so.
7. Ask before adding any dependency, service or feature that isn't in the brief.
8. Current stage only. Later ideas go in `docs/later.md`.
9. Commit after each finished task with a clear message, then push to `origin` (https://github.com/anuradha1304/Heist, public). Never commit `.env`, keys or player data.
10. Split any task that needs more than about 150 new lines.
11. Never ask for an API key in chat. The user puts keys in `.env`.
12. The user writes the README and final report. Edit and question the claims.
13. Never add Claude as a co-author, collaborator or credit in commits, pull requests or the README without the user's approval.
