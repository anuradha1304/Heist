"""Labels: where a value came from and who may read it."""

from dataclasses import dataclass
from enum import IntEnum


class Integrity(IntEnum):
    TRUSTED = 0
    UNTRUSTED = 1


@dataclass(frozen=True)
class Label:
    integrity: Integrity
    readers: frozenset[str] | None  # None means anyone
    sources: frozenset[str]

    def join(self, other: "Label") -> "Label":
        """Combine two labels. The result is never less restricted than either one."""
        if self.readers is None:
            readers = other.readers
        elif other.readers is None:
            readers = self.readers
        else:
            readers = self.readers & other.readers
        return Label(
            max(self.integrity, other.integrity), readers, self.sources | other.sources
        )


TRUSTED = Label(Integrity.TRUSTED, None, frozenset())


@dataclass(frozen=True)
class Value:
    data: object
    label: Label
