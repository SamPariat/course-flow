import type {
  IAccessRequestInput,
  IInviteSignUpInput,
  IMe,
  IPaymentInfo,
} from "../../domain/account/types";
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
  /**
   * Creates it with the collaborators it needs.
   *
   * @param signup - Gateway for joining.
   */
  public constructor(private readonly signup: ISignupGateway) {}

  /**
   * Runs it.
   *
   * @returns The result.
   */
  public async execute(): Promise<IPaymentInfo> {
    return this.signup.info();
  }
}

/** Sends a pay-to-join request after checking it the way the server will. */
export class RequestAccess {
  /**
   * Creates it with the collaborators it needs.
   *
   * @param signup - Gateway for joining.
   */
  public constructor(private readonly signup: ISignupGateway) {}

  /**
   * Runs it.
   *
   * @param input - What the person filled in.
   * @returns Resolves when it is done.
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
  /**
   * Creates it with the collaborators it needs.
   *
   * @param signup - Gateway for joining.
   * @param i18n - Switches the interface language.
   */
  public constructor(
    private readonly signup: ISignupGateway,
    private readonly i18n: II18n,
  ) {}

  /**
   * Runs it.
   *
   * @param input - What the person filled in.
   * @returns The result.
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
