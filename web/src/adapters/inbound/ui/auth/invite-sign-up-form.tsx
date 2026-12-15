import { useForm } from "@tanstack/react-form";
import { useQueryClient } from "@tanstack/react-query";
import { useRouter } from "@tanstack/react-router";
import type { ChangeEvent, JSX, SyntheticEvent } from "react";
import { useTranslation } from "react-i18next";

import { TOKENS } from "../../../../application/services";
import { useService } from "../app/container-context";
import { Button } from "../design-system/button";
import { ErrorNotice } from "../forms/error-notice";
import { FieldText } from "../forms/field-text";
import {
  type IFieldApi,
  type IFormActionsState,
  type ITextAttributes,
  type IValueArg,
  selectActionsState,
} from "../forms/field-types";
import { firstFormError, submitWithErrors } from "../forms/form-errors";

/** What the invite form holds. */
interface IInviteValues {
  readonly inviteCode: string;
  readonly email: string;
  readonly displayName: string;
  readonly password: string;
}

const EMPTY_VALUES: IInviteValues = { inviteCode: "", email: "", displayName: "", password: "" };
const FIELDS: readonly string[] = ["inviteCode", "email", "displayName", "password"];

/**
 * "Have an invite code?": makes an active account straight away and signs in. The code is only
 * ever held in this form and sent in the request body; it is never put in a URL or logged.
 *
 * @returns The form.
 */
export function InviteSignUpForm(): JSX.Element {
  const { t } = useTranslation();
  const signUp = useService(TOKENS.signUpWithInvite);
  const queryClient = useQueryClient();
  const router = useRouter();

  const form = useForm({
    defaultValues: EMPTY_VALUES,
    validators: {
      onSubmitAsync: ({ value }: IValueArg<IInviteValues>): Promise<unknown> =>
        submitWithErrors(async (): Promise<void> => {
          await signUp.execute(value);
          queryClient.clear();
          router.history.push("/");
        }, FIELDS),
    },
  });

  const text = (
    name: keyof IInviteValues,
    label: string,
    attributes: ITextAttributes,
  ): JSX.Element => (
    <form.Field name={name}>
      {(field: IFieldApi<string>): JSX.Element => (
        <FieldText
          label={label}
          name={name}
          type={attributes.type}
          autoComplete={attributes.autoComplete}
          {...(attributes.inputMode === undefined ? {} : { inputMode: attributes.inputMode })}
          {...(attributes.hint === undefined ? {} : { hint: attributes.hint })}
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
    <form
      method="post"
      noValidate
      className="flex flex-col gap-4"
      onSubmit={(event: SyntheticEvent<HTMLFormElement>): void => {
        event.preventDefault();
        event.stopPropagation();
        void form.handleSubmit();
      }}
    >
      {text("inviteCode", t("signup.invite.code"), { type: "text", autoComplete: "off" })}
      {text("displayName", t("auth.fields.displayName"), { type: "text", autoComplete: "name" })}
      {text("email", t("auth.fields.email"), {
        type: "email",
        autoComplete: "email",
        inputMode: "email",
      })}
      {text("password", t("auth.fields.newPassword"), {
        type: "password",
        autoComplete: "new-password",
        hint: t("auth.fields.passwordHint"),
      })}
      <form.Subscribe selector={selectActionsState}>
        {({ errors, submitting }: IFormActionsState): JSX.Element => {
          const error = firstFormError(errors);
          return (
            <>
              {error === null ? null : <ErrorNotice error={error} />}
              <Button type="submit" variant="primary" disabled={submitting}>
                {submitting ? t("signup.invite.submitting") : t("signup.invite.submit")}
              </Button>
            </>
          );
        }}
      </form.Subscribe>
    </form>
  );
}
