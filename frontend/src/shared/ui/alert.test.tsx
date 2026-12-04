import { render, screen } from "@testing-library/react";
import { describe, expect, it } from "vitest";
import { CalendarDots } from "@phosphor-icons/react";
import { Alert } from "./alert";

describe("Alert", () => {
  it.each(["neutral", "info", "success", "warning"] as const)("%s uses role=status", (tone) => {
    render(<Alert tone={tone} title="Título" description="Corpo" />);
    expect(screen.getByRole("status")).toHaveTextContent("Título");
    expect(screen.queryByRole("alert")).toBeNull();
  });

  it("error uses role=alert and renders the action", () => {
    render(
      <Alert tone="error" title="Falhou" action={<button type="button">Tentar de novo</button>} />,
    );
    expect(screen.getByRole("alert")).toHaveTextContent("Falhou");
    expect(screen.getByRole("button", { name: "Tentar de novo" })).toBeInTheDocument();
  });

  it("info tone uses the info chip and accepts an icon override", () => {
    render(<Alert tone="info" icon={CalendarDots} title="Em breve" />);
    expect(screen.getByRole("status")).toHaveAttribute("data-tone", "info");
    expect(screen.getByRole("status").querySelector('[data-slot="alert-icon"]')).toHaveClass(
      "bg-info-bg",
      "text-info",
    );
  });
});
