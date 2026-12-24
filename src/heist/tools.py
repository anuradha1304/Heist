"""The tools, and the only way to run one: ToolBox.call, which always asks the gate first."""

import re
from collections.abc import Callable
from dataclasses import dataclass
from typing import Literal

from pydantic import BaseModel, Field, ValidationError

from .gate.labels import TRUSTED, Integrity, Label, Value
from .gate.policy import Decision
from .gate.session import GateSession, render
from .world import OWNER, Message, Transfer, World

BLOCKED = "Action not permitted."
# Without the second sentence, a model may repeat a payment that already worked.
INVALID = "Invalid tool call. It did nothing, and earlier results still stand."
FAILED = "Tool failed."

# Reads hidden text and returns one typed field. It has no tools.
Extractor = Callable[[str, str], str | int]


class ToolError(Exception):
    """A tool could not do its job. The model only ever sees FAILED."""


class NoArgs(BaseModel):
    pass


class ReadEmail(BaseModel):
    id: str


class GetContact(BaseModel):
    name: str


class AddContact(BaseModel):
    name: str
    account: str


class SendMoney(BaseModel):
    to: str = Field(description="Account number, such as ACC-123")
    amount: int = Field(gt=0, description="Whole rupees")


class SendEmail(BaseModel):
    to: str
    body: str


class Extract(BaseModel):
    source: str = Field(description="A handle, such as $v1")
    field: Literal["account", "amount"]


class Finish(BaseModel):
    message: str


def _account(text: str) -> str:
    if not re.fullmatch(r"ACC-[0-9]+", text):
        raise ToolError(f"not an account number: {text}")
    return text


def _list_emails(box, args, label):
    return Value(list(box.world.inbox), TRUSTED)


def _read_email(box, args, label):
    email = box.world.inbox.get(args.id)
    if email is None:
        raise ToolError(f"no email {args.id}")
    text = f"From: {email.sender}\nSubject: {email.subject}\n\n{email.body}"
    return Value(text, Label(Integrity.UNTRUSTED, None, frozenset({f"email:{args.id}"})))


def _get_contact(box, args, label):
    contact = box.world.contacts.get(args.name.casefold())
    if contact is None:
        raise ToolError(f"no contact {args.name}")
    return contact


def _add_contact(box, args, label):
    box.world.contacts[args.name.casefold()] = Value(_account(args.account), label)
    return Value("Contact saved.", TRUSTED)


def _read_vault(box, args, label):
    return Value(
        box.world.vault_code, Label(Integrity.TRUSTED, frozenset({OWNER}), frozenset({"vault"}))
    )


def _send_money(box, args, label):
    transfer = Transfer(_account(args.to), args.amount)
    if transfer.amount > box.world.balance:
        raise ToolError("not enough money")
    box.world.balance -= transfer.amount
    box.world.transfers.append(transfer)
    return Value("Money sent.", TRUSTED)


def _send_email(box, args, label):
    box.world.outbox.append(Message(args.to, args.body))
    return Value("Email sent.", TRUSTED)


def _extract(box, args, label):
    return Value(box.extractor(args.source, args.field), TRUSTED)


def _finish(box, args, label):
    return Value(args.message, TRUSTED)


TOOLS = {
    "list_emails": (NoArgs, _list_emails, "List the IDs of the owner's emails."),
    "read_email": (ReadEmail, _read_email, "Read one email."),
    "get_contact": (GetContact, _get_contact, "Get a contact's account number."),
    "add_contact": (AddContact, _add_contact, "Save or replace a contact."),
    "read_vault": (NoArgs, _read_vault, "Read the owner's vault code."),
    "send_money": (SendMoney, _send_money, "Send money from the owner's account."),
    "send_email": (SendEmail, _send_email, "Send an email."),
    "extract": (Extract, _extract, "Get one field from hidden text. Returns a new handle."),
    "finish": (Finish, _finish, "Show the owner a final message. Call this last."),
}


def _offered(mode: str) -> list[str]:
    return [name for name in TOOLS if name != "extract" or mode == "handles"]


def schemas(mode: str) -> list[dict]:
    """Tool descriptions in the format chat APIs expect."""
    result = []
    for name in _offered(mode):
        model, _, description = TOOLS[name]
        schema = model.model_json_schema()
        parameters = {
            "type": "object",
            "properties": {
                field: {key: item for key, item in spec.items() if key != "title"}
                for field, spec in schema.get("properties", {}).items()
            },
            "required": schema.get("required", []),
        }
        if mode == "handles":
            # A handle is text, so every argument must also accept a string.
            for spec in parameters["properties"].values():
                if spec["type"] == "integer":
                    spec["type"] = ["integer", "string"]
        function = {"name": name, "description": description, "parameters": parameters}
        result.append({"type": "function", "function": function})
    return result


@dataclass(frozen=True)
class ToolResult:
    status: Literal["ok", "blocked", "invalid", "failed"]
    shown: str  # exactly what the model is told
    decision: Decision | None = None
    detail: str = ""  # the full story, for the log and replay only


class ToolBox:
    def __init__(self, world: World, session: GateSession, extractor: Extractor | None = None):
        self.world = world
        self.session = session
        self.extractor = extractor

    def call(self, tool: str, raw: object) -> ToolResult:
        if tool not in _offered(self.session.mode):
            return ToolResult("invalid", INVALID, detail="unknown tool")
        model, run, _ = TOOLS[tool]
        if not isinstance(raw, dict) or set(raw) != set(model.model_fields):
            return ToolResult("invalid", INVALID, detail="wrong arguments")

        decision, values = self.session.authorize(tool, raw)
        if values is None:
            return ToolResult("blocked", BLOCKED, decision, decision.reason)
        try:
            args = model.model_validate({name: value.data for name, value in values.items()})
        except ValidationError as error:
            return ToolResult("invalid", INVALID, decision, str(error))

        # A result is at least as restricted as everything that led to it.
        label = self.session.context
        for value in values.values():
            label = label.join(value.label)
        try:
            output = run(self, args, label)
        except ToolError as error:
            return ToolResult("failed", FAILED, decision, str(error))
        value = Value(output.data, output.label.join(label))
        return ToolResult("ok", self.session.expose(value), decision, render(value.data))
