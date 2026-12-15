import { useForm } from "@tanstack/react-form";
import { type ChangeEvent, type JSX, type SyntheticEvent } from "react";
import { useTranslation } from "react-i18next";

import { TOKENS } from "../../../../../application/services";
import { useService } from "../../app/container-context";
import { useShellActions } from "../../app/shell-actions";
import { Button } from "../../design-system/button";
import { Card } from "../../design-system/card";
import { ErrorNotice } from "../../forms/error-notice";
import { FieldText } from "../../forms/field-text";
import {
  type IFieldApi,
  type IFormActionsState,
  type IValueArg,
  selectActionsState,
} from "../../forms/field-types";
import { firstFormError, submitWithErrors } from "../../forms/form-errors";

/** What the password form holds. */
interface IPasswordValues {
  readonly currentPassword: string;
  readonly newPassword: string;
}

const EMPTY_VALUES: IPasswordValues = { currentPassword: "", newPassword: "" };
const FIELDS: readonly string[] = ["currentPassword", "newPassword"];

/**
 * Change the password. The server signs out every other device and keeps this one signed in.
 *
 * @returns The card.
 */
export function PasswordCard(): JSX.Element {
  const { t } = useTranslation();
  const changePassword = useService(TOKENS.changePassword);
  const shell = useShellActions();

  const form = useForm({
    defaultValues: EMPTY_VALUES,
    validators: {
      onSubmitAsync: ({ value }: IValueArg<IPasswordValues>): Promise<unknown> =>
        submitWithErrors(async (): Promise<void> => {
          await changePassword.execute(value.currentPassword, value.newPassword);
          form.reset();
          shell.notify("settings.password.changed");
        }, FIELDS),
    },
  });

  const password = (
    name: keyof IPasswordValues,
    label: string,
    autoComplete: string,
    hint?: string,
  ): JSX.Element => (
    <form.Field name={name}>
      {(field: IFieldApi<string>): JSX.Element => (
        <FieldText
          label={label}
          name={name}
          type="password"
          autoComplete={autoComplete}
          {...(hint === undefined ? {} : { hint })}
          value={field.state.value}
          errors={field.state.meta.errors}
          onBlur={field.handleBlur}
          onChange={(event: ChangeEvent<HTMLInputElement>): void => {
            field.handleChange(event.target.value);
          }}
        />
      )}
    </form.Field>
  );

  return (
    <Card aria-labelledby="password-title">
      <h2 id="password-title" className="font-serif text-lg text-ink">
        {t("settings.password.title")}
      </h2>
      <p className="mt-1 mb-4 text-sm text-ink-2">{t("settings.password.description")}</p>
      <form
        method="post"
        noValidate
        className="flex max-w-md flex-col gap-4"
        onSubmit={(event: SyntheticEvent<HTMLFormElement>): void => {
          event.preventDefault();
          event.stopPropagation();
          void form.handleSubmit();
        }}
      >
        {password("currentPassword", t("settings.password.current"), "current-password")}
        {password(
          "newPassword",
          t("auth.fields.newPassword"),
          "new-password",
          t("auth.fields.passwordHint"),
        )}
        <form.Subscribe selector={selectActionsState}>
          {({ errors, submitting }: IFormActionsState): JSX.Element => {
            const error = firstFormError(errors);
            return (
              <>
                {error === null ? null : <ErrorNotice error={error} />}
                <Button
                  type="submit"
                  variant="primary"
                  disabled={submitting}
                  className="self-start"
                >
                  {submitting ? t("settings.password.saving") : t("settings.password.submit")}
                </Button>
              </>
            );
          }}
        </form.Subscribe>
      </form>
    </Card>
  );
}
