import { useMutation, useQueryClient } from "@tanstack/react-query";
import { type ChangeEvent, type JSX, useMemo, useState } from "react";
import { useTranslation } from "react-i18next";

import { TOKENS } from "../../../../application/services";
import {
  APPROVAL_ROLES,
  type IAccessRequest,
  type IPage,
  REQUEST_STATUSES,
  type TApprovalRole,
  type TRequestStatus,
} from "../../../../domain/account/types";
import { useService } from "../app/container-context";
import { Button } from "../design-system/button";
import { DataTable, type IDataColumn } from "../design-system/data-table";
import { Dialog } from "../design-system/dialog";
import { SegmentedControl } from "../design-system/segmented-control";
import { type ISelectOption, Select } from "../design-system/select";
import { TextAreaField } from "../design-system/text-area-field";
import { formatDateTime, formatRupees } from "../format/format";
import { useLanguage } from "../format/use-language";
import { ErrorNotice } from "../forms/error-notice";
import { AdminPage } from "./admin-page";
import { ListStatus } from "./list-footer";
import { ADMIN_SUMMARY_KEY } from "./pending-badge";
import { useCursorList } from "./use-cursor-list";

type TFilter = TRequestStatus | "all";
interface IDecision {
  readonly kind: "approve" | "reject";
  readonly request: IAccessRequest;
}

const ROLE_KEYS = { student: "roles.student", editor: "roles.editor" } as const satisfies Record<
  TApprovalRole,
  string
>;
const STATUS_KEYS = {
  pending: "admin.requests.status.pending",
  approved: "admin.requests.status.approved",
  rejected: "admin.requests.status.rejected",
} as const satisfies Record<TRequestStatus, string>;

/** Props for `DecisionDialog`. */
interface IDecisionDialogProps {
  /** What is being decided, or null when closed. */
  readonly decision: IDecision | null;
  /** Closes the dialog. */
  readonly onClose: () => void;
}

/**
 * Approve (with a role) or reject (with an optional note) one request.
 *
 * @param props - The decision and the close handler.
 * @returns The dialog.
 */
function DecisionDialog(props: IDecisionDialogProps): JSX.Element {
  const { decision, onClose } = props;
  const { t } = useTranslation();
  const approve = useService(TOKENS.approveAccessRequest);
  const reject = useService(TOKENS.rejectAccessRequest);
  const queryClient = useQueryClient();
  const [role, setRole] = useState<TApprovalRole>("student");
  const [note, setNote] = useState<string>("");
  const mutation = useMutation({
    mutationFn: async (target: IDecision): Promise<void> => {
      if (target.kind === "approve") {
        await approve.execute(target.request.id, role, note);
      } else {
        await reject.execute(target.request.id, note);
      }
    },
    onSettled: (): void => {
      void queryClient.invalidateQueries({ queryKey: ["admin", "access-requests"] });
      void queryClient.invalidateQueries({ queryKey: ADMIN_SUMMARY_KEY });
    },
    onSuccess: (): void => {
      setNote("");
      onClose();
    },
  });
  const close = (): void => {
    mutation.reset();
    setNote("");
    onClose();
  };
  const approving = decision?.kind === "approve";
  return (
    <Dialog
      open={decision !== null}
      onOpenChange={(open: boolean): void => {
        if (!open) {
          close();
        }
      }}
      title={approving ? t("admin.requests.approveTitle") : t("admin.requests.rejectTitle")}
      description={
        decision === null
          ? undefined
          : `${decision.request.user.displayName} (${decision.request.user.email})`
      }
      closeLabel={t("nav.close")}
    >
      <div className="flex flex-col gap-4">
        {approving ? (
          <div className="flex flex-col gap-1.5">
            <span className="text-sm text-ink-2">{t("admin.requests.role")}</span>
            <Select
              label={t("admin.requests.role")}
              value={role}
              options={APPROVAL_ROLES.map((value: TApprovalRole): ISelectOption => ({
                value,
                label: t(ROLE_KEYS[value]),
              }))}
              onValueChange={(value: string): void => {
                const chosen = APPROVAL_ROLES.find(
                  (item: TApprovalRole): boolean => item === value,
                );
                if (chosen !== undefined) {
                  setRole(chosen);
                }
              }}
            />
          </div>
        ) : null}
        <TextAreaField
          label={t("admin.requests.note")}
          hint={t("admin.requests.noteHint")}
          rows={3}
          value={note}
          onChange={(event: ChangeEvent<HTMLTextAreaElement>): void => {
            setNote(event.target.value);
          }}
        />
        {mutation.isError ? <ErrorNotice error={mutation.error} /> : null}
        <div className="flex flex-wrap justify-end gap-3">
          <Button onClick={close}>{t("common.cancel")}</Button>
          <Button
            variant="primary"
            disabled={mutation.isPending || decision === null}
            onClick={(): void => {
              if (decision !== null) {
                mutation.mutate(decision);
              }
            }}
          >
            {approving ? t("admin.requests.approve") : t("admin.requests.reject")}
          </Button>
        </div>
      </div>
    </Dialog>
  );
}

/** Props for `ProofDialog`. */
interface IProofDialogProps {
  /** The request whose screenshot is shown, or null when closed. */
  readonly request: IAccessRequest | null;
  /** Closes the dialog. */
  readonly onClose: () => void;
}

/**
 * Shows a payment screenshot through the same-origin route, which checks the permission.
 *
 * @param props - The request and the close handler.
 * @returns The dialog.
 */
function ProofDialog(props: IProofDialogProps): JSX.Element {
  const { request, onClose } = props;
  const { t } = useTranslation();
  const proofUrl = useService(TOKENS.getProofUrl);
  const [failed, setFailed] = useState<boolean>(false);
  return (
    <Dialog
      open={request !== null}
      onOpenChange={(open: boolean): void => {
        if (!open) {
          setFailed(false);
          onClose();
        }
      }}
      title={t("admin.requests.proofTitle")}
      closeLabel={t("nav.close")}
    >
      {request === null ? null : failed ? (
        <p className="text-sm text-ink-2">{t("admin.requests.proofMissing")}</p>
      ) : (
        <img
          src={proofUrl.execute(request.id)}
          alt={t("admin.requests.proofAlt", { name: request.user.displayName })}
          className="max-h-[60dvh] w-full rounded-md object-contain"
          onError={(): void => {
            setFailed(true);
          }}
        />
      )}
    </Dialog>
  );
}

/**
 * Access requests: filter by status, see the payment reference and screenshot, approve with a
 * role or reject. The sidebar badge counts the pending ones.
 *
 * @returns The screen.
 */
export function AccessRequestsScreen(): JSX.Element {
  const { t } = useTranslation();
  const { locale } = useLanguage();
  const list = useService(TOKENS.listAccessRequests);
  const [filter, setFilter] = useState<TFilter>("pending");
  const [decision, setDecision] = useState<IDecision | null>(null);
  const [proof, setProof] = useState<IAccessRequest | null>(null);
  const { query, rows } = useCursorList<IAccessRequest>(
    ["admin", "access-requests", filter],
    (cursor: string | null): Promise<IPage<IAccessRequest>> =>
      list.execute(filter === "all" ? null : filter, cursor),
  );

  const columns = useMemo(
    (): readonly IDataColumn<IAccessRequest>[] => [
      {
        id: "person",
        header: t("admin.requests.columns.person"),
        cell: (row: IAccessRequest): JSX.Element => (
          <>
            <span className="block text-ink">{row.user.displayName}</span>
            <span className="block text-ink-2">{row.user.email}</span>
          </>
        ),
      },
      {
        id: "payment",
        header: t("admin.requests.columns.payment"),
        cell: (row: IAccessRequest): JSX.Element => (
          <>
            <span className="block font-mono">
              {row.upiReference ?? t("admin.requests.noReference")}
            </span>
            {row.amountInr === null ? null : (
              <span className="block text-ink-2">{formatRupees(row.amountInr, locale)}</span>
            )}
          </>
        ),
      },
      {
        id: "message",
        header: t("admin.requests.columns.message"),
        cell: (row: IAccessRequest): string => row.message ?? "-",
      },
      {
        id: "proof",
        header: t("admin.requests.columns.proof"),
        cell: (row: IAccessRequest): JSX.Element =>
          row.hasProof ? (
            <Button
              onClick={(): void => {
                setProof(row);
              }}
            >
              {t("admin.requests.viewProof")}
            </Button>
          ) : (
            <span className="text-ink-2">{t("admin.requests.noProof")}</span>
          ),
      },
      {
        id: "sent",
        header: t("admin.requests.columns.sent"),
        cell: (row: IAccessRequest): string => formatDateTime(row.createdAt, locale),
      },
      {
        id: "status",
        header: t("admin.requests.columns.status"),
        cell: (row: IAccessRequest): string => t(STATUS_KEYS[row.status]),
      },
      {
        id: "actions",
        header: t("admin.requests.columns.actions"),
        cell: (row: IAccessRequest): JSX.Element | null =>
          row.status === "pending" ? (
            <div className="flex flex-wrap gap-2">
              <Button
                variant="primary"
                onClick={(): void => {
                  setDecision({ kind: "approve", request: row });
                }}
              >
                {t("admin.requests.approve")}
              </Button>
              <Button
                onClick={(): void => {
                  setDecision({ kind: "reject", request: row });
                }}
              >
                {t("admin.requests.reject")}
              </Button>
            </div>
          ) : null,
      },
    ],
    [t, locale],
  );

  return (
    <AdminPage
      permission="access_requests:manage"
      titleKey="admin.requests.title"
      descriptionKey="admin.requests.description"
    >
      <SegmentedControl
        label={t("admin.requests.filter")}
        value={filter}
        options={[
          { value: "pending", label: t(STATUS_KEYS.pending) },
          { value: "approved", label: t(STATUS_KEYS.approved) },
          { value: "rejected", label: t(STATUS_KEYS.rejected) },
          { value: "all", label: t("admin.filterAll") },
        ]}
        onValueChange={(value: string): void => {
          const chosen = REQUEST_STATUSES.find((item: TRequestStatus): boolean => item === value);
          setFilter(chosen ?? "all");
        }}
      />
      {rows.length > 0 ? (
        <DataTable
          caption={t("admin.requests.title")}
          columns={columns}
          rows={rows}
          rowId={(row: IAccessRequest): string => String(row.id)}
        />
      ) : null}
      <ListStatus query={query} count={rows.length} emptyTitle={t("admin.requests.empty")} />
      <DecisionDialog
        decision={decision}
        onClose={(): void => {
          setDecision(null);
        }}
      />
      <ProofDialog
        request={proof}
        onClose={(): void => {
          setProof(null);
        }}
      />
    </AdminPage>
  );
}
