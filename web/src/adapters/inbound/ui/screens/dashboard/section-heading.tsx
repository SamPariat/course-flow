import type { JSX, ReactNode } from "react";

/** Props for `SectionHeading`. */
export interface ISectionHeadingProps {
  /** Heading text. */
  readonly children: ReactNode;
  /** Id so a region can point at it with `aria-labelledby`. */
  readonly id?: string;
}

/**
 * Small heading used for each dashboard block.
 *
 * @param props - The text and an optional id.
 * @returns The heading.
 */
export function SectionHeading(props: ISectionHeadingProps): JSX.Element {
  return (
    <h2 id={props.id} className="text-base font-medium text-ink">
      {props.children}
    </h2>
  );
}
