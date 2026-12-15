import { describe, expect, it } from "vitest";

import { ApiError, type IFieldProblem } from "../../domain/errors/api-error";
import {
  ADMIN_ME,
  FakeAdminInviteGateway,
  FakeAdminUserGateway,
  FakeAuthGateway,
  FakeI18n,
  FakePaymentSettingsGateway,
  FakePreferencesGateway,
  FakeSignupGateway,
  STUDENT_ME,
} from "../../test/fakes";
import { CreateInvite } from "./admin-invites";
import { DeactivateUser } from "./admin-users";
import { ChangePassword, LoadCurrentUser, SignIn } from "./auth";
import { ChangeLanguage } from "./language";
import { SavePaymentSettings } from "./payment-settings";
import { RequestAccess, SignUpWithInvite } from "./signup";

/**
 * Runs a promise that should fail and returns the ApiError it failed with.
 *
 * @param run - The work.
 * @returns The error, or null when nothing was thrown.
 */
async function failure(run: () => Promise<unknown>): Promise<ApiError | null> {
  try {
    await run();
  } catch (error: unknown) {
    return ApiError.is(error) ? error : null;
  }
  return null;
}

/**
 * Lists the field paths and codes of a failure.
 *
 * @param error - The error.
 * @returns `path:code` per field.
 */
function problems(error: ApiError | null): readonly string[] {
  return (error?.fields ?? []).map((field: IFieldProblem): string => `${field.path}:${field.code}`);
}

const GOOD_REQUEST = {
  displayName: "Nia New",
  email: "nia@example.test",
  password: "long enough pw",
  upiReference: "UTR123456",
  message: "",
  proof: null,
  website: "",
};

describe("sign-in use cases", (): void => {
  it("signs in with a trimmed email and switches to the saved language", async (): Promise<void> => {
    const auth = new FakeAuthGateway(null);
    const i18n = new FakeI18n();
    const me = await new SignIn(auth, i18n).execute("  sam@example.test ", "correct horse");
    expect(auth.calls).toEqual(["signIn:sam@example.test"]);
    expect(me.email).toBe("sam@example.test");
    expect(i18n.changes).toEqual(["en"]);
  });

  it("does not call the server when a field is empty", async (): Promise<void> => {
    const auth = new FakeAuthGateway(null);
    const error = await failure((): Promise<unknown> =>
      new SignIn(auth, new FakeI18n()).execute("", ""),
    );
    expect(problems(error)).toEqual(["email:required", "password:required"]);
    expect(auth.calls).toEqual([]);
  });

  it("passes a wrong password through as the server's error", async (): Promise<void> => {
    const error = await failure((): Promise<unknown> =>
      new SignIn(new FakeAuthGateway(null), new FakeI18n()).execute("a@b.c", "nope"),
    );
    expect(error?.code).toBe("invalid_credentials");
  });

  it("takes the language from who is signed in", async (): Promise<void> => {
    const i18n = new FakeI18n();
    await new LoadCurrentUser(new FakeAuthGateway({ ...STUDENT_ME, locale: "hi" }), i18n).execute();
    expect(i18n.changes).toEqual(["hi"]);
  });

  it("reports not_signed_in when there is no session", async (): Promise<void> => {
    const error = await failure((): Promise<unknown> =>
      new LoadCurrentUser(new FakeAuthGateway(null), new FakeI18n()).execute(),
    );
    expect(error?.code).toBe("not_signed_in");
  });

  it("checks the new password before sending it", async (): Promise<void> => {
    const auth = new FakeAuthGateway(ADMIN_ME);
    const error = await failure((): Promise<unknown> =>
      new ChangePassword(auth).execute("correct horse", "short"),
    );
    expect(problems(error)).toEqual(["new_password:string_too_short"]);
    expect(auth.calls).toEqual([]);
    await new ChangePassword(auth).execute("correct horse", "a brand new password");
    expect(auth.calls).toEqual(["changePassword:a brand new password"]);
  });
});

describe("language", (): void => {
  it("saves only when signed in", async (): Promise<void> => {
    const i18n = new FakeI18n();
    const preferences = new FakePreferencesGateway();
    const change = new ChangeLanguage(i18n, preferences);
    await change.execute("hi", false);
    expect(preferences.saved).toEqual([]);
    await change.execute("hi", true);
    expect(preferences.saved).toEqual(["hi"]);
    expect(i18n.changes).toEqual(["hi", "hi"]);
  });

  it("keeps the new language on screen even when saving fails", async (): Promise<void> => {
    const i18n = new FakeI18n();
    const preferences = new FakePreferencesGateway();
    preferences.failWith = new ApiError({ status: 0, code: "network_error" });
    const error = await failure((): Promise<unknown> =>
      new ChangeLanguage(i18n, preferences).execute("hi", true),
    );
    expect(error?.code).toBe("network_error");
    expect(i18n.changes).toEqual(["hi"]);
  });
});

describe("request access", (): void => {
  it("sends a valid request, honeypot field included", async (): Promise<void> => {
    const signup = new FakeSignupGateway();
    await new RequestAccess(signup).execute({ ...GOOD_REQUEST, website: "bot.example" });
    expect(signup.requests).toHaveLength(1);
    expect(signup.requests[0]?.website).toBe("bot.example");
  });

  it("refuses a bad reference, a short password and a wrong proof type", async (): Promise<void> => {
    const signup = new FakeSignupGateway();
    const error = await failure((): Promise<unknown> =>
      new RequestAccess(signup).execute({
        ...GOOD_REQUEST,
        password: "short",
        upiReference: "12",
        proof: { name: "a.gif", type: "image/gif", size: 10 },
      }),
    );
    expect(problems(error)).toEqual([
      "password:string_too_short",
      "upi_reference:string_pattern_mismatch",
      "proof:unsupported_file_type",
    ]);
    expect(signup.requests).toEqual([]);
  });

  it("refuses a proof over 5 MB", async (): Promise<void> => {
    const error = await failure((): Promise<unknown> =>
      new RequestAccess(new FakeSignupGateway()).execute({
        ...GOOD_REQUEST,
        proof: { name: "a.png", type: "image/png", size: 5 * 1024 * 1024 + 1 },
      }),
    );
    expect(problems(error)).toEqual(["proof:file_too_large"]);
  });

  it("accepts a proof of exactly 5 MB", async (): Promise<void> => {
    const signup = new FakeSignupGateway();
    await new RequestAccess(signup).execute({
      ...GOOD_REQUEST,
      proof: { name: "a.jpg", type: "image/jpeg", size: 5 * 1024 * 1024 },
    });
    expect(signup.requests).toHaveLength(1);
  });
});

describe("sign up with an invite", (): void => {
  it("trims the code, signs in and switches language", async (): Promise<void> => {
    const signup = new FakeSignupGateway();
    const i18n = new FakeI18n();
    const me = await new SignUpWithInvite(signup, i18n).execute({
      inviteCode: "  CODE-1 ",
      email: "new@example.test",
      displayName: "New Person",
      password: "long enough pw",
    });
    expect(signup.invites[0]?.inviteCode).toBe("CODE-1");
    expect(me.email).toBe("new@example.test");
    expect(i18n.changes).toEqual(["en"]);
  });

  it("needs a code", async (): Promise<void> => {
    const error = await failure((): Promise<unknown> =>
      new SignUpWithInvite(new FakeSignupGateway(), new FakeI18n()).execute({
        inviteCode: " ",
        email: "new@example.test",
        displayName: "New Person",
        password: "long enough pw",
      }),
    );
    expect(problems(error)).toEqual(["invite_code:required"]);
  });

  it("passes the server's invite_used through", async (): Promise<void> => {
    const error = await failure((): Promise<unknown> =>
      new SignUpWithInvite(new FakeSignupGateway(), new FakeI18n()).execute({
        inviteCode: "used",
        email: "new@example.test",
        displayName: "New Person",
        password: "long enough pw",
      }),
    );
    expect(error?.code).toBe("invite_used");
  });
});

describe("admin use cases", (): void => {
  it("creates an invite only for 1 to 90 days", async (): Promise<void> => {
    const gateway = new FakeAdminInviteGateway();
    const create = new CreateInvite(gateway);
    expect(problems(await failure((): Promise<unknown> => create.execute("student", 0)))).toEqual([
      "expires_in_days:invalid_range",
    ]);
    expect(problems(await failure((): Promise<unknown> => create.execute("student", 91)))).toEqual([
      "expires_in_days:invalid_range",
    ]);
    const created = await create.execute("editor", 30);
    expect(created.code).toBe("SECRET-CODE-1");
    expect(gateway.created).toEqual(["editor:30"]);
  });

  it("deactivates with a trimmed reason, or none when blank", async (): Promise<void> => {
    const gateway = new FakeAdminUserGateway();
    const deactivate = new DeactivateUser(gateway);
    await deactivate.execute(2, "  left the course ");
    await deactivate.execute(2, "   ");
    expect(gateway.actions).toEqual(["deactivate:2:left the course", "deactivate:2:"]);
  });

  it("validates payment settings and turns blanks into nulls", async (): Promise<void> => {
    const gateway = new FakePaymentSettingsGateway();
    const save = new SavePaymentSettings(gateway);
    const base = {
      upiId: "garden@bank",
      payeeName: "",
      amountInr: "",
      paymentNote: "",
      signupMode: "both",
    } as const;
    const bad = await failure((): Promise<unknown> =>
      save.execute({ ...base, upiId: "not a upi id", amountInr: "-3" }),
    );
    expect(problems(bad)).toEqual(["upi_id:invalid_upi_id", "amount_inr:invalid_amount"]);
    expect(gateway.saved).toEqual([]);
    await save.execute(base);
    expect(gateway.saved[0]).toEqual({
      upiId: "garden@bank",
      payeeName: null,
      amountInr: null,
      paymentNote: null,
      signupMode: "both",
    });
  });

  it("refuses a payment note over 80 characters", async (): Promise<void> => {
    const error = await failure((): Promise<unknown> =>
      new SavePaymentSettings(new FakePaymentSettingsGateway()).execute({
        upiId: "",
        payeeName: "",
        amountInr: "",
        paymentNote: "x".repeat(81),
        signupMode: "invite_only",
      }),
    );
    expect(problems(error)).toEqual(["payment_note:string_too_long"]);
  });
});
