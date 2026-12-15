# Copyright Semester Garden contributors
"""Composition root: the only place that wires concrete classes to ports."""

from sqlalchemy import Engine

from app.adapters.outbound.auth.casbin_authorizer import CasbinAuthorizer
from app.adapters.outbound.auth.passwords import Argon2PasswordHasher
from app.adapters.outbound.auth.tokens import JwtTokenService
from app.adapters.outbound.clock.system_clock import SystemClock
from app.adapters.outbound.files.local_store import LocalFileStore
from app.adapters.outbound.persistence.database import SqlHealthProbe, build_engine
from app.adapters.outbound.persistence.uow import SqlUnitOfWork
from app.adapters.outbound.qr.segno_renderer import SegnoQrRenderer
from app.application.accounts.authenticate import AuthenticateUser, GetCurrentUser
from app.application.accounts.preferences import GetPreferences, UpdatePreferences
from app.application.accounts.sessions import ChangePassword, SignOutEverywhere
from app.application.accounts.sign_in import SignIn
from app.application.accounts.sign_up import RequestAccess, SignUpWithInvite
from app.application.accounts.signup_info import GetSignupInfo, PaymentViewBuilder
from app.application.accounts.throttle import AttemptThrottle
from app.application.admin.access_requests import (
    ApproveAccessRequest,
    GetProofImage,
    ListAccessRequests,
    RejectAccessRequest,
)
from app.application.admin.invites import CreateInvite, DeleteInvite, ListInvites
from app.application.admin.settings_audit import (
    GetPaymentSettings,
    ListAudit,
    UpdatePaymentSettings,
)
from app.application.admin.summary import GetAdminSummary
from app.application.admin.users import ActivateUser, ChangeUserRole, DeactivateUser, ListUsers
from app.application.ports.services import IClock
from app.application.ports.unit_of_work import IUnitOfWork
from app.application.system.check_health import CheckHealth
from app.bootstrap.settings import TOKEN_TTL_DAYS, Settings


class Container:
    """Builds and holds the objects the API process needs."""

    def __init__(
        self, settings: Settings, engine: Engine | None = None, clock: IClock | None = None
    ) -> None:
        """Wire the object graph.

        Args:
            settings: Validated settings.
            engine: Optional engine, for tests that share one.
            clock: Optional clock, for tests with a fake one.
        """
        self.settings = settings
        self.engine = engine or build_engine(settings.database_url)
        self.clock: IClock = clock or SystemClock()
        self.check_health = CheckHealth(SqlHealthProbe(self.engine))

        hasher = Argon2PasswordHasher()
        files = LocalFileStore(settings.upload_dir)
        self.authorizer = CasbinAuthorizer(self.engine)
        self.tokens = JwtTokenService(settings.jwt_secret, TOKEN_TTL_DAYS, self.clock)
        throttle = AttemptThrottle()
        builder = PaymentViewBuilder(SegnoQrRenderer())

        def uow_factory() -> IUnitOfWork:
            """Open a unit of work on the shared engine."""
            return SqlUnitOfWork(self.engine)

        self.authenticate = AuthenticateUser(uow_factory, self.tokens)
        self.get_me = GetCurrentUser(uow_factory, self.authorizer)
        self.signup_info = GetSignupInfo(uow_factory, builder)
        self.request_access = RequestAccess(uow_factory, hasher, files, self.clock)
        self.sign_up = SignUpWithInvite(
            uow_factory=uow_factory,
            hasher=hasher,
            tokens=self.tokens,
            authorizer=self.authorizer,
            clock=self.clock,
            throttle=throttle,
        )
        self.sign_in = SignIn(
            uow_factory=uow_factory,
            hasher=hasher,
            tokens=self.tokens,
            authorizer=self.authorizer,
            clock=self.clock,
            throttle=throttle,
        )
        self.sign_out_everywhere = SignOutEverywhere(uow_factory)
        self.change_password = ChangePassword(
            uow_factory, hasher, self.tokens, self.clock, throttle
        )
        self.get_preferences = GetPreferences(uow_factory)
        self.update_preferences = UpdatePreferences(uow_factory)

        self.create_invite = CreateInvite(uow_factory, self.clock)
        self.list_invites = ListInvites(uow_factory)
        self.delete_invite = DeleteInvite(uow_factory, self.clock)
        self.list_users = ListUsers(uow_factory)
        self.change_role = ChangeUserRole(uow_factory, self.authorizer, self.clock)
        self.deactivate = DeactivateUser(uow_factory, self.clock)
        self.activate = ActivateUser(uow_factory, self.clock)
        self.list_requests = ListAccessRequests(uow_factory)
        self.get_proof = GetProofImage(uow_factory, files)
        self.approve = ApproveAccessRequest(uow_factory, self.authorizer, files, self.clock)
        self.reject = RejectAccessRequest(uow_factory, self.authorizer, files, self.clock)
        self.get_settings = GetPaymentSettings(uow_factory, builder)
        self.update_settings = UpdatePaymentSettings(uow_factory, builder, self.clock)
        self.list_audit = ListAudit(uow_factory)
        self.get_summary = GetAdminSummary(uow_factory, self.authorizer)
        self.uow_factory = uow_factory
        self.hasher = hasher
