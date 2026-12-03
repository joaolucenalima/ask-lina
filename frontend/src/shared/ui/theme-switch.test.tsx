import { render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { describe, expect, it } from "vitest";
import { ThemeProvider } from "@/app/providers/theme-provider";
import { ThemeSwitch } from "./theme-switch";

function renderSwitch() {
  return render(
    <ThemeProvider
      attribute="data-theme"
      defaultTheme="system"
      enableSystem
      themes={["light", "dark"]}
      storageKey="lina-theme"
    >
      <ThemeSwitch />
    </ThemeProvider>,
  );
}

describe("ThemeSwitch", () => {
  it("shows the resolved system theme as selected on the first visit", () => {
    renderSwitch();
    // jsdom matchMedia stub reports no dark preference, so the system theme resolves to light.
    expect(screen.getByRole("radio", { name: "Claro" })).toBeChecked();
  });

  it("stores the choice and sets data-theme", async () => {
    renderSwitch();
    await userEvent.click(screen.getByRole("radio", { name: "Escuro" }));
    expect(document.documentElement).toHaveAttribute("data-theme", "dark");
    expect(localStorage.getItem("lina-theme")).toBe("dark");
    expect(screen.getByRole("radio", { name: "Escuro" })).toBeChecked();
    await userEvent.click(screen.getByRole("radio", { name: "Claro" }));
    expect(document.documentElement).toHaveAttribute("data-theme", "light");
  });
});
