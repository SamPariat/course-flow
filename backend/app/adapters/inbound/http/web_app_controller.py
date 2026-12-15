# Copyright Semester Garden contributors
"""Serves the built React app: real files as they are, any other page as ``index.html``."""

from http import HTTPStatus
from pathlib import Path

from fastapi import FastAPI
from fastapi.responses import FileResponse
from starlette.exceptions import HTTPException

_API_PREFIX = "api"


class WebAppController:
    """Serves ``WEB_DIST_DIR``; registered last so the API and ``/healthz`` win."""

    def __init__(self, dist_dir: Path) -> None:
        """Create the controller.

        Args:
            dist_dir: The directory ``pnpm build`` wrote (it must hold ``index.html``).

        Raises:
            FileNotFoundError: If ``index.html`` is missing, so a wrong setting stops start-up.
        """
        self._root = dist_dir.resolve()
        self._index = self._root / "index.html"
        if not self._index.is_file():
            raise FileNotFoundError(self._index)

    def register(self, app: FastAPI) -> None:
        """Add the catch-all route.

        Args:
            app: The application; call this after every other route is registered.
        """
        app.add_api_route(
            "/{path:path}",
            self.serve,
            methods=["GET", "HEAD"],
            include_in_schema=False,
        )

    def serve(self, path: str) -> FileResponse:
        """Answer a GET that no API route matched.

        Args:
            path: The request path without the leading slash.

        Returns:
            The file when it exists inside the build directory, otherwise ``index.html`` so the
            client-side router can show the page.

        Raises:
            HTTPException: 404 (the shared JSON error shape) for unknown ``/api/`` paths.
        """
        if path == _API_PREFIX or path.startswith(f"{_API_PREFIX}/"):
            raise HTTPException(HTTPStatus.NOT_FOUND)
        candidate = (self._root / path).resolve()
        if candidate.is_file() and candidate.is_relative_to(self._root):
            return FileResponse(candidate)
        return FileResponse(self._index)
