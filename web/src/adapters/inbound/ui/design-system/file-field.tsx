import { type ChangeEvent, type JSX, useId } from "react";

import { cx, tw } from "./cx";

/** Props for `FileField`. */
export interface IFileFieldProps {
  /** Visible, already translated label. */
  readonly label: string;
  /** Translated help text, such as the allowed types and size. */
  readonly hint: string;
  /** Translated error text; marks the field invalid. */
  readonly error?: string;
  /** Comma-separated types the file picker offers. */
  readonly accept: string;
  /** Called with the chosen file, or null when the choice is cleared. */
  readonly onFileChange: (file: File | null) => void;
  /** Extra classes. */
  readonly className?: string;
}

const INPUT: string = tw(
  "min-h-9 w-full cursor-pointer rounded-md border border-control-line bg-raised px-3 py-1.5 text-sm text-ink file:mr-3 file:cursor-pointer file:rounded-md file:border-0 file:bg-accent-900 file:px-3 file:py-1 file:text-sm file:text-ink aria-invalid:border-critical max-md:min-h-target",
);

/**
 * File picker with a label, hint and error text, wired with `aria-describedby`.
 *
 * @param props - Label, hint, error, accepted types and the change handler.
 * @returns The rendered field.
 */
export function FileField(props: IFileFieldProps): JSX.Element {
  const { label, hint, error, accept, onFileChange, className } = props;
  const id = useId();
  const noteId = `${id}-note`;
  return (
    <div className={cx("flex min-w-0 flex-col gap-1.5", className)}>
      <label htmlFor={id} className="text-sm text-ink-2">
        {label}
      </label>
      <input
        id={id}
        type="file"
        accept={accept}
        className={INPUT}
        aria-invalid={error === undefined ? undefined : true}
        aria-describedby={noteId}
        onChange={(event: ChangeEvent<HTMLInputElement>): void => {
          onFileChange(event.target.files?.[0] ?? null);
        }}
      />
      <p
        id={noteId}
        className={cx("text-xs", error === undefined ? "text-ink-3" : "text-critical")}
      >
        {error ?? hint}
      </p>
    </div>
  );
}
