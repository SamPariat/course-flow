import { useForm } from "@tanstack/react-form";
import { useQuery } from "@tanstack/react-query";
import { type ChangeEvent, type JSX, type SyntheticEvent, useState } from "react";
import { useTranslation } from "react-i18next";

import { TOKENS } from "../../../../application/services";
import type { IPaymentSettingsForm } from "../../../../application/use-cases/payment-settings";
import {
  type IPaymentInfo,
  SIGNUP_MODES,
  type TSignupMode,
} from "../../../../domain/account/types";
import { isValidUpiId, problem } from "../../../../domain/account/validation";
import { useService } from "../app/container-context";
import { useShellActions } from "../app/shell-actions";
import { PayCard } from "../auth/pay-card";
import { Button } from "../design-system/button";
import { Card } from "../design-system/card";
import { type ISelectOption, Select } from "../design-system/select";
import { ErrorNotice } from "../forms/error-notice";
import { FieldText } from "../forms/field-text";
import {
  type IFieldApi,
  type IFormActionsState,
  type IValueArg,
  selectActionsState,
} from "../forms/field-types";
import { firstFormError, submitWithErrors } from "../forms/form-errors";
import { AdminPage } from "./admin-page";

const MODE_KEYS = {
  invite_only: "admin.payment.modes.invite_only",
  request_only: "admin.payment.modes.request_only",
  both: "admin.payment.modes.both",
} as const satisfies Record<TSignupMode, string>;

const FIELDS: readonly string[] = ["upiId", "payeeName", "amountInr", "paymentNote", "signupMode"];

const SETTINGS_KEY = ["admin", "payment-settings"] as const;

/** Props for `PaymentForm`. */
interface IPaymentFormProps {
  /** The saved settings the form starts from. */
  readonly saved: IPaymentInfo;
  /** Called with the saved settings the server answered with. */
  readonly onSaved: (saved: IPaymentInfo) => void;
}

/**
 * The payment settings form. The QR preview beside it is the server's, drawn from the last
 * saved values, so what is shown is exactly what people will scan.
 *
 * @param props - The saved settings and the saved handler.
 * @returns The form.
 */
function PaymentForm(props: IPaymentFormProps): JSX.Element {
  const { saved, onSaved } = props;
  const { t } = useTranslation();
  const save = useService(TOKENS.savePaymentSettings);
  const shell = useShellActions();

  const initial: IPaymentSettingsForm = {
    upiId: saved.upiId ?? "",
    payeeName: saved.payeeName ?? "",
    amountInr: saved.amountInr ?? "",
    paymentNote: saved.paymentNote ?? "",
    signupMode: saved.signupMode,
  };
  const form = useForm({
    defaultValues: initial,
    validators: {
      onSubmitAsync: ({ value }: IValueArg<IPaymentSettingsForm>): Promise<unknown> =>
        submitWithErrors(async (): Promise<void> => {
          onSaved(await save.execute(value));
          shell.notify("admin.payment.saved");
        }, FIELDS),
    },
  });

  const text = (
    name: "upiId" | "payeeName" | "amountInr" | "paymentNote",
    label: string,
    hint: string,
    inputMode?: "decimal",
  ): JSX.Element => (
    <form.Field
      name={name}
      validators={
        name === "upiId"
          ? {
              onChange: ({ value }: IValueArg<string>): unknown =>
                value.trim() === "" || isValidUpiId(value.trim())
                  ? undefined
                  : problem("upi_id", "invalid_upi_id"),
            }
          : {}
      }
    >
      {(field: IFieldApi<string>): JSX.Element => (
        <FieldText
          label={label}
          hint={hint}
          name={name}
          type="text"
          autoComplete="off"
          {...(inputMode === undefined ? {} : { inputMode })}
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
      {text("upiId", t("admin.payment.upiId"), t("admin.payment.upiIdHint"))}
      {text("payeeName", t("admin.payment.payee"), t("admin.payment.payeeHint"))}
      {text("amountInr", t("admin.payment.amount"), t("admin.payment.amountHint"), "decimal")}
      {text("paymentNote", t("admin.payment.note"), t("admin.payment.noteHint"))}
      <form.Field name="signupMode">
        {(field: IFieldApi<TSignupMode>): JSX.Element => (
          <div className="flex flex-col gap-1.5">
            <span className="text-sm text-ink-2">{t("admin.payment.mode")}</span>
            <Select
              label={t("admin.payment.mode")}
              value={field.state.value}
              options={SIGNUP_MODES.map((mode: TSignupMode): ISelectOption => ({
                value: mode,
                label: t(MODE_KEYS[mode]),
              }))}
              onValueChange={(value: string): void => {
                const chosen = SIGNUP_MODES.find((item: TSignupMode): boolean => item === value);
                if (chosen !== undefined) {
                  field.handleChange(chosen);
                }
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
              <Button type="submit" variant="primary" disabled={submitting} className="self-start">
                {submitting ? t("admin.payment.saving") : t("admin.payment.save")}
              </Button>
            </>
          );
        }}
      </form.Subscribe>
    </form>
  );
}

/**
 * Payment settings: UPI ID, payee, amount (may be blank), note and the sign-up mode, with the
 * server's QR as a live preview of what is saved.
 *
 * @returns The screen.
 */
export function PaymentScreen(): JSX.Element {
  const { t } = useTranslation();
  const get = useService(TOKENS.getPaymentSettings);
  const [latest, setLatest] = useState<IPaymentInfo | null>(null);
  const settings = useQuery({
    queryKey: SETTINGS_KEY,
    queryFn: (): Promise<IPaymentInfo> => get.execute(),
  });
  const current = latest ?? settings.data;

  return (
    <AdminPage
      permission="settings:manage"
      titleKey="admin.payment.title"
      descriptionKey="admin.payment.description"
    >
      {settings.isPending ? (
        <p role="status" className="text-sm text-ink-2">
          {t("admin.loading")}
        </p>
      ) : null}
      {settings.isError ? <ErrorNotice error={settings.error} /> : null}
      {current === undefined ? null : (
        <div className="grid min-w-0 gap-5 md:grid-cols-[minmax(0,1fr)_minmax(0,20rem)] md:items-start">
          <Card aria-labelledby="payment-form-title">
            <h2 id="payment-form-title" className="mb-4 font-serif text-lg text-ink">
              {t("admin.payment.formTitle")}
            </h2>
            <PaymentForm
              saved={current}
              onSaved={(value: IPaymentInfo): void => {
                setLatest(value);
              }}
            />
          </Card>
          <div aria-live="polite">
            <PayCard info={current} heading="h2" />
          </div>
        </div>
      )}
    </AdminPage>
  );
}
