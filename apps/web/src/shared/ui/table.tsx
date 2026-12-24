import type { ReactNode } from 'react';

interface TableProps {
  /** Names the table. */
  readonly label: string;
  readonly columns: readonly string[];
  /** The rows. Give each cell `data-label` with its column's name, and the main one `data-main`, for narrow screens. */
  readonly children: ReactNode;
}

/** A compact table that becomes one block for each row on phones (index.css). */
export function Table({ label, columns, children }: Readonly<TableProps>) {
  return (
    // eslint-disable-next-line jsx-a11y-x/no-noninteractive-tabindex -- A table that scrolls sideways has to be reachable by keyboard.
    <div role="group" aria-label={label} tabIndex={0} className="card overflow-x-auto">
      <table aria-label={label} className="table-compact table-stack w-full">
        <thead>
          <tr>
            {columns.map((column) => (
              <th key={column} scope="col">
                {column}
              </th>
            ))}
          </tr>
        </thead>
        <tbody>{children}</tbody>
      </table>
    </div>
  );
}
