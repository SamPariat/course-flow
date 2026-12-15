import type { IMe } from "../../domain/account/types";
import { checkNewPassword, checkRequired } from "../../domain/account/validation";
import { ApiError, type IFieldProblem } from "../../domain/errors/api-error";
import type { IAuthGateway } from "../ports/i-auth-gateway";
import type { II18n } from "../ports/i-i18n";

/**
 * Throws a validation error when there are problems.
 *
 * @param problems - Problems found, `null` entries are skipped.
 * @throws {ApiError} A 422 `validation_error` carrying every problem.
 */
function failOnProblems(problems: readonly (IFieldProblem | null)[]): void {
  const found = problems.filter(
    (item: IFieldProblem | null): item is IFieldProblem => item !== null,
  );
  if (found.length > 0) {
    throw ApiError.validation(found);
  }
}

/** Asks who is signed in and makes the app speak their saved language. */
export class LoadCurrentUser {
  /**
   * Creates it with the collaborators it needs.
   *
   * @param auth - Gateway for sign-in and the session.
   * @param i18n - Switches the interface language.
   */
  public constructor(
    private readonly auth: IAuthGateway,
    private readonly i18n: II18n,
  ) {}

  /**
   * Runs it.
   *
   * @returns The result.
   */
  public async execute(): Promise<IMe> {
    const me = await this.auth.currentUser();
    await this.i18n.changeLanguage(me.locale);
    return me;
  }
}

/** Signs in and switches to the saved language. */
export class SignIn {
  /**
   * Creates it with the collaborators it needs.
   *
   * @param auth - Gateway for sign-in and the session.
   * @param i18n - Switches the interface language.
   */
  public constructor(
    private readonly auth: IAuthGateway,
    private readonly i18n: II18n,
  ) {}

  /**
   * Runs it.
   *
   * @param email - Email as typed.
   * @param password - Password as typed.
   * @returns The result.
   */
  public async execute(email: string, password: string): Promise<IMe> {
    failOnProblems([checkRequired("email", email), checkRequired("password", password)]);
    const me = await this.auth.signIn(email.trim(), password);
    await this.i18n.changeLanguage(me.locale);
    return me;
  }
}

/** Signs out on this device. */
export class SignOut {
  /**
   * Creates it with the collaborators it needs.
   *
   * @param auth - Gateway for sign-in and the session.
   */
  public constructor(private readonly auth: IAuthGateway) {}

  /**
   * Runs it.
   *
   * @returns Resolves when it is done.
   */
  public async execute(): Promise<void> {
    await this.auth.signOut();
  }
}

/** Signs out on every device. */
export class SignOutEverywhere {
  /**
   * Creates it with the collaborators it needs.
   *
   * @param auth - Gateway for sign-in and the session.
   */
  public constructor(private readonly auth: IAuthGateway) {}

  /**
   * Runs it.
   *
   * @returns Resolves when it is done.
   */
  public async execute(): Promise<void> {
    await this.auth.signOutEverywhere();
  }
}

/** Changes the password after checking the new one the way the server will. */
export class ChangePassword {
  /**
   * Creates it with the collaborators it needs.
   *
   * @param auth - Gateway for sign-in and the session.
   */
  public constructor(private readonly auth: IAuthGateway) {}

  /**
   * Runs it.
   *
   * @param currentPassword - The password now.
   * @param newPassword - The password to use from now on.
   * @returns Resolves when it is done.
   */
  public async execute(currentPassword: string, newPassword: string): Promise<void> {
    failOnProblems([
      checkRequired("current_password", currentPassword),
      checkNewPassword("new_password", newPassword),
    ]);
    await this.auth.changePassword(currentPassword, newPassword);
  }
}
