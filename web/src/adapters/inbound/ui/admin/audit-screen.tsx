import { type JSX, useMemo } from "react";
import { useTranslation } from "react-i18next";

import { TOKENS } from "../../../../application/services";
import type { IAuditEntry, IPage } from "../../../../domain/account/types";
import { useService } from "../app/container-context";
import { DataTable, type IDataColumn } from "../design-system/data-table";
import { formatDateTime } from "../format/format";
import { useLanguage } from "../format/use-language";
import { AdminPage } from "./admin-page";
import { ListStatus } from "./list-footer";
import { useCursorList } from "./use-cursor-list";

/**
 * Writes one recorded value as short text.
 *
 * @param value - Any JSON value from the audit entry.
 * @returns The value as text.
 */
function showValue(value: unknown): string {
  return typeof value === "string" ? value : JSON.stringify(value);
}

/**
 * The audit log: who changed what and when. Read only.
 *
 * @returns The screen.
 */
export function AuditScreen(): JSX.Element {
  const { t } = useTranslation();
  const { locale } = useLanguage();
  const list = useService(TOKENS.listAudit);
  const { query, rows } = useCursorList<IAuditEntry>(
    ["admin", "audit"],
    (cursor: string | null): Promise<IPage<IAuditEntry>> => list.execute(null, cursor),
  );
  const columns = useMemo(
    (): readonly IDataColumn<IAuditEntry>[] => [
      {
        id: "at",
        header: t("admin.audit.columns.at"),
        cell: (row: IAuditEntry): string => formatDateTime(row.at, locale),
      },
      {
        id: "actor",
        header: t("admin.audit.columns.actor"),
        cell: (row: IAuditEntry): string => row.actor,
      },
      {
        id: "action",
        header: t("admin.audit.columns.action"),
        cell: (row: IAuditEntry): string => row.action,
      },
      {
        id: "entity",
        header: t("admin.audit.columns.entity"),
        cell: (row: IAuditEntry): string => `${row.entity} #${String(row.entityId)}`,
      },
      {
        id: "changes",
        header: t("admin.audit.columns.changes"),
        cell: (row: IAuditEntry): JSX.Element => (
          <ul className="m-0 list-none p-0 font-mono text-xs text-ink-2">
            {Object.entries(row.changes).map(([key, value]: [string, unknown]): JSX.Element => (
              <li key={key} className="break-all">
                {key}: {showValue(value)}
              </li>
            ))}
          </ul>
        ),
      },
    ],
    [t, locale],
  );
  return (
    <AdminPage
      permission="audit:read"
      titleKey="admin.audit.title"
      descriptionKey="admin.audit.description"
    >
      {rows.length > 0 ? (
        <DataTable
          caption={t("admin.audit.title")}
          columns={columns}
          rows={rows}
          rowId={(row: IAuditEntry): string => String(row.id)}
        />
      ) : null}
      <ListStatus query={query} count={rows.length} emptyTitle={t("admin.audit.empty")} />
    </AdminPage>
  );
}
