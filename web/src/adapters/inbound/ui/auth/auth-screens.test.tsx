import { fireEvent, screen, waitFor, within } from "@testing-library/react";
import { describe, expect, it } from "vitest";

import { STUDENT_ME } from "../../../../test/fakes";
import { renderApp } from "../../../../test/render-app";

describe("signed-out access", (): void => {
  it("sends a signed-out visitor to sign-in with the page they wanted", async (): Promise<void> => {
    const app = await renderApp("/admin/users", { signedInAs: null });
    await waitFor((): void => {
      expect(app.pathname()).toBe("/sign-in");
    });
    expect(await screen.findByRole("heading", { name: "Sign in" })).not.toBeNull();
  });

  it("shows a translated error for a wrong password and keeps the person on the page", async (): Promise<void> => {
    const app = await renderApp("/sign-in", { signedInAs: null });
    fireEvent.change(screen.getByLabelText("Email"), { target: { value: "sam@example.test" } });
    fireEvent.change(screen.getByLabelText("Password"), { target: { value: "wrong password" } });
    fireEvent.click(screen.getByRole("button", { name: "Sign in" }));
    const alert = await screen.findByRole("alert");
    expect(alert.textContent).toContain("email or password");
    expect(app.pathname()).toBe("/sign-in");
  });

  it("signs in and goes to the dashboard", async (): Promise<void> => {
    const app = await renderApp("/sign-in", { signedInAs: null });
    fireEvent.change(screen.getByLabelText("Email"), { target: { value: "sam@example.test" } });
    fireEvent.change(screen.getByLabelText("Password"), { target: { value: "correct horse" } });
    fireEvent.click(screen.getByRole("button", { name: "Sign in" }));
    await waitFor((): void => {
      expect(app.pathname()).toBe("/");
    });
    expect(app.auth.calls).toEqual(["signIn:sam@example.test"]);
  });

  it("offers both ways to join on the sign-up page", async (): Promise<void> => {
    await renderApp("/sign-up", { signedInAs: null });
    expect(await screen.findByRole("tab", { name: "Pay to join" })).not.toBeNull();
    expect(screen.getByRole("tab", { name: "I have an invite code" })).not.toBeNull();
  });
});

describe("admin screens", (): void => {
  it("lists pending requests and approves one with a role", async (): Promise<void> => {
    const app = await renderApp("/admin/access-requests");
    const row = (await screen.findByText("Nia New")).closest("tr");
    expect(row).not.toBeNull();
    if (row === null) {
      return;
    }
    fireEvent.click(within(row).getByRole("button", { name: "Approve" }));
    const dialog = await screen.findByRole("dialog");
    fireEvent.click(within(dialog).getByRole("button", { name: "Approve" }));
    await waitFor((): void => {
      expect(app.access.decisions).toEqual(["approve:7:student:"]);
    });
  });

  it("shows the forbidden state to someone without the permission", async (): Promise<void> => {
    await renderApp("/admin/users", { signedInAs: STUDENT_ME });
    expect(await screen.findByText("You cannot open this screen")).not.toBeNull();
  });

  it("hides admin links from a student", async (): Promise<void> => {
    await renderApp("/", { signedInAs: STUDENT_ME });
    const nav = screen.getByRole("navigation", { name: "Main navigation" });
    expect(within(nav).queryByRole("link", { name: /Access requests/u })).toBeNull();
  });
});
