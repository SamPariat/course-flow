# Copyright Semester Garden contributors
"""Use cases against in-memory fakes."""

from datetime import timedelta

import pytest

from app.application.accounts.authenticate import AuthenticateUser
from app.application.accounts.create_admin import CreateFirstAdmin
from app.application.accounts.sessions import ChangePassword
from app.application.accounts.sign_in import SignIn
from app.application.accounts.sign_up import (
    RequestAccess,
    RequestAccessCommand,
    SignUpCommand,
    SignUpWithInvite,
)
from app.application.accounts.signup_info import PaymentViewBuilder
from app.application.accounts.throttle import AttemptThrottle
from app.application.admin.invites import CreateInvite
from app.application.admin.settings_audit import UpdatePaymentSettings
from app.application.admin.summary import GetAdminSummary
from app.application.admin.users import ChangeUserRole, DeactivateUser
from app.domain.accounts.errors import (
    AccountDeactivatedError,
    AccountPendingError,
    AccountRejectedError,
    AdminExistsError,
    CannotDeactivateSelfError,
    CurrentPasswordIncorrectError,
    EmailTakenError,
    InvalidCredentialsError,
    InviteInvalidError,
    LastAdminError,
    LoginRateLimitedError,
    NotSignedInError,
    SignupClosedError,
    TooManyRequestsError,
)
from app.domain.accounts.models import AccountStatus, PaymentSettings, Role, SignupMode
from app.domain.errors import DomainError, ValidationFailedError
from tests.support import FakeClock
from tests.unit.fakes import FakeAuthorizer, FakeFiles, FakeHasher, FakeStore, FakeTokens

IP = bytes([10, 0, 0, 1])


class FakeQr:
    """QR renderer that returns the payload."""

    def svg(self, payload: str) -> str:
        """Return the payload as the "svg"."""
        return f"<svg>{payload}</svg>"


class World:
    """A store, clock and the collaborators every test needs."""

    def __init__(self) -> None:
        """Build the fakes."""
        self.store = FakeStore()
        self.clock = FakeClock()
        self.hasher = FakeHasher()
        self.tokens = FakeTokens()
        self.authorizer = FakeAuthorizer(self.store)
        self.throttle = AttemptThrottle()

    def user(
        self, email: str, status: AccountStatus = AccountStatus.ACTIVE, role: Role = Role.STUDENT
    ) -> int:
        """Create a user with password "correct horse"."""
        user = self.store.users.add(email, "Name", "hashed:correct horse", status, self.clock.now())
        self.store.roles.set(user.id, role)
        return user.id

    def sign_in(self) -> SignIn:
        """Build the sign-in use case."""
        return SignIn(
            uow_factory=self.store.open,
            hasher=self.hasher,
            tokens=self.tokens,
            authorizer=self.authorizer,
            clock=self.clock,
            throttle=self.throttle,
        )

    def sign_up(self) -> SignUpWithInvite:
        """Build the invite sign-up use case."""
        return SignUpWithInvite(
            uow_factory=self.store.open,
            hasher=self.hasher,
            tokens=self.tokens,
            authorizer=self.authorizer,
            clock=self.clock,
            throttle=self.throttle,
        )


@pytest.fixture
def world() -> World:
    """Fresh fakes."""
    return World()


def test_sign_in_succeeds_and_issues_a_token(world: World) -> None:
    """A correct password for an active account starts a session."""
    uid = world.user("a@example.org")
    result = world.sign_in().execute("A@Example.org ", "correct horse", IP)
    assert result.user.id == uid
    assert result.token == f"{uid}.0"


def test_unknown_email_and_wrong_password_look_the_same_and_cost_the_same(world: World) -> None:
    """Same error either way, and the hash is verified even when the email is unknown."""
    world.user("a@example.org")
    sign_in = world.sign_in()
    world.hasher.verify_calls = 0
    with pytest.raises(InvalidCredentialsError):
        sign_in.execute("a@example.org", "wrong password", IP)
    with pytest.raises(InvalidCredentialsError):
        sign_in.execute("nobody@example.org", "wrong password", IP)
    assert world.hasher.verify_calls == 2


@pytest.mark.parametrize(
    ("status", "error"),
    [
        (AccountStatus.PENDING, AccountPendingError),
        (AccountStatus.REJECTED, AccountRejectedError),
        (AccountStatus.DEACTIVATED, AccountDeactivatedError),
    ],
)
def test_status_is_revealed_only_after_the_right_password(
    world: World, status: AccountStatus, error: type[DomainError]
) -> None:
    """Pending, rejected and deactivated accounts get their code only with the password."""
    world.user("a@example.org", status)
    with pytest.raises(InvalidCredentialsError):
        world.sign_in().execute("a@example.org", "wrong password", IP)
    with pytest.raises(error):
        world.sign_in().execute("a@example.org", "correct horse", IP)


def test_sixth_failure_in_fifteen_minutes_is_throttled_then_recovers(world: World) -> None:
    """Five failures per email and address per window; the window then slides."""
    world.user("a@example.org")
    sign_in = world.sign_in()
    for _ in range(5):
        with pytest.raises(InvalidCredentialsError):
            sign_in.execute("a@example.org", "wrong password", IP)
    with pytest.raises(LoginRateLimitedError) as caught:
        sign_in.execute("a@example.org", "correct horse", IP)
    assert caught.value.retry_after_seconds == 900
    world.clock.advance(timedelta(minutes=16))
    assert sign_in.execute("a@example.org", "correct horse", IP).user.email == "a@example.org"


def test_strangers_cannot_lock_the_owner_out_from_another_address(world: World) -> None:
    """Failures from one address do not block the same email from another address."""
    world.user("a@example.org")
    sign_in = world.sign_in()
    attacker = bytes([10, 9, 9, 9])
    for _ in range(5):
        with pytest.raises(InvalidCredentialsError):
            sign_in.execute("a@example.org", "wrong password", attacker)
    with pytest.raises(LoginRateLimitedError):
        sign_in.execute("a@example.org", "correct horse", attacker)
    assert sign_in.execute("a@example.org", "correct horse", IP).user.email == "a@example.org"


def test_email_ceiling_across_many_addresses_still_triggers(world: World) -> None:
    """Fifty failures from different addresses are a brute force, whatever address comes next."""
    world.user("a@example.org")
    sign_in = world.sign_in()
    for n in range(25):
        address = bytes([10, 1, 0, n])
        for _ in range(2):  # 25 addresses x 2 failures = 50, each far below its own limit
            with pytest.raises(InvalidCredentialsError):
                sign_in.execute("a@example.org", "wrong password", address)
    with pytest.raises(LoginRateLimitedError):
        sign_in.execute("a@example.org", "correct horse", IP)


def test_twenty_failures_from_one_address_are_throttled(world: World) -> None:
    """The per-address limit applies across different emails."""
    sign_in = world.sign_in()
    for n in range(20):
        with pytest.raises(InvalidCredentialsError):
            sign_in.execute(f"u{n}@example.org", "wrong password", IP)
    with pytest.raises(LoginRateLimitedError):
        sign_in.execute("other@example.org", "wrong password", IP)


def test_authenticate_checks_version_and_status_every_time(world: World) -> None:
    """A bumped version or a deactivated account invalidates the token at once."""
    uid = world.user("a@example.org")
    authenticate = AuthenticateUser(world.store.open, world.tokens)
    assert authenticate.execute(f"{uid}.0").id == uid
    world.store.users.bump_token_version(uid)
    with pytest.raises(NotSignedInError):
        authenticate.execute(f"{uid}.0")
    token = f"{uid}.1"
    assert authenticate.execute(token).id == uid
    world.store.users.set_status(uid, AccountStatus.DEACTIVATED, None, uid, world.clock.now())
    with pytest.raises(NotSignedInError):
        authenticate.execute(token)
    with pytest.raises(NotSignedInError):
        authenticate.execute(None)


def test_invite_signup_creates_an_active_user_with_the_invite_role_once(world: World) -> None:
    """The code works once, grants its role, and is stored only as a hash."""
    admin = world.user("admin@example.org", role=Role.ADMIN)
    created = CreateInvite(world.store.open, world.clock).execute(admin, Role.EDITOR, 7)
    assert created.code not in world.store.invites.rows
    command = SignUpCommand(created.code, "New@Example.org", " New ", "long enough pw", IP)
    result = world.sign_up().execute(command)
    assert result.user.role == Role.EDITOR
    assert world.store.users.get_by_email("new@example.org") is not None
    assert world.authorizer.reloads == 1
    with pytest.raises(InviteInvalidError):
        world.sign_up().execute(
            SignUpCommand(created.code, "x@example.org", "X", "long enough pw", IP)
        )


def test_invite_signup_refuses_expired_unknown_and_taken_email(world: World) -> None:
    """Expiry, unknown codes and registered emails are refused."""
    admin = world.user("admin@example.org", role=Role.ADMIN)
    created = CreateInvite(world.store.open, world.clock).execute(admin, Role.STUDENT, 1)
    with pytest.raises(EmailTakenError):
        world.sign_up().execute(
            SignUpCommand(created.code, "admin@example.org", "X", "long enough pw", IP)
        )
    with pytest.raises(InviteInvalidError):
        world.sign_up().execute(
            SignUpCommand("not-a-code", "x@example.org", "X", "long enough pw", IP)
        )
    world.clock.advance(timedelta(days=2))
    with pytest.raises(InviteInvalidError):
        world.sign_up().execute(
            SignUpCommand(created.code, "x@example.org", "X", "long enough pw", IP)
        )


def test_last_admin_cannot_be_demoted_or_deactivated(world: World) -> None:
    """The last active admin is protected, and nobody can deactivate themselves."""
    first = world.user("a@example.org", role=Role.ADMIN)
    change = ChangeUserRole(world.store.open, world.authorizer, world.clock)
    with pytest.raises(LastAdminError):
        change.execute(first, first, Role.STUDENT)
    deactivate = DeactivateUser(world.store.open, world.clock)
    with pytest.raises(CannotDeactivateSelfError):
        deactivate.execute(first, first, None)
    second = world.user("b@example.org", role=Role.ADMIN)
    change.execute(first, second, Role.EDITOR)
    assert world.store.roles.get(second) == Role.EDITOR
    assert world.authorizer.reloads == 1
    with pytest.raises(LastAdminError):
        change.execute(first, first, Role.STUDENT)


def test_deactivation_bumps_the_token_version(world: World) -> None:
    """Deactivating signs the user out at once."""
    admin = world.user("a@example.org", role=Role.ADMIN)
    student = world.user("s@example.org")
    DeactivateUser(world.store.open, world.clock).execute(admin, student, "left the course")
    user = world.store.users.rows[student]
    assert (user.status, user.token_version) == (AccountStatus.DEACTIVATED, 1)


def test_change_password_needs_the_current_password_and_revokes_old_tokens(world: World) -> None:
    """A wrong current password counts as a failure; success bumps the version."""
    uid = world.user("a@example.org")
    change = ChangePassword(
        world.store.open, world.hasher, world.tokens, world.clock, world.throttle
    )
    with pytest.raises(CurrentPasswordIncorrectError):
        change.execute(uid, "nope", "new password 1", IP)
    token = change.execute(uid, "correct horse", "new password 1", IP)
    assert token == f"{uid}.1"
    assert world.store.users.rows[uid].password_hash == "hashed:new password 1"


def test_payment_settings_rules(world: World) -> None:
    """A UPI ID is needed for request modes, and with a payee; the link and QR follow."""
    admin = world.user("a@example.org", role=Role.ADMIN)
    update = UpdatePaymentSettings(world.store.open, PaymentViewBuilder(FakeQr()), world.clock)
    with pytest.raises(ValidationFailedError) as caught:
        update.execute(admin, PaymentSettings(None, None, None, None, SignupMode.BOTH))
    assert [f.code for f in caught.value.fields] == ["required_for_signup_mode"]
    with pytest.raises(ValidationFailedError):
        update.execute(admin, PaymentSettings("bad upi", "Shop", None, None, SignupMode.BOTH))
    with pytest.raises(ValidationFailedError):
        update.execute(admin, PaymentSettings("shop@okbank", None, None, None, SignupMode.BOTH))
    view = update.execute(
        admin, PaymentSettings("shop@okbank", "Fern & Co", None, None, SignupMode.BOTH)
    )
    assert view.upi_link == "upi://pay?pa=shop%40okbank&pn=Fern%20%26%20Co&cu=INR"
    assert world.store.audit.rows[0].entity == "app_settings"


def test_first_admin_is_created_once(world: World) -> None:
    """The command refuses a second admin."""
    create = CreateFirstAdmin(world.store.open, world.hasher, world.clock)
    uid = create.execute("Boss@Example.org", "Boss", "long enough pw")
    assert world.store.roles.get(uid) == Role.ADMIN
    with pytest.raises(AdminExistsError):
        create.execute("other@example.org", "Other", "long enough pw")


@pytest.mark.parametrize(
    ("name", "password", "bad_fields"),
    [
        ("Bo\u200bss", "long enough pw", ["display_name"]),
        ("Boss", " " * 12, ["password"]),
        ("\n", " " * 12, ["display_name", "password"]),
    ],
)
def test_first_admin_needs_a_printable_name_and_a_real_password(
    world: World, name: str, password: str, bad_fields: list[str]
) -> None:
    """The command applies the same name and password rules as the API."""
    create = CreateFirstAdmin(world.store.open, world.hasher, world.clock)
    with pytest.raises(ValidationFailedError) as caught:
        create.execute("boss@example.org", name, password)
    assert [f.path for f in caught.value.fields] == bad_fields
    assert world.store.users.rows == {}


def _access_command(email: str = "new@example.org", website: str = "") -> RequestAccessCommand:
    """Build a request-access command."""
    return RequestAccessCommand(
        email=email,
        display_name="New",
        password="long enough pw",
        upi_reference=None,
        message=None,
        website=website,
        proof=None,
        ip=IP,
    )


def test_sign_up_hashes_the_password_only_when_it_will_be_stored(world: World) -> None:
    """Rate limit, bad code and taken email are refused before the slow hash."""
    admin = world.user("admin@example.org", role=Role.ADMIN)
    code = CreateInvite(world.store.open, world.clock).execute(admin, Role.STUDENT, 7).code
    with pytest.raises(InviteInvalidError):
        world.sign_up().execute(SignUpCommand("bad", "x@example.org", "X", "long enough pw", IP))
    with pytest.raises(EmailTakenError):
        world.sign_up().execute(SignUpCommand(code, "admin@example.org", "X", "long enough pw", IP))
    for n in range(20):
        world.store.attempts.record(f"z{n}@example.org", IP, succeeded=False, now=world.clock.now())
    with pytest.raises(LoginRateLimitedError):
        world.sign_up().execute(SignUpCommand(code, "x@example.org", "X", "long enough pw", IP))
    assert world.hasher.hash_calls == 0
    other_ip = bytes([10, 0, 0, 2])
    world.sign_up().execute(SignUpCommand(code, "x@example.org", "X", "long enough pw", other_ip))
    assert world.hasher.hash_calls == 1


def test_request_access_hashes_the_password_only_when_it_will_be_stored(world: World) -> None:
    """Closed sign-up, honeypot, rate limit and taken email never reach the hasher."""
    access = RequestAccess(world.store.open, world.hasher, FakeFiles(), world.clock)
    with pytest.raises(SignupClosedError):
        access.execute(_access_command())
    world.store.settings.value = PaymentSettings(None, None, None, None, SignupMode.REQUEST_ONLY)
    access.execute(_access_command(website="http://spam.example"))
    world.store.access_requests.recent = 99
    with pytest.raises(TooManyRequestsError):
        access.execute(_access_command())
    world.store.access_requests.recent = 0
    world.user("new@example.org")
    with pytest.raises(EmailTakenError):
        access.execute(_access_command())
    assert world.hasher.hash_calls == 0
    access.execute(_access_command("fresh@example.org"))
    assert world.hasher.hash_calls == 1
    assert world.store.access_requests.added == 1


def test_summary_gives_the_count_only_to_callers_who_manage_requests(world: World) -> None:
    """Admins see the number; everyone else gets None."""
    admin = world.user("a@example.org", role=Role.ADMIN)
    editor = world.user("e@example.org", role=Role.EDITOR)
    world.store.access_requests.pending = 7
    summary = GetAdminSummary(world.store.open, world.authorizer)
    assert summary.execute(admin).pending_requests == 7
    assert summary.execute(editor).pending_requests is None
