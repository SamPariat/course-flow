import {
  ApiError,
  type IFieldProblem,
  VALIDATION_ERROR_CODE,
} from "../../../../domain/errors/api-error";

/** Errors to hand back to TanStack Form from a submit: one for the whole form, one per field. */
export interface IFormErrors {
  /** Problem with the form as a whole, such as a wrong password. */
  readonly form?: FormFailure;
  /** Problems by form field name. */
  readonly fields: Readonly<Record<string, IFieldProblem>>;
}

/**
 * Turns a server path such as `display_name` into the form field name `displayName`.
 *
 * @param path - Path from the server's error shape.
 * @returns The camelCase field name.
 */
export function pathToFieldName(path: string): string {
  return path.replace(/_(?<letter>[a-z])/gu, (_match: string, letter: string): string =>
    letter.toUpperCase(),
  );
}

/**
 * Tells whether a value is a field problem; TanStack Form keeps whatever a validator returned.
 *
 * @param value - An entry of a field's `errors`.
 * @returns True for a field problem.
 */
export function isFieldProblem(value: unknown): value is IFieldProblem {
  return (
    typeof value === "object" &&
    value !== null &&
    "path" in value &&
    "code" in value &&
    "params" in value
  );
}

/**
 * Picks the first field problem from a field's errors.
 *
 * @param errors - `field.state.meta.errors`.
 * @returns The problem, or null.
 */
export function firstFieldProblem(errors: readonly unknown[]): IFieldProblem | null {
  for (const entry of errors) {
    if (isFieldProblem(entry)) {
      return entry;
    }
  }
  return null;
}

/**
 * Carries a form-level `ApiError` through TanStack Form. The library treats any error object that
 * has a `fields` property as its own "global validation result" and would drop the message, so
 * the error is wrapped in an object without that property.
 */
export class FormFailure {
  /**
   * Wraps the error.
   *
   * @param error - The error to show above the form's button.
   */
  public constructor(public readonly error: ApiError) {}
}

/**
 * Picks the first form-level `ApiError` from a form's errors.
 *
 * @param errors - `form.state.errors`.
 * @returns The error, or null.
 */
export function firstFormError(errors: readonly unknown[]): ApiError | null {
  for (const entry of errors) {
    if (entry instanceof FormFailure) {
      return entry.error;
    }
  }
  return null;
}

/**
 * Sorts a thrown error into form-level and field-level problems.
 *
 * @param error - Whatever the submit threw.
 * @param fieldNames - The names of the form's own fields; problems for other paths become a
 *   form-level validation message so nothing is lost.
 * @returns What to give back to the form.
 */
export function toFormErrors(error: unknown, fieldNames: readonly string[]): IFormErrors {
  if (!ApiError.is(error)) {
    return {
      form: new FormFailure(new ApiError({ status: 0, code: "unexpected_response" })),
      fields: {},
    };
  }
  const fields: Record<string, IFieldProblem> = {};
  let stray = false;
  for (const item of error.fields) {
    const name = pathToFieldName(item.path);
    if (fieldNames.includes(name)) {
      fields[name] ??= item;
    } else {
      stray = true;
    }
  }
  const hasFields = Object.keys(fields).length > 0;
  if (error.code === VALIDATION_ERROR_CODE && hasFields && !stray) {
    return { fields };
  }
  return { form: new FormFailure(error), fields };
}

/**
 * Runs a submit and returns what TanStack Form's `onSubmitAsync` validator expects: nothing when
 * it worked, or the errors to show.
 *
 * @param action - The work to do on submit.
 * @param fieldNames - The names of the form's own fields.
 * @returns Undefined on success, otherwise the errors.
 */
export async function submitWithErrors(
  action: () => Promise<void>,
  fieldNames: readonly string[],
): Promise<IFormErrors | undefined> {
  try {
    await action();
    return undefined;
  } catch (error: unknown) {
    return toFormErrors(error, fieldNames);
  }
}
