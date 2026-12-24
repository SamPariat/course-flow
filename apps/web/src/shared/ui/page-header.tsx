import type { ReactNode } from 'react';

interface PageHeaderProps {
  readonly title: ReactNode;
  readonly description?: ReactNode;
  readonly actions?: ReactNode;
  readonly eyebrow?: ReactNode;
}

export function PageHeader({ title, description, actions, eyebrow }: PageHeaderProps) {
  return (
    <div className="mb-6 flex flex-wrap items-end justify-between gap-x-4 gap-y-3">
      <div className="min-w-0">
        {eyebrow !== undefined && <div className="mb-1 text-[12.5px] text-zinc-500">{eyebrow}</div>}
        {}
        <h1 className="page-title text-balance">{title}</h1>
        {description !== undefined && (
          <p className="mt-1.5 max-w-3xl text-[14px] leading-relaxed text-zinc-400">{description}</p>
        )}
      </div>
      {actions !== undefined && <div className="flex flex-wrap items-center gap-2">{actions}</div>}
    </div>
  );
}
