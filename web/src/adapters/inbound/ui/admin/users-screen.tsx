import { useMutation, useQueryClient } from "@tanstack/react-query";
import { type ChangeEvent, type JSX, useMemo, useState } from "react";
import { useTranslation } from "react-i18next";

import { TOKENS } from "../../../../application/services";
import {
  ACCOUNT_STATUSES,
  type IAdminUser,
  type IPage,
  ROLES,
  type TAccountStatus,
  type TRole,
} from "../../../../domain/account/types";
import { useService } from "../app/container-context";
import { useCurrentUser } from "../app/current-user";
import { Button } from "../design-system/button";
import { DataTable, type IDataColumn } from "../design-system/data-table";
import { Dialog } from "../design-system/dialog";
import { type ISegmentedOption, SegmentedControl } from "../design-system/segmented-control";
import { type ISelectOption, Select } from "../design-system/select";
import { TextAreaField } from "../design-system/text-area-field";
import { formatDateTime } from "../format/format";
import { useLanguage } from "../format/use-language";
import { ErrorNotice } from "../forms/error-notice";
import { AdminPage } from "./admin-page";
import { ListStatus } from "./list-footer";
import { useCursorList } from "./use-cursor-list";

type TFilter = TAccountStatus | "all";

/** A role change to send. */
interface IRoleChange {
  /** Account id. */
  readonly id: number;
  /** The new role. */
  readonly role: TRole;
}

const ROLE_KEYS = {
  admin: "roles.admin",
  editor: "roles.editor",
  student: "roles.student",
} as const satisfies Record<TRole, string>;
const STATUS_KEYS = {
  pending: "admin.users.status.pending",
  active: "admin.users.status.active",
  deactivated: "admin.users.status.deactivated",
  rejected: "admin.users.status.rejected",
} as const satisfies Record<TAccountStatus, string>;

/**
 * Accounts: filter by status, change a role, deactivate with a reason (after a confirmation) or
 * activate again. The server refuses removing the last admin or deactivating yourself.
 *
 * @returns The screen.
 */
export function UsersScreen(): JSX.Element {
  const { t } = useTranslation();
  const { locale } = useLanguage();
  const me = useCurrentUser();
  const list = useService(TOKENS.listUsers);
  const changeRole = useService(TOKENS.changeUserRole);
  const deactivate = useService(TOKENS.deactivateUser);
  const activate = useService(TOKENS.activateUser);
  const queryClient = useQueryClient();
  const [filter, setFilter] = useState<TFilter>("all");
  const [target, setTarget] = useState<IAdminUser | null>(null);
  const [reason, setReason] = useState<string>("");
  const { query, rows } = useCursorList<IAdminUser>(
    ["admin", "users", filter],
    (cursor: string | null): Promise<IPage<IAdminUser>> =>
      list.execute(filter === "all" ? null : filter, cursor),
  );
  const refresh = (): void => {
    void queryClient.invalidateQueries({ queryKey: ["admin", "users"] });
  };
  const roleMutation = useMutation({
    mutationFn: (input: IRoleChange): Promise<IAdminUser> =>
      changeRole.execute(input.id, input.role),
    onSettled: refresh,
  });
  const activateMutation = useMutation({
    mutationFn: (id: number): Promise<IAdminUser> => activate.execute(id),
    onSettled: refresh,
  });
  const deactivateMutation = useMutation({
    mutationFn: (id: number): Promise<IAdminUser> => deactivate.execute(id, reason),
    onSuccess: (): void => {
      setTarget(null);
      setReason("");
      refresh();
    },
  });
  const mutationError = roleMutation.error ?? activateMutation.error;
  const { reset: resetRole, mutate: mutateRole } = roleMutation;
  const { reset: resetActivate, mutate: mutateActivate } = activateMutation;
  const resetDeactivate = deactivateMutation.reset;

  const columns = useMemo(
    (): readonly IDataColumn<IAdminUser>[] => [
      {
        id: "person",
        header: t("admin.users.columns.person"),
        cell: (row: IAdminUser): JSX.Element => (
          <>
            <span className="block text-ink">{row.displayName}</span>
            <span className="block text-ink-2">{row.email}</span>
          </>
        ),
      },
      {
        id: "role",
        header: t("admin.users.columns.role"),
        cell: (row: IAdminUser): JSX.Element =>
          row.status === "active" ? (
            <Select
              label={t("admin.users.roleOf", { name: row.displayName })}
              value={row.role ?? "student"}
              options={ROLES.map((value: TRole): ISelectOption => ({
                value,
                label: t(ROLE_KEYS[value]),
              }))}
              onValueChange={(value: string): void => {
                const chosen = ROLES.find((item: TRole): boolean => item === value);
                if (chosen !== undefined && chosen !== row.role) {
                  resetRole();
                  mutateRole({ id: row.id, role: chosen });
                }
              }}
            />
          ) : (
            <span>{row.role === null ? "-" : t(ROLE_KEYS[row.role])}</span>
          ),
      },
      {
        id: "status",
        header: t("admin.users.columns.status"),
        cell: (row: IAdminUser): JSX.Element => (
          <>
            <span className="block">{t(STATUS_KEYS[row.status])}</span>
            {row.statusReason === null ? null : (
              <span className="block text-ink-2">{row.statusReason}</span>
            )}
          </>
        ),
      },
      {
        id: "lastSignIn",
        header: t("admin.users.columns.lastSignIn"),
        cell: (row: IAdminUser): string =>
          row.lastSignInAt === null
            ? t("admin.users.never")
            : formatDateTime(row.lastSignInAt, locale),
      },
      {
        id: "actions",
        header: t("admin.users.columns.actions"),
        cell: (row: IAdminUser): JSX.Element | null => {
          if (row.status === "active") {
            return (
              <Button
                disabled={row.id === me.id}
                onClick={(): void => {
                  resetDeactivate();
                  setTarget(row);
                }}
              >
                {t("admin.users.deactivate")}
              </Button>
            );
          }
          if (row.status === "deactivated") {
            return (
              <Button
                onClick={(): void => {
                  resetActivate();
                  mutateActivate(row.id);
                }}
              >
                {t("admin.users.activate")}
              </Button>
            );
          }
          return null;
        },
      },
    ],
    [t, locale, me.id, resetRole, mutateRole, resetActivate, mutateActivate, resetDeactivate],
  );

  return (
    <AdminPage
      permission="users:manage"
      titleKey="admin.users.title"
      descriptionKey="admin.users.description"
    >
      <SegmentedControl
        label={t("admin.users.filter")}
        value={filter}
        options={[
          { value: "all", label: t("admin.filterAll") },
          ...ACCOUNT_STATUSES.map((status: TAccountStatus): ISegmentedOption => ({
            value: status,
            label: t(STATUS_KEYS[status]),
          })),
        ]}
        onValueChange={(value: string): void => {
          const chosen = ACCOUNT_STATUSES.find((item: TAccountStatus): boolean => item === value);
          setFilter(chosen ?? "all");
        }}
      />
      {mutationError === null ? null : <ErrorNotice error={mutationError} />}
      {rows.length > 0 ? (
        <DataTable
          caption={t("admin.users.title")}
          columns={columns}
          rows={rows}
          rowId={(row: IAdminUser): string => String(row.id)}
        />
      ) : null}
      <ListStatus query={query} count={rows.length} emptyTitle={t("admin.users.empty")} />
      <Dialog
        open={target !== null}
        onOpenChange={(open: boolean): void => {
          if (!open) {
            setTarget(null);
            setReason("");
          }
        }}
        title={t("admin.users.deactivateTitle")}
        description={
          target === null
            ? undefined
            : t("admin.users.deactivateBody", { name: target.displayName })
        }
        closeLabel={t("nav.close")}
      >
        <div className="flex flex-col gap-4">
          <TextAreaField
            label={t("admin.users.reason")}
            hint={t("admin.users.reasonHint")}
            rows={3}
            value={reason}
            onChange={(event: ChangeEvent<HTMLTextAreaElement>): void => {
              setReason(event.target.value);
            }}
          />
          {deactivateMutation.isError ? <ErrorNotice error={deactivateMutation.error} /> : null}
          <div className="flex flex-wrap justify-end gap-3">
            <Button
              onClick={(): void => {
                setTarget(null);
                setReason("");
              }}
            >
              {t("common.cancel")}
            </Button>
            <Button
              variant="primary"
              disabled={deactivateMutation.isPending}
              onClick={(): void => {
                if (target !== null) {
                  deactivateMutation.mutate(target.id);
                }
              }}
            >
              {t("admin.users.deactivate")}
            </Button>
          </div>
        </div>
      </Dialog>
    </AdminPage>
  );
}
