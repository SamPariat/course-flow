import {
  type CellContext,
  createColumnHelper,
  type DisplayColumnDef,
  tableFeatures,
  useTable,
} from "@tanstack/react-table";
import { type JSX, type ReactNode, useMemo } from "react";

const FEATURES = tableFeatures({});
type TFeatures = typeof FEATURES;

/** One column of a `DataTable`. */
export interface IDataColumn<TRow> {
  /** Stable id of the column. */
  readonly id: string;
  /** Visible, already translated heading. Also shown as the label of each cell on a phone. */
  readonly header: string;
  /** Draws the cell of one row. */
  readonly cell: (row: TRow) => ReactNode;
}

/** Props for `DataTable`. */
export interface IDataTableProps<TRow extends object> {
  /** Accessible name of the table (already translated). */
  readonly caption: string;
  /** The columns, in order. Keep the array stable between renders. */
  readonly columns: readonly IDataColumn<TRow>[];
  /** The rows. Keep the array stable between renders. */
  readonly rows: TRow[];
  /** Gives each row a stable id. */
  readonly rowId: (row: TRow) => string;
}

/**
 * Table built on TanStack Table. From the md breakpoint up it is a normal table; on a phone each
 * row becomes a small card whose cells carry their column heading, so nothing scrolls sideways.
 *
 * @param props - Caption, columns and rows.
 * @returns The table.
 */
export function DataTable<TRow extends object>(props: IDataTableProps<TRow>): JSX.Element {
  const { caption, columns, rows, rowId } = props;
  const defs = useMemo((): DisplayColumnDef<TFeatures, TRow, unknown>[] => {
    const helper = createColumnHelper<TFeatures, TRow>();
    return columns.map(
      (column: IDataColumn<TRow>): DisplayColumnDef<TFeatures, TRow, unknown> =>
        helper.display({
          id: column.id,
          header: column.header,
          cell: (context: CellContext<TFeatures, TRow, unknown>): ReactNode =>
            column.cell(context.row.original),
        }),
    );
  }, [columns]);
  const table = useTable({
    features: FEATURES,
    columns: defs,
    data: rows,
    getRowId: rowId,
  });

  return (
    <table className="w-full min-w-0 border-collapse text-left text-sm max-md:block">
      <caption className="sr-only">{caption}</caption>
      <thead className="max-md:sr-only">
        {table.getHeaderGroups().map(
          (group): JSX.Element => (
            <tr key={group.id} className="border-b border-line-strong">
              {group.headers.map(
                (header): JSX.Element => (
                  <th key={header.id} scope="col" className="px-3 py-2 font-medium text-ink-2">
                    {header.isPlaceholder ? null : <table.FlexRender header={header} />}
                  </th>
                ),
              )}
            </tr>
          ),
        )}
      </thead>
      <tbody className="max-md:block">
        {table.getRowModel().rows.map(
          (row): JSX.Element => (
            <tr
              key={row.id}
              className="border-b border-line align-top max-md:mb-3 max-md:block max-md:rounded-lg max-md:border max-md:border-line-strong max-md:bg-panel max-md:p-3"
            >
              {row.getAllCells().map(
                (cell): JSX.Element => (
                  <td
                    key={cell.id}
                    data-label={String(cell.column.columnDef.header)}
                    className="min-w-0 px-3 py-2 break-words text-ink max-md:block max-md:px-0 max-md:py-1 max-md:before:block max-md:before:text-xs max-md:before:text-ink-2 max-md:before:content-[attr(data-label)]"
                  >
                    <table.FlexRender cell={cell} />
                  </td>
                ),
              )}
            </tr>
          ),
        )}
      </tbody>
    </table>
  );
}
