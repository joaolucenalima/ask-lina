import { render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { describe, expect, it, vi } from "vitest";
import { SourceItem, SourceList } from "./source-list";

describe("SourceItem / SourceList", () => {
  it("shows only the file name and toggles aria-pressed", () => {
    render(<SourceItem fileName="regulamento-v2.md" selected />);
    const button = screen.getByRole("button", { name: "regulamento-v2.md" });
    expect(button).toHaveAttribute("aria-pressed", "true");
    expect(button).toHaveTextContent(/^regulamento-v2\.md$/);
  });

  it("renders nothing for an empty list", () => {
    const { container } = render(<SourceList sources={[]} />);
    expect(container).toBeEmptyDOMElement();
  });

  it("forwards aria-controls and calls onSelect", async () => {
    const onSelect = vi.fn();
    render(
      <SourceList
        sources={[{ id: "a", fileName: "a.md", docId: "a", version: "1.0", item: "1.1" }]}
        controlsId="panel"
        onSelect={onSelect}
      />,
    );
    const button = screen.getByRole("button", { name: "a.md" });
    expect(button).toHaveAttribute("aria-controls", "panel");
    await userEvent.click(button);
    expect(onSelect).toHaveBeenCalledWith("a");
  });
});
