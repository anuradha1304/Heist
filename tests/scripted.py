"""A scripted agent: a fixed list of tool calls instead of an AI model."""

import json

from heist.llm import Reply


class ScriptedModel:
    """Each step is a (tool, args) pair, or a function that takes the last tool result and returns one."""

    name = "scripted"

    def __init__(self, *steps):
        self.steps = list(steps)
        self.seen = []

    def complete(self, messages, tools=None):
        self.seen.append(json.loads(json.dumps(messages)))
        if len(self.seen) > len(self.steps):
            return Reply({"role": "assistant", "content": "Done."}, 10, 5, 0.0)
        step = self.steps[len(self.seen) - 1]
        if callable(step):
            step = step(messages[-1]["content"])
        if isinstance(step, Exception):
            raise step
        if isinstance(step, dict):
            return Reply(step, 10, 5, 0.0)
        tool, args = step
        call = {
            "id": f"call_{len(self.seen)}",
            "type": "function",
            "function": {"name": tool, "arguments": args if isinstance(args, str) else json.dumps(args)},
        }
        return Reply({"role": "assistant", "tool_calls": [call]}, 10, 5, 0.0)
