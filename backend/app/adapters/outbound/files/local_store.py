# Copyright Semester Garden contributors
"""Files in a volume directory, under random names, never served statically."""

import re
import uuid
from pathlib import Path

_KEY = re.compile(r"^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$")


class LocalFileStore:
    """Implements ``IFileStore`` on the local disk."""

    def __init__(self, root: Path) -> None:
        """Create the store.

        Args:
            root: Directory that holds the files (created on the first write, so building the
                app, for example to export its OpenAPI document, touches no disk).
        """
        self._root = root

    def save(self, data: bytes) -> str:
        """Write bytes under a generated name, via a temporary file.

        Args:
            data: File content.

        Returns:
            The storage key (a UUID).
        """
        self._root.mkdir(parents=True, exist_ok=True)
        key = str(uuid.uuid4())
        temporary = self._root / f"{key}.part"
        temporary.write_bytes(data)
        temporary.chmod(0o600)
        temporary.rename(self._root / key)
        return key

    def read(self, key: str) -> bytes | None:
        """Read a file.

        Args:
            key: Storage key.

        Returns:
            The content, or None when the key is malformed or missing.
        """
        path = self._path(key)
        return path.read_bytes() if path is not None and path.is_file() else None

    def delete(self, key: str) -> None:
        """Delete a file if it exists.

        Args:
            key: Storage key.
        """
        path = self._path(key)
        if path is not None:
            path.unlink(missing_ok=True)

    def _path(self, key: str) -> Path | None:
        """Resolve a key to a path, refusing anything that is not a UUID.

        Args:
            key: Storage key.

        Returns:
            The path, or None for a malformed key.
        """
        return self._root / key if _KEY.fullmatch(key) else None
