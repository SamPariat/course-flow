import { fireEvent, screen, waitFor, within } from "@testing-library/react";
import { describe, expect, it } from "vitest";

import { renderApp } from "../../../../test/render-app";

describe("app shell", (): void => {
  it("shows grouped navigation with the current screen marked", async (): Promise<void> => {
    await renderApp("/planner");
    const nav = screen.getByRole("navigation", { name: "Main navigation" });
    expect(within(nav).getByRole("heading", { name: "Plan" })).not.toBeNull();
    expect(within(nav).getByRole("heading", { name: "Admin" })).not.toBeNull();
    const planner = within(nav).getByRole("link", { name: /Study Planner/u });
    expect(planner.getAttribute("aria-current")).toBe("page");
    expect(
      within(nav)
        .getByRole("link", { name: /Dashboard/u })
        .getAttribute("aria-current"),
    ).toBeNull();
  });

  it("builds the breadcrumb from the route trail", async (): Promise<void> => {
    await renderApp("/planner/new");
    const crumbs = screen.getByRole("navigation", { name: "Breadcrumb" });
    expect(within(crumbs).getByRole("link", { name: "Study Planner" })).not.toBeNull();
    expect(within(crumbs).getByText("New plan").getAttribute("aria-current")).toBe("page");
  });

  it("shows the subject id in the breadcrumb of a subject page", async (): Promise<void> => {
    await renderApp("/subjects/daa");
    const crumbs = screen.getByRole("navigation", { name: "Breadcrumb" });
    expect(within(crumbs).getByText("daa").getAttribute("aria-current")).toBe("page");
  });

  it("opens the command palette with Ctrl+K and navigates", async (): Promise<void> => {
    await renderApp("/");
    fireEvent.keyDown(window, { key: "k", ctrlKey: true });
    const dialog = await screen.findByRole("dialog", { name: "Command palette" });
    fireEvent.click(within(dialog).getByText("Subjects"));
    await waitFor((): void => {
      expect(screen.queryByRole("dialog")).toBeNull();
    });
    await waitFor((): void => {
      expect(screen.getByRole("heading", { level: 1, name: "Subjects" })).not.toBeNull();
    });
  });

  it("goes to a screen on G then a letter", async (): Promise<void> => {
    await renderApp("/");
    fireEvent.keyDown(window, { key: "g" });
    fireEvent.keyDown(window, { key: "p" });
    await waitFor((): void => {
      expect(screen.getByRole("heading", { level: 1, name: "Study Planner" })).not.toBeNull();
    });
  });

  it("ignores G shortcuts while typing in a field", async (): Promise<void> => {
    await renderApp("/");
    fireEvent.keyDown(window, { key: "k", ctrlKey: true });
    const input = await screen.findByRole("combobox");
    fireEvent.keyDown(input, { key: "g" });
    fireEvent.keyDown(input, { key: "p" });
    expect(screen.getByRole("dialog", { name: "Command palette" })).not.toBeNull();
  });

  it("runs the study timer and announces it", async (): Promise<void> => {
    await renderApp("/");
    const footer = screen.getByRole("contentinfo", { name: "Status" });
    expect(within(footer).getByText("Saved to the server")).not.toBeNull();
    expect(within(footer).queryByText("Sample data")).toBeNull();
    expect(await within(screen.getByRole("main")).findByText("Sample data")).not.toBeNull();
    fireEvent.click(within(footer).getByRole("button", { name: "Start timer" }));
    expect(within(footer).getByRole("timer", { name: "Study timer" }).textContent).toBe("00:00");
    expect(within(footer).getByRole("button", { name: "Pause timer" })).not.toBeNull();
    expect(await screen.findByText("Timer started")).not.toBeNull();
  });

  it("switches to Hindi and sets the document language", async (): Promise<void> => {
    await renderApp("/");
    const topBar = screen.getByRole("banner");
    fireEvent.click(within(topBar).getByRole("radio", { name: "हिन्दी" }));
    await waitFor((): void => {
      expect(document.documentElement.lang).toBe("hi");
    });
    const nav = await screen.findByRole("navigation", { name: "मुख्य मेनू" });
    expect(within(nav).getByRole("link", { name: /डैशबोर्ड/u })).not.toBeNull();
    expect(screen.getAllByText("सर्वर पर सहेजा गया").length).toBeGreaterThan(0);
  });

  it("moves focus to the content from the skip link", async (): Promise<void> => {
    await renderApp("/");
    fireEvent.click(screen.getByRole("link", { name: "Skip to main content" }));
    expect(document.activeElement).toBe(screen.getByRole("main"));
  });

  it("offers a phone tab bar with a More sheet", async (): Promise<void> => {
    await renderApp("/");
    const tabs = screen.getByRole("navigation", { name: "Main tabs" });
    expect(within(tabs).getByRole("link", { name: "Today" })).not.toBeNull();
    fireEvent.click(within(tabs).getByRole("button", { name: "More" }));
    const sheet = await screen.findByRole("dialog", { name: "More" });
    expect(within(sheet).getByRole("link", { name: "Settings" })).not.toBeNull();
  });
});
