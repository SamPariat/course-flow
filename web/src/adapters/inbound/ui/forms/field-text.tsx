import type { JSX } from "react";
import { useTranslation } from "react-i18next";

import { type ITextFieldProps, TextField } from "../design-system/text-field";
import { describeFieldProblem } from "./error-messages";
import { firstFieldProblem } from "./form-errors";

/** Props for `FieldText`. */
export interface IFieldTextProps extends Omit<ITextFieldProps, "error"> {
  /** The field's `state.meta.errors` from TanStack Form. */
  readonly errors: readonly unknown[];
}

/**
 * `TextField` that shows the first problem TanStack Form holds for the field, translated.
 *
 * @param props - Text field props plus the field's errors.
 * @returns The field.
 */
export function FieldText(props: IFieldTextProps): JSX.Element {
  const { errors, ...rest } = props;
  const { t } = useTranslation();
  const problem = firstFieldProblem(errors);
  const message =
    problem === null ? undefined : describeFieldProblem(problem.code, problem.params, t);
  return message === undefined ? <TextField {...rest} /> : <TextField {...rest} error={message} />;
}
