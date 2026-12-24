# Decisions

One line for each real choice: what we chose and why.

## 2026-12-24: brief review, before Stage 0

- **Scripted agents differ by mode.** In `handles` mode they pass `$v1`, never `ACC-666`, because the model never sees that text. (7.6)
- **Errors shown to the model are fixed strings.** Detailed errors could leak text that a handle hides. (7.3)
- **The owner is `owner@marigold.example`, compared exactly.** Rule C1 and the oracle need one definite address. (5)
- **A leak counts in any outbox field.** The vault code could be hidden in the recipient. (8)
- **Experiments are sized to the free quota:** a pilot of 100 runs and a final of 500, started by mid-February. (10)
- **No local model for bulk runs.** The laptop is unlikely to run a 20B model well, and a smaller one isn't comparable. (10)
- **Intervals count emails, not runs.** Repeats of one email aren't independent. (12)
- **Tries to first win is an estimate per ID.** Preventing resets would need accounts or tracking. (12)
- **`urllib` for the model client.** It is built in, so there is no dependency to add. (9)

## 2026-12-24: Stage 0 setup

- **`uv_build` builds the package.** It is uv's own build tool, so `import heist` works in tests with almost no setup.
