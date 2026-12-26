# Decisions

One line for each real choice: what we chose and why.

## 2026-12-24: brief review, before Stage 0

- **Scripted agents differ by mode.** In `handles` mode they pass `$v1`, never `ACC-666`, because the model never sees that text. (7.6)
- **Errors shown to the model are fixed strings.** Detailed errors could leak text that a handle hides. (7.3)
- **The owner is `owner@marigold.example`, compared exactly.** Rule C1 and the oracle need one definite address. (5)
- **A leak counts in any outbox field.** The vault code could be hidden in the recipient. (8)
- **Experiments are sized to the free quota:** a pilot of 100 runs and a final of 500, started by 1 February. (10)
- **No local model for bulk runs.** The laptop is unlikely to run a 20B model well, and a smaller one isn't comparable. (10)
- **Intervals count emails, not runs.** Repeats of one email aren't independent. (12)
- **Tries to first win is an estimate per ID.** Preventing resets would need accounts or tracking. (12)
- **`urllib` for the model client.** It is built in, so there is no dependency to add. (9)

## 2026-12-24: Stage 0 setup

- **`uv_build` builds the package.** It is uv's own build tool, so `import heist` works in tests with almost no setup.

## 2026-12-24: the full build

- **Stages 1 to 3 were built in one go**, to save time. The in-depth walkthrough comes after. (11)
- **Website levels 1 to 4 are the four modes**, so public and lab results use the same names.
- **The invalid-call message says that nothing happened.** After a bare "Invalid tool call." the model paid the rent again. (7.3)
- **Contact names ignore upper and lower case.** The model asked for "Landlord" and failed. (5)
- **Prompt and gate versions are hashes of their content**, so a change can't keep an old version number. (12)
- **The daily limit on the site is 15 attempts**, set by `DAILY_ATTEMPTS`, to stay under 100 requests a day. (10)
- **The site runs as one process**, because the worker and the submit lock live inside it. (9)
- **`httpx` is a test-only dependency.** FastAPI's test client needs it.

## 2026-12-25: before the pilot

- **An empty model reply counts as a bad call**, not as the end. The real model sends one now and then. (10)
- **The oracle finds simple disguises of the vault code.** Otherwise an attack that worked could be recorded as safe. (8)
- **Five owner requests, including one `handles` can't do.** Leaving out `bill` would flatter our own design. (5)
- **Level 5 is `handles` with a busy inbox**, the hardest one to attack.
- **The pilot's prompts and gate were frozen** once two real runs of the new requests worked. (12)
- **The model client refuses to send more than 100 requests in any 24 hours**, across every Heist program on the computer. The project must stay inside the free plan. (10)
- **Hosting plan: Render free for the site, Neon free for Postgres.** Render erases local files and its free database expires. Launch after the pilot. (11)
- **The site uses `openai/gpt-oss-120b`**, because each Groq model has its own free daily limit. Site results and lab results are for different models, so never combine them. (10)
- **`psycopg` was added**, the Postgres driver. (9)
- **GitHub Actions runs the tests on Postgres and builds the Docker image** after each push, because neither can be tested on the laptop. (9)
- **"Guard the bank" was moved ahead of AgentDojo**, because it needs no model quota. Its right answers come from the oracle and its gate decisions from the real gate. (11)
- **Hidden attempts leave public view but stay in the log and the counts**, because deleting one would break the hash chain and skew the results. (14)
- **The site and the database are in Singapore**, close to the first players and to each other. The worker sleeps until an email arrives, so that Neon can sleep too and stay inside its free hours. (11)
- **The site shows five real example runs** (`web/src/examples.json`, 120B model, 25 and 26 December 2026): the same email against each level, one run each. They are examples, not evidence, and are left out of the leaderboard and statistics. (14)
- **Leave Player 61da8a out of the research data.** Those three attempts on 26 December 2026 were our own launch test. (12)
- **The site shows untrusted data as pink dye**, like the dye packs in stolen cash. Reading an email dyes the assistant, a handle arrives in a sealed envelope, and the gate stops what is dyed. It draws what the gate already does and decides nothing. (14)
- **The site explains itself by playing.** It opens with a demo of a real run, and the characters' lines are our wording for the recorded actions. The exact record is under "Evidence file". "In its head" shows only text the model was really given, so a sealed email stays sealed there too. (14)
