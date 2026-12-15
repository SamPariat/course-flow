import type { ISignupGateway } from "../../../application/ports/i-signup-gateway";
import type {
  IAccessRequestInput,
  IInviteSignUpInput,
  IMe,
  IPaymentInfo,
} from "../../../domain/account/types";
import type { IApiClient } from "./api-client";
import { decodeMe, decodePaymentInfo } from "./decoders";
import { toMe, toPaymentInfo } from "./mappers";
import type { TWireRequestAccessForm } from "./wire";

/** `ISignupGateway` over the backend's public sign-up routes. */
export class HttpSignupGateway implements ISignupGateway {
  /**
   * Creates it with the collaborators it needs.
   *
   * @param client - HTTP client for the backend API.
   */
  public constructor(private readonly client: IApiClient) {}

  /**
   * Implements `ISignupGateway.info` against the backend API.
   *
   * @returns The result.
   */
  public async info(): Promise<IPaymentInfo> {
    return toPaymentInfo(await this.client.get("/signup/info", decodePaymentInfo));
  }

  /**
   * Implements `ISignupGateway.requestAccess` against the backend API.
   *
   * @param input - What the person filled in.
   * @returns Resolves when it is done.
   */
  public async requestAccess(input: IAccessRequestInput): Promise<void> {
    // Typed by the generated OpenAPI body, so a renamed or missing field fails the type check.
    // The honeypot goes along as-is: the server pretends success when it is filled. The `proof`
    // file is added below: the document types it as a string because it is binary.
    const fields: TWireRequestAccessForm = {
      display_name: input.displayName.trim(),
      email: input.email.trim(),
      password: input.password,
      upi_reference: input.upiReference.trim(),
      message: input.message.trim(),
      website: input.website,
    };
    const form = new FormData();
    for (const [name, value] of Object.entries(fields)) {
      form.set(name, value);
    }
    if (input.proof instanceof File) {
      form.set("proof", input.proof, input.proof.name);
    }
    await this.client.postForm("/auth/request-access", form, (): void => undefined);
  }

  /**
   * Implements `ISignupGateway.signUpWithInvite` against the backend API.
   *
   * @param input - What the person filled in.
   * @returns The result.
   */
  public async signUpWithInvite(input: IInviteSignUpInput): Promise<IMe> {
    return toMe(
      await this.client.send(
        "POST",
        "/auth/sign-up",
        {
          invite_code: input.inviteCode,
          email: input.email.trim(),
          display_name: input.displayName.trim(),
          password: input.password,
        },
        decodeMe,
      ),
    );
  }
}
