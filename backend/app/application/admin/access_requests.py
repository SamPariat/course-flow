# Copyright Semester Garden contributors
"""Access requests: list, view proof, approve, reject."""

from app.application.accounts.cursor import decode_cursor, encode_cursor
from app.application.accounts.dto import Page, paginate
from app.application.ports.services import IAuthorizer, IClock, IFileStore
from app.application.ports.unit_of_work import TUnitOfWorkFactory
from app.domain.accounts.errors import AccessRequestNotFoundError, AlreadyDecidedError
from app.domain.accounts.models import (
    AccessRequestListing,
    AccountStatus,
    AuditAction,
    RequestStatus,
    Role,
)
from app.domain.accounts.rules import sniff_image_type


class ListAccessRequests:
    """Lists access requests, oldest first."""

    def __init__(self, uow_factory: TUnitOfWorkFactory) -> None:
        """Create the use case.

        Args:
            uow_factory: Opens units of work.
        """
        self._uow_factory = uow_factory

    def execute(
        self, status: RequestStatus | None, cursor: str | None, limit: int
    ) -> Page[AccessRequestListing]:
        """Return one page.

        Args:
            status: Optional filter.
            cursor: Opaque cursor.
            limit: Page size.

        Returns:
            The page.
        """
        with self._uow_factory() as uow:
            rows = uow.access_requests.list(status, decode_cursor(cursor), limit + 1)
        return paginate(rows, limit, lambda row: row.request.id, encode_cursor)


class GetProofImage:
    """Reads the payment screenshot of a pending request."""

    def __init__(self, uow_factory: TUnitOfWorkFactory, files: IFileStore) -> None:
        """Create the use case.

        Args:
            uow_factory: Opens units of work.
            files: File store.
        """
        self._uow_factory = uow_factory
        self._files = files

    def execute(self, request_id: int) -> tuple[bytes, str]:
        """Return the image and its media type (sniffed, never trusted from the upload).

        Args:
            request_id: The request.

        Returns:
            Content and media type.

        Raises:
            AccessRequestNotFoundError: If there is no such image.
        """
        with self._uow_factory() as uow:
            key = uow.access_requests.proof_key(request_id)
        data = self._files.read(key) if key else None
        media_type = sniff_image_type(data) if data else None
        if data is None or media_type is None:
            raise AccessRequestNotFoundError
        return data, media_type


class _Decision:
    """Shared steps of approving and rejecting."""

    def __init__(
        self,
        uow_factory: TUnitOfWorkFactory,
        authorizer: IAuthorizer,
        files: IFileStore,
        clock: IClock,
    ) -> None:
        """Create the use case.

        Args:
            uow_factory: Opens units of work.
            authorizer: Reloaded after a role is assigned.
            files: File store; the proof is deleted once decided.
            clock: Clock.
        """
        self._uow_factory = uow_factory
        self._authorizer = authorizer
        self._files = files
        self._clock = clock

    def _decide(
        self, actor_id: int, request_id: int, *, approve: bool, role: Role, note: str | None
    ) -> AccessRequestListing:
        """Record a decision.

        Args:
            actor_id: The admin.
            request_id: The request.
            approve: True to approve, False to reject.
            role: Role to grant when approving.
            note: Optional note.

        Returns:
            The decided request.

        Raises:
            AccessRequestNotFoundError: If it does not exist.
            AlreadyDecidedError: If it was decided before.
        """
        now = self._clock.now()
        with self._uow_factory() as uow:
            found = uow.access_requests.get(request_id, lock=True)
            if found is None:
                raise AccessRequestNotFoundError
            if found.request.status != RequestStatus.PENDING:
                raise AlreadyDecidedError
            key = uow.access_requests.proof_key(request_id)
            user_id = found.request.user_id
            status = RequestStatus.APPROVED if approve else RequestStatus.REJECTED
            uow.users.set_status(
                user_id,
                AccountStatus.ACTIVE if approve else AccountStatus.REJECTED,
                None,
                actor_id,
                now,
            )
            if approve:
                uow.roles.set(user_id, role)
                uow.preferences.get(user_id)
            uow.access_requests.decide(request_id, status, actor_id, note, now)
            uow.audit.add(
                actor_id=actor_id,
                action=AuditAction.UPDATE,
                entity="access_request",
                entity_id=request_id,
                changes={"decision": status.value, "role": role.value if approve else None},
                now=now,
            )
            uow.commit()
            result = uow.access_requests.get(request_id)
        if key is not None:
            self._files.delete(key)
        if approve:
            self._authorizer.reload()
        if result is None:
            raise AccessRequestNotFoundError
        return result


class ApproveAccessRequest(_Decision):
    """Approves a request: the user becomes active with the chosen role."""

    def execute(
        self, actor_id: int, request_id: int, role: Role, note: str | None
    ) -> AccessRequestListing:
        """Approve.

        Args:
            actor_id: The admin.
            request_id: The request.
            role: ``student`` or ``editor``.
            note: Optional note.

        Returns:
            The decided request.
        """
        return self._decide(actor_id, request_id, approve=True, role=role, note=note)


class RejectAccessRequest(_Decision):
    """Rejects a request."""

    def execute(self, actor_id: int, request_id: int, note: str | None) -> AccessRequestListing:
        """Reject.

        Args:
            actor_id: The admin.
            request_id: The request.
            note: Optional note.

        Returns:
            The decided request.
        """
        return self._decide(actor_id, request_id, approve=False, role=Role.STUDENT, note=note)
