import type { JSX } from "react";
import { useTranslation } from "react-i18next";

import type { ApiError } from "../../../../domain/errors/api-error";
import { describeError } from "./error-messages";

/** Props for `ErrorNotice`. */
export interface IErrorNoticeProps {
  /** What went wrong. */
  readonly error: unknown;
  /** Seconds left before trying again is allowed; shown for rate-limit errors. */
  readonly secondsLeft?: number;
  /** Extra classes. */
  readonly className?: string;
}

/**
 * Message for a failed request. It is announced by screen readers when it appears and tells the
 * person what to do next. Errors the app has no message for show the request id instead.
 *
 * @param props - The error and an optional countdown.
 * @returns The notice.
 */
export function ErrorNotice(props: IErrorNoticeProps): JSX.Element {
  const { error, secondsLeft = 0, className } = props;
  const { t } = useTranslation();
  const text = describeError(error, t);
  return (
    <div
      role="alert"
      className={`rounded-md border border-critical bg-raised px-3 py-2 text-sm text-ink ${className ?? ""}`}
    >
      <p>{text.message}</p>
      {secondsLeft > 0 ? (
        <p className="mt-1 text-ink-2">{t("apiErrors.retryIn", { seconds: secondsLeft })}</p>
      ) : null}
      {text.reference === null ? null : (
        <p className="mt-1 text-ink-2">{t("apiErrors.reference", { id: text.reference })}</p>
      )}
    </div>
  );
}

/**
 * Reads how long to wait from an error, for the countdown.
 *
 * @param error - An error, or null.
 * @returns Seconds, or null when the error says nothing about waiting.
 */
export function retryAfterOf(error: ApiError | null): number | null {
  return error?.retryAfterSeconds ?? null;
}
