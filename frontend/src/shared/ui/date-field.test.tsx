import { fireEvent, render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import * as React from "react";
import { describe, expect, it, vi } from "vitest";
import { DateField, formatIsoDate, parseBrDate } from "./date-field";

function Harness({ onChange }: { onChange: (v: string | null) => void }) {
  const [value, setValue] = React.useState<string | null>(null);
  return (
    <DateField
      value={value}
      onValueChange={(next) => {
        setValue(next);
        onChange(next);
      }}
    />
  );
}

describe("DateField", () => {
  it("masks the digits and emits the ISO date for a valid date", async () => {
    const onChange = vi.fn();
    render(<Harness onChange={onChange} />);
    const input = screen.getByLabelText("Data de referência");
    await userEvent.type(input, "28102026");
    expect(input).toHaveValue("28/10/2026");
    expect(onChange).toHaveBeenLastCalledWith("2026-10-28");
    expect(screen.getByText("Formato dd/mm/aaaa.")).toBeInTheDocument();
  });

  it("flags a date that does not exist and emits null", async () => {
    const onChange = vi.fn();
    render(<Harness onChange={onChange} />);
    const input = screen.getByLabelText("Data de referência");
    await userEvent.type(input, "31022026");
    expect(onChange).toHaveBeenLastCalledWith(null);
    expect(input).toHaveAttribute("aria-invalid", "true");
    expect(screen.getByRole("alert")).toHaveTextContent("Essa data não existe");
  });

  it("flags an incomplete date after blur", async () => {
    render(<Harness onChange={() => {}} />);
    const input = screen.getByLabelText("Data de referência");
    await userEvent.type(input, "2810");
    expect(input).not.toHaveAttribute("aria-invalid");
    await userEvent.tab();
    expect(screen.getByText("Use o formato dd/mm/aaaa.")).toBeInTheDocument();
  });

  it("shows an external value and allows deleting back", async () => {
    const { rerender } = render(<DateField value="2026-10-28" onValueChange={() => {}} />);
    expect(screen.getByLabelText("Data de referência")).toHaveValue("28/10/2026");
    rerender(<DateField value="2027-01-15" onValueChange={() => {}} />);
    expect(screen.getByLabelText("Data de referência")).toHaveValue("15/01/2027");
  });

  it("opens the native picker from the calendar button and applies the picked date", async () => {
    const showPicker = vi.fn();
    Object.defineProperty(HTMLInputElement.prototype, "showPicker", {
      configurable: true,
      value: showPicker,
    });
    const onChange = vi.fn();
    const { container } = render(<Harness onChange={onChange} />);
    await userEvent.click(screen.getByRole("button", { name: "Abrir calendário" }));
    expect(showPicker).toHaveBeenCalledTimes(1);
    const native = container.querySelector<HTMLInputElement>('input[type="date"]')!;
    expect(native).toHaveAttribute("tabindex", "-1");
    fireEvent.change(native, { target: { value: "2026-12-03" } });
    expect(screen.getByLabelText("Data de referência")).toHaveValue("03/12/2026");
    expect(onChange).toHaveBeenLastCalledWith("2026-12-03");
    delete (HTMLInputElement.prototype as { showPicker?: unknown }).showPicker;
  });

  it("falls back to focusing the text field without showPicker", async () => {
    render(<Harness onChange={() => {}} />);
    await userEvent.click(screen.getByRole("button", { name: "Abrir calendário" }));
    expect(screen.getByLabelText("Data de referência")).toHaveFocus();
  });

  it("disables the calendar button when the field is disabled", () => {
    render(<DateField value={null} onValueChange={() => {}} disabled />);
    expect(screen.getByRole("button", { name: "Abrir calendário" })).toBeDisabled();
  });

  it("parses and formats helpers", () => {
    expect(formatIsoDate("2026-10-28")).toBe("28/10/2026");
    expect(parseBrDate("29/02/2024").iso).toBe("2024-02-29");
    expect(parseBrDate("29/02/2026").iso).toBeNull();
  });
});
