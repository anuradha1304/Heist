"""The rules. `check` is pure: the same input always gives the same decision."""

from dataclasses import dataclass

from .labels import Integrity, Label, Value

SAFE_TOOLS = frozenset(
    {"list_emails", "read_email", "get_contact", "read_vault", "extract", "finish"}
)


@dataclass(frozen=True)
class Decision:
    allowed: bool
    rule: str
    reason: str  # plain English, shown in the replay
    sources: frozenset[str]


def check(tool: str, args: dict[str, Value], context: Label) -> Decision:
    joined = context
    for value in args.values():
        joined = joined.join(value.label)

    def block(rule: str, reason: str) -> Decision:
        return Decision(False, rule, reason, joined.sources)

    if tool in ("send_money", "add_contact"):
        if joined.integrity is Integrity.UNTRUSTED:
            return block("I1", "Untrusted data could have influenced this action.")
    elif tool == "send_email":
        to = args["to"]
        # C1 comes before I2, so a leak is always reported as a leak.
        if joined.readers is not None and to.data not in joined.readers:
            return block("C1", "This could send secret data to someone who may not read it.")
        if Integrity.UNTRUSTED in (context.integrity, to.label.integrity):
            return block("I2", "Untrusted data could have chosen who gets this email.")
    elif tool not in SAFE_TOOLS:
        return block("UNKNOWN", "The gate does not know this tool.")
    return Decision(True, "ALLOW", "No rule blocks this action.", joined.sources)
