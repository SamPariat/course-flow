import { Sprout } from "lucide-react";
import type { JSX, ReactNode } from "react";

import { Card } from "./card";

/** Props for `EmptyState`. */
export interface IEmptyStateProps {
  /** Translated heading, in the display face. */
  readonly title: string;
  /** Optional translated explanation. */
  readonly description?: string;
  /** Optional action, usually a `Button`. */
  readonly action?: ReactNode;
  /** Optional icon; a sprout by default. */
  readonly icon?: ReactNode;
}

/**
 * Dashed card for a place that has nothing in it yet.
 *
 * @param props - Empty state props.
 * @returns The rendered empty state.
 */
export function EmptyState(props: IEmptyStateProps): JSX.Element {
  const { title, description, action, icon } = props;
  return (
    <Card tone="dashed" className="flex flex-col items-center gap-2 px-5 py-8 text-center">
      <span className="text-good" aria-hidden="true">
        {icon ?? <Sprout className="size-7" />}
      </span>
      <h2 className="font-serif text-lg text-ink">{title}</h2>
      {description === undefined ? null : (
        <p className="max-w-prose text-sm text-ink-2">{description}</p>
      )}
      {action === undefined ? null : <div className="mt-2">{action}</div>}
    </Card>
  );
}
