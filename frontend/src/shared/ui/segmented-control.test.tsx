import { render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import * as React from "react";
import { describe, expect, it } from "vitest";
import { Segment, SegmentedControl } from "./segmented-control";

function Example() {
  const [value, setValue] = React.useState("a");
  return (
    <SegmentedControl aria-label="Vigência" value={value} onValueChange={setValue}>
      <Segment value="a">Vigente</Segment>
      <Segment value="b">Anterior</Segment>
      <Segment value="c">Futura</Segment>
    </SegmentedControl>
  );
}

describe("SegmentedControl", () => {
  it("is a radiogroup with the selected segment checked", () => {
    render(<Example />);
    expect(screen.getByRole("radiogroup", { name: "Vigência" })).toBeInTheDocument();
    expect(screen.getByRole("radio", { name: "Vigente" })).toBeChecked();
    expect(screen.getByRole("radio", { name: "Anterior" })).not.toBeChecked();
  });

  it("moves selection with the arrow keys", async () => {
    render(<Example />);
    screen.getByRole("radio", { name: "Vigente" }).focus();
    await userEvent.keyboard("{ArrowRight}");
    expect(screen.getByRole("radio", { name: "Anterior" })).toBeChecked();
    await userEvent.keyboard("{ArrowDown}");
    expect(screen.getByRole("radio", { name: "Futura" })).toBeChecked();
    await userEvent.keyboard("{ArrowLeft}");
    expect(screen.getByRole("radio", { name: "Anterior" })).toBeChecked();
  });

  it("selects on click", async () => {
    render(<Example />);
    await userEvent.click(screen.getByRole("radio", { name: "Futura" }));
    expect(screen.getByRole("radio", { name: "Futura" })).toBeChecked();
  });
});
