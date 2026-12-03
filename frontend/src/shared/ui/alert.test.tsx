import { render, screen } from "@testing-library/react";
import { describe, expect, it } from "vitest";
import { Alert } from "./alert";

describe("Alert", () => {
  it.each(["neutral", "success", "warning"] as const)("%s uses role=status", (tone) => {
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
});
