import { fireEvent, screen } from "@testing-library/react";
import { describe, expect, it } from "vitest";

import { renderApp } from "../../../../test/render-app";

/**
 * A form that loses its script (or is submitted before the script runs) falls back to the
 * browser's own submit. With GET that would put the password in the address, so every form must
 * say POST.
 *
 * @returns The `method` of every form on screen.
 */
function formMethods(): string[] {
  return Array.from(document.querySelectorAll("form")).map(
    (form: HTMLFormElement): string => form.getAttribute("method") ?? "",
  );
}

describe("forms never fall back to GET", (): void => {
  it("sign-in", async (): Promise<void> => {
    await renderApp("/sign-in", { signedInAs: null });
    expect(formMethods()).toEqual(["post"]);
  });

  it("request access", async (): Promise<void> => {
    await renderApp("/sign-up", { signedInAs: null });
    await screen.findByRole("button", { name: "Send request" });
    expect(formMethods()).toEqual(["post"]);
  });

  it("invite sign-up", async (): Promise<void> => {
    await renderApp("/sign-up", { signedInAs: null });
    const tab = await screen.findByRole("tab", { name: "I have an invite code" });
    fireEvent.mouseDown(tab);
    fireEvent.click(tab);
    await screen.findByRole("button", { name: "Create account" });
    expect(formMethods()).toEqual(["post"]);
  });

  it("password change", async (): Promise<void> => {
    await renderApp("/settings");
    await screen.findByRole("button", { name: "Change password" });
    expect(formMethods()).toContain("post");
    expect(formMethods().every((method: string): boolean => method === "post")).toBe(true);
  });

  it("invites", async (): Promise<void> => {
    await renderApp("/admin/invites");
    await screen.findByRole("button", { name: "Create invite" });
    expect(formMethods()).toEqual(["post"]);
  });

  it("payment settings", async (): Promise<void> => {
    await renderApp("/admin/payment");
    await screen.findByRole("button", { name: "Save settings" });
    expect(formMethods()).toEqual(["post"]);
  });
});
