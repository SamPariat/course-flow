import type { IAccessRequestInput, IInviteSignUpInput, IMe, IPaymentInfo } from "../../domain/account/types";
import {
  checkDisplayName,
  checkEmail,
  checkNewPassword,
  checkProofFile,
  checkRequired,
  checkUtr,
  MAX_MESSAGE_LENGTH,
  problem,
} from "../../domain/account/validation";
import { ApiError, type IFieldProblem } from "../../domain/errors/api-error";
import type { II18n } from "../ports/i-i18n";
import type { ISignupGateway } from "../ports/i-signup-gateway";

/**
 * Collects the problems that are set.
 *
 * @param problems - Candidate problems.
 * @returns Only the ones that are not null.
 */
function present(problems: readonly (IFieldProblem | null)[]): readonly IFieldProblem[] {
  return problems.filter((item: IFieldProblem | null): item is IFieldProblem => item !== null);
}

/** Reads how people may join and what to pay. */
export class LoadSignupInfo {
  public constructor(private readonly signup: ISignupGateway) {}

  /**
   * Loads the public sign-up information.
   *
   * @returns Sign-up mode and payment details.
   */
  public async execute(): Promise<IPaymentInfo> {
    return this.signup.info();
  }
}

/** Sends a pay-to-join request after checking it the way the server will. */
export class RequestAccess {
  public constructor(private readonly signup: ISignupGateway) {}

  /**
   * Sends the request.
   *
   * @param input - The form.
   * @returns Resolves once the server has taken it.
   * @throws {ApiError} A validation error, or the server's refusal.
   */
  public async execute(input: IAccessRequestInput): Promise<void> {
    const found = present([
      checkDisplayName("display_name", input.displayName),
      checkEmail("email", input.email),
      checkNewPassword("password", input.password),
      checkUtr("upi_reference", input.upiReference),
      input.message.length > MAX_MESSAGE_LENGTH
        ? problem("message", "string_too_long", { max_length: MAX_MESSAGE_LENGTH })
        : null,
      input.proof === null ? null : checkProofFile("proof", input.proof),
    ]);
    if (found.length > 0) {
      throw ApiError.validation(found);
    }
    await this.signup.requestAccess(input);
  }
}

/** Joins with an invite code and switches to the saved language. */
export class SignUpWithInvite {
  public constructor(
    private readonly signup: ISignupGateway,
    private readonly i18n: II18n,
  ) {}

  /**
   * Creates the account and signs in.
   *
   * @param input - Code, email, name and password.
   * @returns The new, signed-in person.
   * @throws {ApiError} A validation error, `invite_invalid`, `email_taken`, or another refusal.
   */
  public async execute(input: IInviteSignUpInput): Promise<IMe> {
    const found = present([
      checkRequired("invite_code", input.inviteCode),
      checkEmail("email", input.email),
      checkDisplayName("display_name", input.displayName),
      checkNewPassword("password", input.password),
    ]);
    if (found.length > 0) {
      throw ApiError.validation(found);
    }
    const me = await this.signup.signUpWithInvite({
      ...input,
      inviteCode: input.inviteCode.trim(),
    });
    await this.i18n.changeLanguage(me.locale);
    return me;
  }
}
