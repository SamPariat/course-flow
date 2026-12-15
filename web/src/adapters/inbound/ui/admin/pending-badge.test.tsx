import { fireEvent, screen, waitFor, within } from "@testing-library/react";
import { describe, expect, it } from "vitest";

import { STUDENT_ME } from "../../../../test/fakes";
import { renderApp } from "../../../../test/render-app";

describe("pending requests badge", (): void => {
  it("shows the count the server gives for an admin", async (): Promise<void> => {
    const app = await renderApp("/planner");
    await waitFor((): void => {
      expect(screen.getAllByText("1 request waiting").length).toBeGreaterThan(0);
    });
    expect(app.summary.calls.length).toBeGreaterThan(0);
  });

  it("is absent, and nothing is requested, without the permission", async (): Promise<void> => {
    const app = await renderApp("/planner", { signedInAs: STUDENT_ME });
    const nav = screen.getByRole("navigation", { name: "Main navigation" });
    expect(within(nav).queryByText(/waiting/u)).toBeNull();
    expect(app.summary.calls).toEqual([]);
  });

  it("asks the server again on every page change", async (): Promise<void> => {
    const app = await renderApp("/planner");
    await waitFor((): void => {
      expect(app.summary.calls.length).toBe(1);
    });
    const nav = screen.getByRole("navigation", { name: "Main navigation" });
    fireEvent.click(within(nav).getByRole("link", { name: /Subjects/u }));
    await waitFor((): void => {
      expect(app.summary.calls.length).toBe(2);
    });
  });

  it("asks the server again when the window is used again", async (): Promise<void> => {
    const app = await renderApp("/planner");
    await waitFor((): void => {
      expect(app.summary.calls.length).toBe(1);
    });
    fireEvent(window, new Event("visibilitychange"));
    await waitFor((): void => {
      expect(app.summary.calls.length).toBe(2);
    });
  });

  it("follows a decision made on the requests screen", async (): Promise<void> => {
    const app = await renderApp("/admin/access-requests");
    await waitFor((): void => {
      expect(screen.getAllByText("1 request waiting").length).toBeGreaterThan(0);
    });
    app.access.rows = [];
    fireEvent(window, new Event("visibilitychange"));
    await waitFor((): void => {
      expect(screen.queryAllByText("1 request waiting")).toEqual([]);
    });
  });
});
