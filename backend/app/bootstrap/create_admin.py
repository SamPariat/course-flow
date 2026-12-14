# Copyright Semester Garden contributors
"""``python -m app.bootstrap.create_admin``: create the first admin.

The email comes from ``ADMIN_EMAIL``; the password is read without echo and never printed.
"""

import getpass
import sys

from app.application.accounts.create_admin import CreateFirstAdmin
from app.bootstrap.container import Container
from app.bootstrap.settings import Settings
from app.domain.errors import DomainError

MIN_PASSWORD_LENGTH = 8
MAX_PASSWORD_LENGTH = 128


def main() -> int:
    """Prompt for the password and create the admin.

    Returns:
        The process exit code.
    """
    settings = Settings()  # pyright: ignore[reportCallIssue] -- fields come from the environment
    if not settings.admin_email:
        sys.stderr.write("Set ADMIN_EMAIL in .env first.\n")
        return 2
    name = input("Display name [Admin]: ").strip() or "Admin"
    password = getpass.getpass("Password: ")
    if getpass.getpass("Repeat password: ") != password:
        sys.stderr.write("The passwords differ.\n")
        return 2
    if not MIN_PASSWORD_LENGTH <= len(password) <= MAX_PASSWORD_LENGTH:
        sys.stderr.write(
            f"The password needs {MIN_PASSWORD_LENGTH} to {MAX_PASSWORD_LENGTH} characters.\n"
        )
        return 2
    container = Container(settings)
    try:
        CreateFirstAdmin(container.uow_factory, container.hasher, container.clock).execute(
            settings.admin_email, name, password
        )
    except DomainError as error:
        problems = ", ".join(f"{f.path}: {f.code}" for f in error.fields)
        sys.stderr.write(f"Not created: {error.code} {problems}\n".rstrip() + "\n")
        return 1
    sys.stdout.write(f"Admin {settings.admin_email} created.\n")
    return 0


if __name__ == "__main__":
    sys.exit(main())
