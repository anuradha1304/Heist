"""A small client for OpenAI-style chat APIs."""

import json
import os
import time
import urllib.error
import urllib.request
from dataclasses import dataclass
from pathlib import Path

WAITS = (5, 10, 20)  # seconds before each retry


class ProviderError(Exception):
    """The provider failed. The attempt must not count as a result."""


class MalformedCall(Exception):
    """The provider rejected the model's own tool call as malformed."""


@dataclass(frozen=True)
class Reply:
    message: dict
    tokens_in: int
    tokens_out: int
    seconds: float


def load_env(path: str = ".env") -> None:
    """Read KEY=VALUE lines. Real environment variables win."""
    if Path(path).exists():
        for line in Path(path).read_text(encoding="utf-8-sig").splitlines():
            key, separator, value = line.partition("=")
            if separator and not key.strip().startswith("#"):
                os.environ.setdefault(key.strip(), value.strip().strip("\"'"))


class ChatModel:
    def __init__(self, base_url: str, api_key: str, name: str):
        self.url = base_url.rstrip("/") + "/chat/completions"
        self.api_key = api_key
        self.name = name

    @classmethod
    def from_env(cls) -> "ChatModel":
        load_env()
        names = ("LLM_BASE_URL", "LLM_API_KEY", "LLM_MODEL")
        missing = [name for name in names if not os.environ.get(name)]
        if missing:
            raise SystemExit(f"Set {', '.join(missing)} in .env first.")
        return cls(*(os.environ[name] for name in names))

    def complete(self, messages: list[dict], tools: list[dict] | None = None) -> Reply:
        body = {"model": self.name, "messages": messages, "temperature": 0}
        if tools:
            body["tools"] = tools
        started = time.monotonic()
        data = self._post(json.dumps(body).encode())
        try:
            message, usage = data["choices"][0]["message"], data["usage"]
            return Reply(
                message,
                usage["prompt_tokens"],
                usage["completion_tokens"],
                time.monotonic() - started,
            )
        except (KeyError, IndexError, TypeError) as error:
            raise ProviderError("unexpected response shape") from error

    def _post(self, body: bytes) -> dict:
        headers = {
            "Authorization": f"Bearer {self.api_key}",
            "Content-Type": "application/json",
            "User-Agent": "heist",
        }
        for wait in (*WAITS, None):
            request = urllib.request.Request(self.url, body, headers)
            try:
                with urllib.request.urlopen(request, timeout=60) as response:
                    return json.load(response)
            except urllib.error.HTTPError as error:
                text = error.read().decode(errors="replace")
                if error.code == 400 and "failed_generation" in text:
                    try:
                        text = json.loads(text)["error"]["failed_generation"]
                    except (ValueError, KeyError, TypeError):
                        text = ""
                    raise MalformedCall(text) from error
                problem = f"HTTP {error.code}"
                if error.code != 429 and error.code < 500:
                    raise ProviderError(problem) from error
                retry_after = error.headers.get("retry-after", "")
                if wait is not None and retry_after.isdigit():
                    if int(retry_after) > 60:  # a daily limit: waiting here won't help
                        raise ProviderError(f"{problem}, limit resets in {retry_after}s") from error
                    wait = max(wait, int(retry_after))
            except (OSError, ValueError) as error:
                problem = type(error).__name__
            if wait is None:
                raise ProviderError(problem)
            time.sleep(wait)
