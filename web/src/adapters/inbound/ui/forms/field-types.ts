/**
 * The part of a TanStack Form field that the app's render functions use. Describing it here (and
 * letting TanStack's own, much larger, field type satisfy it) keeps every form callback fully typed
 * without repeating the library's generics.
 */
export interface IFieldApi<TValue> {
  /** The field's state. */
  readonly state: {
    /** Current value. */
    readonly value: TValue;
    /** Validation state. */
    readonly meta: {
      /** Problems held for the field: the app's own checks and the server's. */
      readonly errors: readonly unknown[];
    };
  };
  /**
   * Sets the value.
   *
   * @param value - The new value.
   */
  handleChange(value: TValue): void;
  /** Marks the field as touched. */
  handleBlur(): void;
}

/** What the forms read from the form's state to draw the error message and the button. */
export interface IFormStateSlice {
  /** Problems for the form as a whole. */
  readonly errors: readonly unknown[];
  /** True while a submit is running. */
  readonly isSubmitting: boolean;
}

/** The pieces of form state the actions row needs. */
export interface IFormActionsState {
  /** Problems for the form as a whole. */
  readonly errors: readonly unknown[];
  /** True while a submit is running. */
  readonly submitting: boolean;
}

/**
 * Picks the pieces of form state the actions row needs.
 *
 * @param state - The form's state.
 * @returns Errors and the submitting flag.
 */
export function selectActionsState(state: IFormStateSlice): IFormActionsState {
  return { errors: state.errors, submitting: state.isSubmitting };
}
