import type { IPaymentInfo, IPaymentSettingsInput, TSignupMode } from "../../domain/account/types";
import {
  checkAmount,
  isValidUpiId,
  MAX_DISPLAY_NAME_LENGTH,
  MAX_PAYMENT_NOTE_LENGTH,
  problem,
} from "../../domain/account/validation";
import { ApiError, type IFieldProblem } from "../../domain/errors/api-error";
import type { IPaymentSettingsGateway } from "../ports/i-payment-settings-gateway";

/** The form as typed: every field is text, blank means "not set". */
export interface IPaymentSettingsForm {
  /** UPI ID. */
  readonly upiId: string;
  /** Payee name. */
  readonly payeeName: string;
  /** Amount in rupees. */
  readonly amountInr: string;
  /** Payment note. */
  readonly paymentNote: string;
  /** Sign-up mode. */
  readonly signupMode: TSignupMode;
}

/**
 * Blank text becomes null.
 *
 * @param value - Text as typed.
 * @returns Trimmed text, or null when blank.
 */
function blankToNull(value: string): string | null {
  const trimmed = value.trim();
  return trimmed === "" ? null : trimmed;
}

/** Reads the saved payment settings. */
export class GetPaymentSettings {
  /**
   * Creates it with the collaborators it needs.
   *
   * @param gateway - Gateway the data comes from or goes to.
   */
  public constructor(private readonly gateway: IPaymentSettingsGateway) {}

  /**
   * Runs it.
   *
   * @returns The result.
   */
  public async execute(): Promise<IPaymentInfo> {
    return this.gateway.get();
  }
}

/** Saves the payment settings after checking them the way the server will. */
export class SavePaymentSettings {
  /**
   * Creates it with the collaborators it needs.
   *
   * @param gateway - Gateway the data comes from or goes to.
   */
  public constructor(private readonly gateway: IPaymentSettingsGateway) {}

  /**
   * Runs it.
   *
   * @param form - The form to send.
   * @returns The result.
   */
  public async execute(form: IPaymentSettingsForm): Promise<IPaymentInfo> {
    const input: IPaymentSettingsInput = {
      upiId: blankToNull(form.upiId),
      payeeName: blankToNull(form.payeeName),
      amountInr: blankToNull(form.amountInr),
      paymentNote: blankToNull(form.paymentNote),
      signupMode: form.signupMode,
    };
    const found: IFieldProblem[] = [];
    if (input.upiId !== null && !isValidUpiId(input.upiId)) {
      found.push(problem("upi_id", "invalid_upi_id"));
    }
    if (input.payeeName !== null && input.payeeName.length > MAX_DISPLAY_NAME_LENGTH) {
      found.push(problem("payee_name", "string_too_long", { max_length: MAX_DISPLAY_NAME_LENGTH }));
    }
    if (input.paymentNote !== null && input.paymentNote.length > MAX_PAYMENT_NOTE_LENGTH) {
      found.push(
        problem("payment_note", "string_too_long", { max_length: MAX_PAYMENT_NOTE_LENGTH }),
      );
    }
    const amount = checkAmount("amount_inr", form.amountInr);
    if (amount !== null) {
      found.push(amount);
    }
    if (found.length > 0) {
      throw ApiError.validation(found);
    }
    return this.gateway.save(input);
  }
}
