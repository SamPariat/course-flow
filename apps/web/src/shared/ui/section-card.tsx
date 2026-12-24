import { type ReactNode, useId } from 'react';

interface SectionCardProps {
  readonly title: ReactNode;
  readonly action?: ReactNode;
  readonly children: ReactNode;
  readonly className?: string;
  /** Room between the things in the body. */
  readonly isSpaced?: boolean;
}

/** A panel: a heading row, then its body. */
export function SectionCard({ title, action, children, className = '', isSpaced = false }: Readonly<SectionCardProps>) {
  const id = useId();
  return (
    <section aria-labelledby={id} className={`card ${className}`}>
      <div className="flex min-h-12 items-center justify-between gap-3 px-4 pt-3 sm:px-5 sm:pt-4">
        <h2 id={id} className="section-title">
          {title}
        </h2>
        {action}
      </div>
      <div className={`px-4 pt-3 pb-4 sm:px-5 sm:pb-5 ${isSpaced ? 'space-y-3' : ''}`}>{children}</div>
    </section>
  );
}
