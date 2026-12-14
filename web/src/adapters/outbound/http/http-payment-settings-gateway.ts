import type { IPaymentSettingsGateway } from "../../../application/ports/i-payment-settings-gateway";
import type { IPaymentInfo, IPaymentSettingsInput } from "../../../domain/account/types";
import type { IApiClient } from "./api-client";
import { decodePaymentInfo } from "./decoders";
import { toPaymentInfo } from "./mappers";

/** `IPaymentSettingsGateway` over `/admin/settings/payment`. */
export class HttpPaymentSettingsGateway implements IPaymentSettingsGateway {
  public constructor(private readonly client: IApiClient) {}

  /** {@inheritDoc IPaymentSettingsGateway.get} */
  public async get(): Promise<IPaymentInfo> {
    return toPaymentInfo(await this.client.get("/admin/settings/payment", decodePaymentInfo));
  }

  /** {@inheritDoc IPaymentSettingsGateway.save} */
  public async save(input: IPaymentSettingsInput): Promise<IPaymentInfo> {
    return toPaymentInfo(
      await this.client.send(
        "PUT",
        "/admin/settings/payment",
        {
          upi_id: input.upiId,
          payee_name: input.payeeName,
          amount_inr: input.amountInr,
          payment_note: input.paymentNote,
          signup_mode: input.signupMode,
        },
        decodePaymentInfo,
      ),
    );
  }
}
