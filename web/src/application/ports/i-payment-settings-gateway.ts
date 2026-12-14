import type { IPaymentInfo, IPaymentSettingsInput } from "../../domain/account/types";

/** Port for the payment settings behind the sign-up page. */
export interface IPaymentSettingsGateway {
  /**
   * Reads the saved settings with the QR the server made from them.
   *
   * @returns The settings.
   */
  get(): Promise<IPaymentInfo>;

  /**
   * Saves the settings.
   *
   * @param input - The new settings.
   * @returns The saved settings with the new QR.
   */
  save(input: IPaymentSettingsInput): Promise<IPaymentInfo>;
}
