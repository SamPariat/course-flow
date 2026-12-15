import { useForm } from "@tanstack/react-form";
import { type ChangeEvent, type JSX, type SyntheticEvent } from "react";
import { useTranslation } from "react-i18next";

import { TOKENS } from "../../../../application/services";
import { checkProofFile, PROOF_TYPES } from "../../../../domain/account/validation";
import { useService } from "../app/container-context";
import { Button } from "../design-system/button";
import { FileField } from "../design-system/file-field";
import { TextAreaField } from "../design-system/text-area-field";
import { describeFieldProblem } from "../forms/error-messages";
import { ErrorNotice } from "../forms/error-notice";
import { FieldText } from "../forms/field-text";
import {
  type IFieldApi,
  type IFormActionsState,
  type ITextAttributes,
  type IValueArg,
  selectActionsState,
} from "../forms/field-types";
import { firstFieldProblem, firstFormError, submitWithErrors } from "../forms/form-errors";

/** What the request form holds. */
interface IRequestValues {
  readonly displayName: string;
  readonly email: string;
  readonly password: string;
  readonly upiReference: string;
  readonly message: string;
  readonly proof: File | null;
  readonly website: string;
}

const EMPTY_VALUES: IRequestValues = {
  displayName: "",
  email: "",
  password: "",
  upiReference: "",
  message: "",
  proof: null,
  website: "",
};

const FIELDS: readonly string[] = [
  "displayName",
  "email",
  "password",
  "upiReference",
  "message",
  "proof",
];

/** Props for `RequestAccessForm`. */
export interface IRequestAccessFormProps {
  /** Called once the server has taken the request. */
  readonly onSent: () => void;
}

/**
 * The pay-to-join form: name, email, password, the payment reference, an optional screenshot and
 * message. The screenshot is checked here (JPEG or PNG, at most 5 MB) and again by the server. A
 * hidden field catches bots; people never see or reach it.
 *
 * @param props - Called when the request is sent.
 * @returns The form.
 */
export function RequestAccessForm(props: IRequestAccessFormProps): JSX.Element {
  const { onSent } = props;
  const { t } = useTranslation();
  const requestAccess = useService(TOKENS.requestAccess);

  const form = useForm({
    defaultValues: EMPTY_VALUES,
    validators: {
      onSubmitAsync: ({ value }: IValueArg<IRequestValues>): Promise<unknown> =>
        submitWithErrors(async (): Promise<void> => {
          await requestAccess.execute(value);
          onSent();
        }, FIELDS),
    },
  });

  const text = (
    name: "displayName" | "email" | "password" | "upiReference",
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
      {text("upiReference", t("signup.request.utr"), {
        type: "text",
        autoComplete: "off",
        hint: t("signup.request.utrHint"),
      })}
      <form.Field
        name="proof"
        validators={{
          onChange: ({ value }: IValueArg<File | null>): unknown =>
            value === null ? undefined : checkProofFile("proof", value),
        }}
      >
        {(field: IFieldApi<File | null>): JSX.Element => {
          const problem = firstFieldProblem(field.state.meta.errors);
          return (
            <FileField
              label={t("signup.request.proof")}
              hint={t("signup.request.proofHint")}
              accept={PROOF_TYPES.join(",")}
              {...(problem === null
                ? {}
                : { error: describeFieldProblem(problem.code, problem.params, t) })}
              onFileChange={(file: File | null): void => {
                field.handleChange(file);
              }}
            />
          );
        }}
      </form.Field>
      <form.Field name="message">
        {(field: IFieldApi<string>): JSX.Element => {
          const problem = firstFieldProblem(field.state.meta.errors);
          return (
            <TextAreaField
              label={t("signup.request.message")}
              name="message"
              rows={3}
              autoComplete="off"
              value={field.state.value}
              {...(problem === null
                ? {}
                : { error: describeFieldProblem(problem.code, problem.params, t) })}
              onBlur={field.handleBlur}
              onChange={(event: ChangeEvent<HTMLTextAreaElement>): void => {
                field.handleChange(event.target.value);
              }}
            />
          );
        }}
      </form.Field>
      <form.Field name="website">
        {(field: IFieldApi<string>): JSX.Element => (
          // Honeypot: off-screen, hidden from assistive technology and the tab order. A person
          // never fills it in; a bot that does is told "sent" and ignored by the server.
          <div
            aria-hidden="true"
            className="absolute top-auto left-[-10000px] h-px w-px overflow-hidden"
          >
            <input
              type="text"
              name="website"
              tabIndex={-1}
              autoComplete="off"
              value={field.state.value}
              onChange={(event: ChangeEvent<HTMLInputElement>): void => {
                field.handleChange(event.target.value);
              }}
            />
          </div>
        )}
      </form.Field>
      <form.Subscribe selector={selectActionsState}>
        {({ errors, submitting }: IFormActionsState): JSX.Element => {
          const error = firstFormError(errors);
          return (
            <>
              {error === null ? null : <ErrorNotice error={error} />}
              <Button type="submit" variant="primary" disabled={submitting}>
                {submitting ? t("signup.request.sending") : t("signup.request.submit")}
              </Button>
            </>
          );
        }}
      </form.Subscribe>
    </form>
  );
}
