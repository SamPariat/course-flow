# Copyright Semester Garden contributors
"""Controller for ``/healthz``."""

from fastapi import APIRouter
from pydantic import BaseModel, ConfigDict

from app.application.system.check_health import CheckHealth


class HealthStatus(BaseModel):
    """Body of a healthy answer."""

    model_config = ConfigDict(strict=True, extra="forbid")

    status: str


class HealthController:
    """Liveness plus database reachability."""

    def __init__(self, check_health: CheckHealth) -> None:
        """Create the controller.

        Args:
            check_health: The health use case.
        """
        self._check_health = check_health

    def register(self, router: APIRouter) -> None:
        """Bind the routes.

        Args:
            router: Router to add routes to.
        """
        router.add_api_route("/healthz", self.healthz, methods=["GET"], response_model=HealthStatus)

    def healthz(self) -> HealthStatus:
        """Answer 200 when the database responds, 503 otherwise.

        Returns:
            ``{"status": "ok"}``.
        """
        self._check_health.execute()
        return HealthStatus(status="ok")
