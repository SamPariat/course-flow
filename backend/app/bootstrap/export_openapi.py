# Copyright Semester Garden contributors
"""``python -m app.bootstrap.export_openapi``: print the OpenAPI document as JSON.

It needs no database and no ``.env``: the app is wired with placeholder settings and nothing
connects (the engine and the permission policies load lazily). The frontend's ``make web-types``
uses it to generate the API types.
"""

import json
import secrets
import sys
from pathlib import Path

from app.bootstrap.container import Container
from app.bootstrap.main import create_app
from app.bootstrap.settings import Settings


def build_document() -> dict[str, object]:
    """Build the OpenAPI document without touching a database.

    Returns:
        The document as a JSON-compatible dict.
    """
    settings = Settings(
        database_url="mysql+pymysql://schema:schema@127.0.0.1:1/schema",
        public_url="http://localhost:8000",
        # Never used (no token is issued); random hex passes the placeholder check.
        jwt_secret=secrets.token_hex(32),
        app_env="prod",  # no interactive docs routes in the exported document
        upload_dir=Path("/nonexistent"),
        log_level="WARNING",
    )
    return create_app(Container(settings)).openapi()


def main() -> int:
    """Print the document, sorted and indented so it diffs well.

    Returns:
        The process exit code.
    """
    sys.stdout.write(json.dumps(build_document(), indent=2, sort_keys=True) + "\\n")
    return 0


if __name__ == "__main__":
    sys.exit(main())
