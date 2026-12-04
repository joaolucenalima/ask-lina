import { render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { describe, expect, it, vi } from "vitest";
import { TextField } from "./text-field";

describe("TextField", () => {
  it("disables Send while the text is empty or whitespace", async () => {
    render(<TextField />);
    const send = screen.getByRole("button", { name: "Enviar" });
    expect(send).toHaveAttribute("data-disabled");
    await userEvent.type(screen.getByRole("textbox", { name: "Pergunta" }), "   ");
    expect(send).toHaveAttribute("data-disabled");
    await userEvent.type(screen.getByRole("textbox", { name: "Pergunta" }), "oi");
    expect(send).not.toHaveAttribute("data-disabled");
  });

  it("submits on Enter and on the Send button, but not on Shift+Enter", async () => {
    const onSubmit = vi.fn();
    render(<TextField onSubmit={onSubmit} />);
    const box = screen.getByRole("textbox", { name: "Pergunta" });
    await userEvent.type(box, "Qual o prazo?{Shift>}{Enter}{/Shift}segunda linha");
    expect(onSubmit).not.toHaveBeenCalled();
    expect(box).toHaveValue("Qual o prazo?\nsegunda linha");
    await userEvent.type(box, "{Enter}");
    expect(onSubmit).toHaveBeenCalledWith("Qual o prazo?\nsegunda linha");
    expect(box).toHaveValue("");
    await userEvent.type(box, "outra");
    await userEvent.click(screen.getByRole("button", { name: "Enviar" }));
    expect(onSubmit).toHaveBeenLastCalledWith("outra");
  });

  it("does not submit on Enter while an IME is composing", () => {
    const onSubmit = vi.fn();
    render(<TextField defaultValue="にほん" onSubmit={onSubmit} />);
    const box = screen.getByRole("textbox", { name: "Pergunta" });
    box.dispatchEvent(
      new KeyboardEvent("keydown", { key: "Enter", isComposing: true, bubbles: true }),
    );
    expect(onSubmit).not.toHaveBeenCalled();
  });

  it("shows the empty error on an empty Enter and clears it when typing", async () => {
    render(<TextField />);
    const box = screen.getByRole("textbox", { name: "Pergunta" });
    await userEvent.type(box, "{Enter}");
    expect(screen.getByText("Escreva a pergunta antes de enviar.")).toBeInTheDocument();
    expect(box).toHaveAttribute("aria-invalid", "true");
    await userEvent.type(box, "a");
    expect(screen.queryByText("Escreva a pergunta antes de enviar.")).toBeNull();
    expect(screen.queryByText("Máximo de 2.000 caracteres.")).toBeNull();
  });

  it("shows the limit text only near the limit", () => {
    const { rerender } = render(<TextField value={"a".repeat(1799)} />);
    expect(screen.queryByText("Máximo de 2.000 caracteres.")).toBeNull();
    rerender(<TextField value={"a".repeat(1800)} />);
    expect(screen.getByText("Máximo de 2.000 caracteres.")).toBeInTheDocument();
  });

  it("shows the pt-BR counter from the threshold on", () => {
    const { rerender } = render(<TextField value={"a".repeat(1799)} />);
    expect(screen.queryByText(/\/2\.000/)).toBeNull();
    rerender(<TextField value={"a".repeat(1950)} />);
    expect(screen.getByText("1.950/2.000")).toBeInTheDocument();
    expect(screen.getByRole("textbox", { name: "Pergunta" })).toHaveAccessibleDescription(
      /1\.950\/2\.000/,
    );
  });

  it("enforces maxLength", async () => {
    render(<TextField maxLength={5} nearLimitAt={3} />);
    const box = screen.getByRole("textbox", { name: "Pergunta" });
    await userEvent.type(box, "123456789");
    expect(box).toHaveValue("12345");
    expect(screen.getByText("5/5")).toBeInTheDocument();
  });

  it("ignores submits while sending and when disabled", async () => {
    const onSubmit = vi.fn();
    const { rerender } = render(<TextField defaultValue="oi" sending onSubmit={onSubmit} />);
    await userEvent.type(screen.getByRole("textbox", { name: "Pergunta" }), "{Enter}");
    expect(onSubmit).not.toHaveBeenCalled();
    rerender(<TextField defaultValue="oi" disabled onSubmit={onSubmit} />);
    expect(screen.getByRole("textbox", { name: "Pergunta" })).toBeDisabled();
  });
});
