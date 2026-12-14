import type { ComponentPropsWithRef, JSX } from "react";

import { cx, tw } from "./cx";

/** Look of a card: `dashed` is for empty areas, `solid` for content. */
export type TCardTone = "solid" | "dashed";

/** Props for `Card`. */
export interface ICardProps extends ComponentPropsWithRef<"section"> {
  /** Look of the card; solid by default. */
  readonly tone?: TCardTone;
}

const TONES: Record<TCardTone, string> = {
  solid: tw("border-line bg-panel"),
  dashed: tw("border-dashed border-line-strong bg-transparent"),
};

/**
 * Bordered panel for a group of related content.
 *
 * @param props - Section props plus the tone.
 * @returns The rendered card.
 */
export function Card(props: ICardProps): JSX.Element {
  const { tone = "solid", className, ...rest } = props;
  return (
    <section className={cx("min-w-0 rounded-xl border p-5", TONES[tone], className)} {...rest} />
  );
}
