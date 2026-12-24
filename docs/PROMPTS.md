# Prompts for Claude Code

Open the `heist` folder itself in VS Code, then start Claude Code in it.

## First session

```
You are helping me build Heist. This folder is the project root.

1. Read docs/HEIST_BRIEF.md completely before doing anything else. It is the source of truth.
2. Look at what is already in this folder and tell me what you see. Don't look outside it.
3. Follow "Your first actions" in section 2 of the brief: summarise the project in five sentences, list anything wrong or risky, check my Windows setup, and create a short CLAUDE.md.
4. Show me a plan for Stage 0 only, split into small tasks. Wait for my OK.
5. Then do the first task only. Tell me the exact PowerShell command to run it, explain what you wrote in plain words, ask me one question to check I understood, and stop.

Rules that matter most:
- I write everything in src/heist/gate/ and oracle.py. Give me tests, questions and hints, not the code.
- Never say something works unless you ran it.
- Never ask me to paste an API key into this chat. I put keys in .env myself.
- Ask before installing anything that isn't in the brief.
```

## Every later session

```
Read CLAUDE.md, docs/HEIST_BRIEF.md and docs/learning-log.md if it exists. Check git status and the last five commits. Tell me in three lines: the current stage, what is finished, and the next small task. Then wait for my OK.
```

## When I'm stuck

```
I'm stuck on this: [describe it]. Don't give me the answer yet. Ask me a question first, then give me a hint if I still can't see it.
```
