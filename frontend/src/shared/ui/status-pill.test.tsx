import { CalendarDots } from "@phosphor-icons/react";
import { render, screen } from "@testing-library/react";
import { describe, expect, it } from "vitest";
import { StatusPill } from "./status-pill";

describe("StatusPill", () => {
  it.each([
    ["neutral", "bg-fill-1"],
    ["info", "bg-info-bg"],
    ["success", "bg-success-bg"],
    ["warning", "bg-warning-bg"],
    ["error", "bg-error-bg"],
  ] as const)("%s tone applies %s", (tone, className) => {
    render(
      <StatusPill tone={tone} icon={CalendarDots}>
        Futura
      </StatusPill>,
    );
    const pill = screen.getByText("Futura");
    expect(pill).toHaveAttribute("data-tone", tone);
    expect(pill).toHaveClass(className);
    expect(pill.querySelector("svg")).toHaveAttribute("aria-hidden", "true");
  });
});
