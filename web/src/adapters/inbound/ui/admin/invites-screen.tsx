import { useMutation, useQueryClient } from "@tanstack/react-query";
import { Copy } from "lucide-react";
import { type ChangeEvent, type JSX, type SyntheticEvent, useMemo, useState } from "react";
import { useTranslation } from "react-i18next";

import { TOKENS } from "../../../../application/services";
import { MAX_INVITE_DAYS, MIN_INVITE_DAYS } from "../../../../application/use-cases/admin-invites";
import {
  type ICreatedInvite,
  type IInvite,
  type IPage,
  ROLES,
  type TRole,
} from "../../../../domain/account/types";
import { useService } from "../app/container-context";
import { Button } from "../design-system/button";
import { Card } from "../design-system/card";
import { DataTable, type IDataColumn } from "../design-system/data-table";
import { Dialog } from "../design-system/dialog";
import { type ISelectOption, Select } from "../design-system/select";
import { TextField } from "../design-system/text-field";
import { formatDateTime } from "../format/format";
import { useLanguage } from "../format/use-language";
import { ErrorNotice } from "../forms/error-notice";
import { AdminPage } from "./admin-page";
import { ListStatus } from "./list-footer";
import { useCursorList } from "./use-cursor-list";

const ROLE_KEYS = {
  admin: "roles.admin",
  editor: "roles.editor",
  student: "roles.student",
} as const satisfies Record<TRole, string>;

const DEFAULT_DAYS = "7";

/** Props for `CodeDialog`. */
interface ICodeDialogProps {
  /** The new invite, or null when closed. */
  readonly invite: ICreatedInvite | null;
  /** Closes the dialog and forgets the code. */
  readonly onClose: () => void;
}

/**
 * Shows a new invite code once, with a copy button. The code lives only in this component's state:
 * it is never put in the address, written to storage or logged.
 *
 * @param props - The invite and the close handler.
 * @returns The dialog.
 */
function CodeDialog(props: ICodeDialogProps): JSX.Element {
  const { invite, onClose } = props;
  const { t } = useTranslation();
  const { locale } = useLanguage();
  const [copied, setCopied] = useState<"idle" | "done" | "failed">("idle");
  return (
    <Dialog
      open={invite !== null}
      onOpenChange={(open: boolean): void => {
        if (!open) {
          setCopied("idle");
          onClose();
        }
      }}
      title={t("admin.invites.codeTitle")}
      description={t("admin.invites.codeWarning")}
      closeLabel={t("nav.close")}
    >
      {invite === null ? null : (
        <div className="flex flex-col gap-4">
          <p
            data-testid="invite-code"
            className="rounded-md border border-line-strong bg-raised px-3 py-2 font-mono text-base break-all text-ink select-all"
          >
            {invite.code}
          </p>
          <p className="text-sm text-ink-2">
            {t("admin.invites.expiresOn", { date: formatDateTime(invite.expiresAt, locale) })}
          </p>
          <div className="flex flex-wrap items-center gap-3">
            <Button
              variant="primary"
              onClick={(): void => {
                navigator.clipboard.writeText(invite.code).then(
                  (): void => {
                    setCopied("done");
                  },
                  (): void => {
                    setCopied("failed");
                  },
                );
              }}
            >
              <Copy aria-hidden="true" className="size-4" />
              {t("admin.invites.copy")}
            </Button>
            <span role="status" className="text-sm text-ink-2">
              {copied === "done" ? t("admin.invites.copied") : null}
              {copied === "failed" ? t("admin.invites.copyFailed") : null}
            </span>
          </div>
        </div>
      )}
    </Dialog>
  );
}

/**
 * Invites: create one for a role and an expiry, see the code once, list and delete invites.
 *
 * @returns The screen.
 */
export function InvitesScreen(): JSX.Element {
  const { t } = useTranslation();
  const { locale } = useLanguage();
  const list = useService(TOKENS.listInvites);
  const create = useService(TOKENS.createInvite);
  const remove = useService(TOKENS.deleteInvite);
  const queryClient = useQueryClient();
  const [role, setRole] = useState<TRole>("student");
  const [days, setDays] = useState<string>(DEFAULT_DAYS);
  const [created, setCreated] = useState<ICreatedInvite | null>(null);
  const [deleting, setDeleting] = useState<IInvite | null>(null);
  const { query, rows } = useCursorList<IInvite>(
    ["admin", "invites"],
    (cursor: string | null): Promise<IPage<IInvite>> => list.execute(cursor),
  );
  const refresh = (): void => {
    void queryClient.invalidateQueries({ queryKey: ["admin", "invites"] });
  };
  const createMutation = useMutation({
    mutationFn: (): Promise<ICreatedInvite> => create.execute(role, Number(days)),
    onSuccess: (invite: ICreatedInvite): void => {
      setCreated(invite);
      refresh();
    },
  });
  const deleteMutation = useMutation({
    mutationFn: (invite: IInvite): Promise<void> => remove.execute(invite.id),
    onSuccess: (): void => {
      setDeleting(null);
      refresh();
    },
  });

  const resetDelete = deleteMutation.reset;
  const columns = useMemo(
    (): readonly IDataColumn<IInvite>[] => [
      {
        id: "role",
        header: t("admin.invites.columns.role"),
        cell: (row: IInvite): string => t(ROLE_KEYS[row.role]),
      },
      {
        id: "created",
        header: t("admin.invites.columns.created"),
        cell: (row: IInvite): string => formatDateTime(row.createdAt, locale),
      },
      {
        id: "expires",
        header: t("admin.invites.columns.expires"),
        cell: (row: IInvite): string => formatDateTime(row.expiresAt, locale),
      },
      {
        id: "state",
        header: t("admin.invites.columns.state"),
        cell: (row: IInvite): string => {
          if (row.usedAt !== null) {
            return t("admin.invites.used");
          }
          return new Date(row.expiresAt).getTime() < Date.now()
            ? t("admin.invites.expired")
            : t("admin.invites.active");
        },
      },
      {
        id: "actions",
        header: t("admin.invites.columns.actions"),
        cell: (row: IInvite): JSX.Element => (
          <Button
            onClick={(): void => {
              resetDelete();
              setDeleting(row);
            }}
          >
            {t("admin.invites.delete")}
          </Button>
        ),
      },
    ],
    [t, locale, resetDelete],
  );

  return (
    <AdminPage
      permission="invites:manage"
      titleKey="admin.invites.title"
      descriptionKey="admin.invites.description"
    >
      <Card aria-labelledby="new-invite-title">
        <h2 id="new-invite-title" className="font-serif text-lg text-ink">
          {t("admin.invites.new")}
        </h2>
        <form
          method="post"
          noValidate
          className="mt-3 flex flex-wrap items-end gap-4"
          onSubmit={(event: SyntheticEvent<HTMLFormElement>): void => {
            event.preventDefault();
            createMutation.mutate();
          }}
        >
          <div className="flex flex-col gap-1.5">
            <span className="text-sm text-ink-2">{t("admin.invites.columns.role")}</span>
            <Select
              label={t("admin.invites.columns.role")}
              value={role}
              options={ROLES.map((value: TRole): ISelectOption => ({
                value,
                label: t(ROLE_KEYS[value]),
              }))}
              onValueChange={(value: string): void => {
                const chosen = ROLES.find((item: TRole): boolean => item === value);
                if (chosen !== undefined) {
                  setRole(chosen);
                }
              }}
            />
          </div>
          <div className="w-40">
            <TextField
              label={t("admin.invites.days")}
              type="number"
              inputMode="numeric"
              min={MIN_INVITE_DAYS}
              max={MAX_INVITE_DAYS}
              value={days}
              onChange={(event: ChangeEvent<HTMLInputElement>): void => {
                setDays(event.target.value);
              }}
            />
          </div>
          <Button type="submit" variant="primary" disabled={createMutation.isPending}>
            {t("admin.invites.create")}
          </Button>
        </form>
        {createMutation.isError ? (
          <ErrorNotice error={createMutation.error} className="mt-3" />
        ) : null}
      </Card>
      {rows.length > 0 ? (
        <DataTable
          caption={t("admin.invites.title")}
          columns={columns}
          rows={rows}
          rowId={(row: IInvite): string => String(row.id)}
        />
      ) : null}
      <ListStatus query={query} count={rows.length} emptyTitle={t("admin.invites.empty")} />
      <CodeDialog
        invite={created}
        onClose={(): void => {
          setCreated(null);
        }}
      />
      <Dialog
        open={deleting !== null}
        onOpenChange={(open: boolean): void => {
          if (!open) {
            setDeleting(null);
          }
        }}
        title={t("admin.invites.deleteTitle")}
        description={t("admin.invites.deleteBody")}
        closeLabel={t("nav.close")}
      >
        {deleteMutation.isError ? (
          <ErrorNotice error={deleteMutation.error} className="mb-3" />
        ) : null}
        <div className="flex flex-wrap justify-end gap-3">
          <Button
            onClick={(): void => {
              setDeleting(null);
            }}
          >
            {t("common.cancel")}
          </Button>
          <Button
            variant="primary"
            disabled={deleteMutation.isPending}
            onClick={(): void => {
              if (deleting !== null) {
                deleteMutation.mutate(deleting);
              }
            }}
          >
            {t("admin.invites.delete")}
          </Button>
        </div>
      </Dialog>
    </AdminPage>
  );
}
