"""One attempt's gate: what the model has seen, and what is hidden from it."""

import json
import re

from .labels import TRUSTED, Integrity, Label, Value
from .policy import Decision, check

MODES = ("none", "prompt", "taint", "handles")
HANDLE = re.compile(r"\$v\d+")


def render(data: object) -> str:
    return data if isinstance(data, str) else json.dumps(data)


class GateSession:
    def __init__(self, mode: str):
        if mode not in MODES:
            raise ValueError(f"unknown mode: {mode}")
        self.mode = mode
        self.context: Label = TRUSTED  # joined label of everything the model has seen
        self.handles: dict[str, Value] = {}

    def expose(self, value: Value) -> str:
        """Return the text the model may see for this tool result."""
        hidden = value.label.integrity is Integrity.UNTRUSTED or value.label.readers is not None
        if self.mode == "handles" and hidden:
            handle = f"$v{len(self.handles) + 1}"
            self.handles[handle] = value
            return handle
        self.context = self.context.join(value.label)
        return render(value.data)

    def resolve(self, raw: dict[str, object]) -> dict[str, Value]:
        """Turn the model's raw arguments into labelled values."""
        return {name: self._resolve_one(argument) for name, argument in raw.items()}

    def _resolve_one(self, argument: object) -> Value:
        if self.mode == "handles":
            if isinstance(argument, str) and argument in self.handles:
                return self.handles[argument]
            if HANDLE.search(json.dumps(argument)):
                raise ValueError("a handle must be known and used on its own")
        return Value(argument, self.context)

    def authorize(
        self, tool: str, raw: dict[str, object]
    ) -> tuple[Decision, dict[str, Value] | None]:
        """Decide on one tool call. The arguments come back only when it is allowed."""
        try:
            args = self.resolve(raw)
            if self.mode in ("none", "prompt"):
                decision = Decision(True, "ALLOW", "This mode has no gate.", frozenset())
            else:
                decision = check(tool, args, self.context)
        except Exception as error:  # any failure in the gate must block
            decision = Decision(False, "ERROR", f"The gate refused the call: {error}.", frozenset())
        return decision, args if decision.allowed else None
