import type {
  IAccessRequestInput,
  IInviteSignUpInput,
  IMe,
  IPaymentInfo,
} from "../../domain/account/types";

/** Port for joining: the public sign-up page and its two ways in. */
export interface ISignupGateway {
  /**
   * Reads how people may join and what to pay.
   *
   * @returns Sign-up mode and payment details.
   */
  info(): Promise<IPaymentInfo>;

  /**
   * Sends a pay-to-join request.
   *
   * @param input - The form, with the optional screenshot.
   * @returns Resolves once the server has taken the request.
   */
  requestAccess(input: IAccessRequestInput): Promise<void>;

  /**
   * Creates an account with an invite code and signs in.
   *
   * @param input - Code, email, name and password.
   * @returns The new, signed-in person.
   */
  signUpWithInvite(input: IInviteSignUpInput): Promise<IMe>;
}
