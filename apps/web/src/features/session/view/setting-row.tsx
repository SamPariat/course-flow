import type { ReactNode } from 'react';

interface SettingRowProps {
  readonly label: ReactNode;
  readonly hint?: ReactNode;
  readonly children?: ReactNode;
  /** The control is a field, which takes the whole of its own line on a phone. */
  readonly isWide?: boolean;
}

/** A setting and its control, as the old settings page lays them out. */
export function SettingRow({ label, hint, children, isWide = false }: SettingRowProps) {
  return (
    <div className="flex flex-wrap items-center justify-between gap-3 py-3">
      {/* A name or an address with nowhere to break still wraps. */}
      <div className="min-w-[200px] flex-1 wrap-anywhere">
        <div className="text-[13.5px] font-medium text-zinc-100">{label}</div>
        {hint !== undefined && <div className="text-[13px] text-zinc-500">{hint}</div>}
      </div>
      <div className={`flex shrink-0 flex-wrap items-center gap-2 ${isWide ? 'w-full sm:w-auto' : ''}`}>{children}</div>
    </div>
  );
}
