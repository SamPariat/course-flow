import { type ComponentPropsWithRef, type JSX, useId } from "react";

import { cx, tw } from "./cx";

/** Props for `TextAreaField`. */
export interface ITextAreaFieldProps extends Omit<ComponentPropsWithRef<"textarea">, "id"> {
  /** Visible, already translated label. */
  readonly label: string;
  /** Optional translated help text under the field. */
  readonly hint?: string;
  /** Optional translated error text; marks the field invalid. */
  readonly error?: string;
}

const AREA: string = tw(
  "min-h-20 w-full rounded-md border border-control-line bg-raised px-3 py-2 text-sm text-ink placeholder:text-ink-3 aria-invalid:border-critical",
);

/**
 * Labelled multi-line input with optional hint and error text, wired with `aria-describedby`.
 *
 * @param props - Textarea props plus label, hint and error.
 * @returns The rendered field.
 */
export function TextAreaField(props: ITextAreaFieldProps): JSX.Element {
  const { label, hint, error, className, ...rest } = props;
  const id = useId();
  const noteId = `${id}-note`;
  const note = error ?? hint;
  return (
    <div className="flex min-w-0 flex-col gap-1.5">
      <label htmlFor={id} className="text-sm text-ink-2">
        {label}
      </label>
      <textarea
        id={id}
        className={cx(AREA, className)}
        aria-invalid={error === undefined ? undefined : true}
        aria-describedby={note === undefined ? undefined : noteId}
        {...rest}
      />
      {note === undefined ? null : (
        <p
          id={noteId}
          className={cx("text-xs", error === undefined ? "text-ink-3" : "text-critical")}
        >
          {note}
        </p>
      )}
    </div>
  );
}
