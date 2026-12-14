import { fireEvent, render, screen } from "@testing-library/react";
import { type JSX, useState } from "react";
import { describe, expect, it, vi } from "vitest";

import { Button } from "./button";
import { Checkbox } from "./checkbox";
import { EmptyState } from "./empty-state";
import { Progress } from "./progress";
import { SegmentedControl } from "./segmented-control";
import { TextField } from "./text-field";

function CheckboxHarness(): JSX.Element {
  const [checked, setChecked] = useState<boolean>(false);
  return <Checkbox label="Include" checked={checked} onCheckedChange={setChecked} />;
}

describe("design system", (): void => {
  it("Button calls its handler and renders as a link with asChild", (): void => {
    const onClick = vi.fn();
    render(
      <>
        <Button variant="primary" onClick={onClick}>
          Save
        </Button>
        <Button asChild>
          <a href="/planner">Planner</a>
        </Button>
      </>,
    );
    fireEvent.click(screen.getByRole("button", { name: "Save" }));
    expect(onClick).toHaveBeenCalledOnce();
    expect(screen.getByRole("link", { name: "Planner" }).getAttribute("href")).toBe("/planner");
  });

  it("Checkbox toggles through its label", (): void => {
    render(<CheckboxHarness />);
    const box = screen.getByRole("checkbox", { name: "Include" });
    expect(box.getAttribute("aria-checked")).toBe("false");
    fireEvent.click(box);
    expect(box.getAttribute("aria-checked")).toBe("true");
  });

  it("SegmentedControl reports the chosen value", (): void => {
    const onValueChange = vi.fn();
    render(
      <SegmentedControl
        label="Language"
        value="en"
        onValueChange={onValueChange}
        options={[
          { value: "en", label: "English" },
          { value: "hi", label: "Hindi" },
        ]}
      />,
    );
    expect(screen.getByRole("radiogroup", { name: "Language" })).not.toBeNull();
    fireEvent.click(screen.getByRole("radio", { name: "Hindi" }));
    expect(onValueChange).toHaveBeenCalledWith("hi");
  });

  it("TextField links its label, hint and error", (): void => {
    render(<TextField label="Plan name" error="Required" />);
    const input = screen.getByLabelText("Plan name");
    expect(input.getAttribute("aria-invalid")).toBe("true");
    expect(screen.getByText("Required").id).toBe(input.getAttribute("aria-describedby"));
  });

  it("Progress exposes its value", (): void => {
    render(<Progress label="Course progress" value={25} />);
    expect(
      screen.getByRole("progressbar", { name: "Course progress" }).getAttribute("aria-valuenow"),
    ).toBe("25");
  });

  it("EmptyState shows its title and action", (): void => {
    render(<EmptyState title="Nothing yet" description="Add one." action={<Button>Add</Button>} />);
    expect(screen.getByRole("heading", { name: "Nothing yet" })).not.toBeNull();
    expect(screen.getByRole("button", { name: "Add" })).not.toBeNull();
  });
});
