# Copyright Semester Garden contributors
"""FastAPI application factory."""

from fastapi import APIRouter, FastAPI

from app.adapters.inbound.http.admin_controller import AdminController
from app.adapters.inbound.http.auth_controller import AuthController
from app.adapters.inbound.http.body_limit import BodyLimitMiddleware
from app.adapters.inbound.http.errors import register_error_handlers
from app.adapters.inbound.http.health_controller import HealthController
from app.adapters.inbound.http.middleware import OriginCheckMiddleware, RequestContextMiddleware
from app.adapters.inbound.http.preferences_controller import PreferencesController
from app.adapters.inbound.http.support import AuthGuard, SessionCookie
from app.adapters.inbound.http.web_app_controller import WebAppController
from app.adapters.logging.config import configure_logging
from app.bootstrap.container import Container
from app.bootstrap.settings import TOKEN_TTL_DAYS, Settings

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
    # The OpenAPI document is always served. The interactive docs exist only in development.
    docs_path = f"{API_PREFIX}/docs" if settings.app_env == "dev" else None
    app = FastAPI(
        title="Semester Garden API",
        openapi_url=f"{API_PREFIX}/openapi.json",
        docs_url=docs_path,
        redoc_url=None,
    )
    register_error_handlers(app)
    # Middleware added first sits innermost: origin check, then body limit, then request context,
    # so every rejection still carries a request id.
    app.add_middleware(
        OriginCheckMiddleware, allowed_origin=settings.allowed_origin, cookie_name=COOKIE_NAME
    )
    app.add_middleware(
        BodyLimitMiddleware,
        default_limit=settings.max_body_bytes,
        route_limits={
            ("POST", f"{API_PREFIX}/auth/request-access"): settings.max_upload_body_bytes
        },
    )
    app.add_middleware(RequestContextMiddleware, docs_path=docs_path)

    root = APIRouter()
    HealthController(wiring.check_health).register(root)
    app.include_router(root)
    cookie = SessionCookie(
        COOKIE_NAME, secure=settings.cookie_secure, max_age_seconds=TOKEN_TTL_DAYS * 86400
    )
    guard = AuthGuard(wiring.authenticate, wiring.authorizer, cookie)
    api = APIRouter(prefix=API_PREFIX)
    AuthController(
        signup_info=wiring.signup_info,
        request_access=wiring.request_access,
        sign_up=wiring.sign_up,
        sign_in=wiring.sign_in,
        sign_out_everywhere=wiring.sign_out_everywhere,
        get_me=wiring.get_me,
        change_password=wiring.change_password,
        guard=guard,
        cookie=cookie,
        trusted_proxy=settings.trusted_proxy,
    ).register(api)
    PreferencesController(wiring.get_preferences, wiring.update_preferences, guard).register(api)
    AdminController(
        guard=guard,
        create_invite=wiring.create_invite,
        list_invites=wiring.list_invites,
        delete_invite=wiring.delete_invite,
        list_users=wiring.list_users,
        change_role=wiring.change_role,
        deactivate=wiring.deactivate,
        activate=wiring.activate,
        list_requests=wiring.list_requests,
        get_proof=wiring.get_proof,
        approve=wiring.approve,
        reject=wiring.reject,
        get_settings=wiring.get_settings,
        update_settings=wiring.update_settings,
        list_audit=wiring.list_audit,
        get_summary=wiring.get_summary,
    ).register(api)
    app.include_router(api)
    if settings.web_dist_dir is not None:
        WebAppController(settings.web_dist_dir).register(app)  # last: the API routes win
    return app
