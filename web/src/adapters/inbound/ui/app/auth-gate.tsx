import { Navigate, useLocation } from "@tanstack/react-router";
import type { JSX, ReactNode } from "react";
import { useTranslation } from "react-i18next";

import { ApiError } from "../../../../domain/errors/api-error";
import { Button } from "../design-system/button";
import { ErrorNotice } from "../forms/error-notice";
import { CurrentUserProvider } from "./current-user";
import { useMeQuery } from "./queries";

/** Props for `AuthGate`. */
export interface IAuthGateProps {
  /** The signed-in part of the app. */
  readonly children: ReactNode;
}

/**
 * Lets the signed-in part of the app render only once the server has said who is signed in. When
 * nobody is, it sends the person to the sign-in page and remembers where they were going, in the
 * address and not in storage, so they come back to it afterwards.
 *
 * @param props - The app to protect.
 * @returns The app, a wait message, an error with a retry button, or a redirect.
 */
export function AuthGate(props: IAuthGateProps): JSX.Element {
  const { t } = useTranslation();
  const location = useLocation();
  const me = useMeQuery();

  if (me.isPending) {
    return (
      <p role="status" className="grid min-h-dvh place-items-center text-sm text-ink-2">
        {t("auth.checking")}
      </p>
    );
  }
  if (me.isError) {
    if (ApiError.is(me.error) && me.error.code === "not_signed_in") {
      // While the move to the sign-in page is under way this gate can still be mounted at the new
      // address; redirecting again from there would nest `next` inside itself without end.
      if (location.pathname.startsWith("/sign-in") || location.pathname.startsWith("/sign-up")) {
        return <></>;
      }
      return <Navigate to="/sign-in" search={{ next: location.href }} replace />;
    }
    return (
      <div className="mx-auto grid min-h-dvh max-w-md place-content-center gap-4 px-4">
        <ErrorNotice error={me.error} />
        <Button
          onClick={(): void => {
            void me.refetch();
          }}
        >
          {t("errors.retry")}
        </Button>
      </div>
    );
  }
  return <CurrentUserProvider me={me.data}>{props.children}</CurrentUserProvider>;
}
