import { useForm } from "@tanstack/react-form";
import { useQueryClient } from "@tanstack/react-query";
import { Link, useRouter, useSearch } from "@tanstack/react-router";
import { type ChangeEvent, type JSX, type SyntheticEvent, useEffect } from "react";
import { useTranslation } from "react-i18next";

import { TOKENS } from "../../../../application/services";
import { safeNextPath } from "../../../../domain/account/redirect";
import type { ApiError } from "../../../../domain/errors/api-error";
import { useService } from "../app/container-context";
import { useMeQuery } from "../app/queries";
import { Button } from "../design-system/button";
import { Card } from "../design-system/card";
import { ErrorNotice, retryAfterOf } from "../forms/error-notice";
import { FieldText } from "../forms/field-text";
import {
  type IFieldApi,
  type IFormActionsState,
  type IValueArg,
  selectActionsState,
} from "../forms/field-types";
import { firstFormError, submitWithErrors } from "../forms/form-errors";
import { useCountdown } from "../forms/use-countdown";
import { PublicPage } from "./public-page";

const FIELDS: readonly string[] = ["email", "password"];

/** What the sign-in form holds. */
interface ISignInValues {
  readonly email: string;
  readonly password: string;
}

const EMPTY_VALUES: ISignInValues = { email: "", password: "" };

/** Props for `SignInActions`. */
interface ISignInActionsProps {
  /** The form's current errors. */
  readonly errors: readonly unknown[];
  /** Whether a sign-in is in flight. */
  readonly submitting: boolean;
}

/**
 * The error message and the submit button. It is its own component because the button stays
 * off while a "too many attempts" countdown runs.
 *
 * @param props - The form's errors and whether it is submitting.
 * @returns The message and the button.
 */
function SignInActions(props: ISignInActionsProps): JSX.Element {
  const { errors, submitting } = props;
  const { t } = useTranslation();
  const error: ApiError | null = firstFormError(errors);
  const secondsLeft = useCountdown(retryAfterOf(error));
  return (
    <>
      {error === null ? null : <ErrorNotice error={error} secondsLeft={secondsLeft} />}
      <Button type="submit" variant="primary" disabled={submitting || secondsLeft > 0}>
        {submitting ? t("auth.signIn.submitting") : t("auth.signIn.submit")}
      </Button>
    </>
  );
}

/**
 * The sign-in page: email and password, with the server's refusals (wrong details, too many
 * attempts, an account that is waiting, rejected or switched off) shown in words.
 *
 * @returns The page.
 */
export function SignInScreen(): JSX.Element {
  const { t } = useTranslation();
  const signIn = useService(TOKENS.signIn);
  const queryClient = useQueryClient();
  const router = useRouter();
  const { next } = useSearch({ from: "/sign-in" });
  const me = useMeQuery();

  // Someone who is already signed in has no use for this page.
  useEffect((): void => {
    if (me.data !== undefined) {
      router.history.replace(safeNextPath(next));
    }
  }, [me.data, next, router]);

  const form = useForm({
    defaultValues: EMPTY_VALUES,
    validators: {
      onSubmitAsync: ({ value }: IValueArg<ISignInValues>): Promise<unknown> =>
        submitWithErrors(async (): Promise<void> => {
          await signIn.execute(value.email, value.password);
          // Drop anything cached for a previous person before the new session loads.
          queryClient.clear();
          router.history.push(safeNextPath(next));
        }, FIELDS),
    },
  });

  return (
    <PublicPage>
      <Card className="mt-4 w-full max-w-md p-6 md:mt-12">
        <h1 className="font-serif text-xl text-ink md:text-2xl">{t("auth.signIn.title")}</h1>
        <p className="mt-1 text-sm text-ink-2">{t("auth.signIn.description")}</p>
        <form
          method="post"
          noValidate
          className="mt-5 flex flex-col gap-4"
          onSubmit={(event: SyntheticEvent<HTMLFormElement>): void => {
            event.preventDefault();
            event.stopPropagation();
            void form.handleSubmit();
          }}
        >
          <form.Field name="email">
            {(field: IFieldApi<string>): JSX.Element => (
              <FieldText
                label={t("auth.fields.email")}
                type="email"
                name="email"
                autoComplete="username"
                inputMode="email"
                value={field.state.value}
                errors={field.state.meta.errors}
                onBlur={field.handleBlur}
                onChange={(event: ChangeEvent<HTMLInputElement>): void => {
                  field.handleChange(event.target.value);
                }}
              />
            )}
          </form.Field>
          <form.Field name="password">
            {(field: IFieldApi<string>): JSX.Element => (
              <FieldText
                label={t("auth.fields.password")}
                type="password"
                name="password"
                autoComplete="current-password"
                value={field.state.value}
                errors={field.state.meta.errors}
                onBlur={field.handleBlur}
                onChange={(event: ChangeEvent<HTMLInputElement>): void => {
                  field.handleChange(event.target.value);
                }}
              />
            )}
          </form.Field>
          <form.Subscribe selector={selectActionsState}>
            {({ errors, submitting }: IFormActionsState): JSX.Element => (
              <SignInActions errors={errors} submitting={submitting} />
            )}
          </form.Subscribe>
        </form>
        <p className="mt-5 text-sm text-ink-2">
          {t("auth.signIn.noAccount")}{" "}
          <Link to="/sign-up" className="text-link underline">
            {t("auth.signIn.join")}
          </Link>
        </p>
      </Card>
    </PublicPage>
  );
}
