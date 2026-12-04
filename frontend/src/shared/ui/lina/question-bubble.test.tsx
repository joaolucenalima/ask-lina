import { render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { describe, expect, it, vi } from "vitest";
import { QuestionBubble } from "./question-bubble";

describe("QuestionBubble", () => {
  it("shows the text and the time when sent", () => {
    render(<QuestionBubble time="Hoje, 14:31">Qual é o prazo?</QuestionBubble>);
    expect(screen.getByText("Qual é o prazo?")).toBeInTheDocument();
    expect(screen.getByText("Hoje, 14:31")).toBeInTheDocument();
    expect(screen.queryByText(/Não enviada/)).toBeNull();
  });

  it("keeps the top-right corner square (radius 20/0/20/20)", () => {
    render(<QuestionBubble>Qual é o prazo?</QuestionBubble>);
    const bubble = screen.getByText("Qual é o prazo?");
    expect(bubble).toHaveClass("rounded-bubble", "rounded-tr-none");
  });

  it("not-sent shows the error line and retries", async () => {
    const onRetry = vi.fn();
    render(
      <QuestionBubble status="not-sent" time="Hoje, 14:31" onRetry={onRetry}>
        Qual é o prazo?
      </QuestionBubble>,
    );
    expect(screen.getByText(/Não enviada/)).toBeInTheDocument();
    expect(screen.queryByText("Hoje, 14:31")).toBeNull();
    await userEvent.click(screen.getByRole("button", { name: "Tentar de novo" }));
    expect(onRetry).toHaveBeenCalledTimes(1);
  });
});
