# Copyright Semester Garden contributors
"""FastAPI application factory."""

from fastapi import APIRouter, FastAPI

from app.adapters.inbound.http.errors import register_error_handlers
from app.adapters.inbound.http.health_controller import HealthController
from app.adapters.inbound.http.middleware import OriginCheckMiddleware, RequestContextMiddleware
from app.adapters.logging.config import configure_logging
from app.bootstrap.container import Container
from app.bootstrap.settings import Settings

COOKIE_NAME = "sg_session"
API_PREFIX = "/api/v1"


def create_app(container: Container | None = None) -> FastAPI:
    """Build the application.

    Args:
        container: Pre-built container, for tests. Settings come from the environment otherwise.

    Returns:
        The configured FastAPI app.
    """
    wiring = container or Container(Settings())  # pyright: ignore[reportCallIssue] -- fields come from the environment
    settings = wiring.settings
    configure_logging(settings.log_level, dev=settings.app_env == "dev")
    app = FastAPI(title="Semester Garden API", docs_url=None, redoc_url=None)
    register_error_handlers(app)
    # Added first so it sits inside the request-context middleware and its rejections get an id.
    app.add_middleware(
        OriginCheckMiddleware, allowed_origin=settings.allowed_origin, cookie_name=COOKIE_NAME
    )
    app.add_middleware(RequestContextMiddleware)

    root = APIRouter()
    HealthController(wiring.check_health).register(root)
    app.include_router(root)
    api = APIRouter(prefix=API_PREFIX)
    app.include_router(api)
    return app
