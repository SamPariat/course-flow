import { BookOpen } from 'lucide-react';
import type { ReactNode } from 'react';

interface EmptyStateProps {
  readonly icon?: ReactNode;
  readonly title: string;
  readonly children?: ReactNode;
  readonly action?: ReactNode;
  readonly compact?: boolean;
  readonly level?: 2 | 3;
}

export function EmptyState({ icon, title, children, action, compact = false, level = 2 }: EmptyStateProps) {
  const Heading = level === 2 ? 'h2' : 'h3';
  return (
    <div
      className={`flex flex-col items-center rounded-xl border border-dashed border-zinc-700 text-center ${compact ? 'px-4 py-5' : 'px-6 py-10'}`}
    >
      <div className="mb-2.5 text-zinc-500">{icon ?? <BookOpen size={24} strokeWidth={1.5} aria-hidden />}</div>
      <Heading className="font-[family-name:var(--font-display)] text-[18px] text-zinc-100">{title}</Heading>
      {children !== undefined && <div className="mt-1 max-w-md text-[13px] text-zinc-400">{children}</div>}
      {action !== undefined && <div className="mt-3 flex flex-wrap justify-center gap-2">{action}</div>}
    </div>
  );
}
