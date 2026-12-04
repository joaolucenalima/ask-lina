import { render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { describe, expect, it } from "vitest";
import { useConversation } from "../../model/use-conversation";
import { ChatConversation } from "./chat-conversation";

function Harness({ referenceDate = "2026-10-28" }: { referenceDate?: string }) {
  const conversation = useConversation();
  return (
    <>
      <button type="button" onClick={conversation.reset}>
        reset
      </button>
      <ChatConversation conversation={conversation} referenceDate={referenceDate} />
    </>
  );
}

const composer = () => screen.getByRole("textbox", { name: "Pergunta" });

describe("ChatConversation", () => {
  it("starts with the welcome content and an enabled composer", () => {
    render(<Harness />);
    expect(screen.getByRole("heading", { name: "Olá, eu sou a Lina" })).toBeInTheDocument();
    expect(screen.getByText("Exemplos de perguntas")).toBeInTheDocument();
    expect(composer()).toBeEnabled();
  });

  it("sends the typed question: bubble, pending answer, disabled composer, no welcome", async () => {
    render(<Harness />);
    await userEvent.type(composer(), "Qual o prazo?{Enter}");

    const log = screen.getByRole("log", { name: "Conversa com a Lina" });
    expect(log).toHaveTextContent("Qual o prazo?");
    expect(log).toHaveTextContent(/Hoje, \d{2}:\d{2}/);
    expect(screen.getByText("Lina está pensando")).toBeInTheDocument();
    expect(composer()).toBeDisabled();
    await waitFor(() => expect(screen.queryByText("Exemplos de perguntas")).toBeNull());
    expect(screen.queryByRole("heading", { name: "Olá, eu sou a Lina" })).toBeNull();
  });

  it("sends a suggestion when its chip is clicked", async () => {
    render(<Harness />);
    await userEvent.click(
      screen.getByRole("button", { name: /Que documentos preciso para o cadastro\?/ }),
    );
    expect(screen.getByRole("log")).toHaveTextContent("Que documentos preciso para o cadastro?");
    expect(screen.getByText("Lina está pensando")).toBeInTheDocument();
    expect(composer()).toBeDisabled();
  });

  it("returns to the welcome state on reset", async () => {
    render(<Harness />);
    await userEvent.type(composer(), "oi{Enter}");
    await userEvent.click(screen.getByRole("button", { name: "reset" }));
    expect(await screen.findByRole("heading", { name: "Olá, eu sou a Lina" })).toBeInTheDocument();
    expect(screen.queryByRole("log")).toBeNull();
    expect(composer()).toBeEnabled();
  });

  it("sends the question with the current reference date", async () => {
    const sent: Array<[string, string]> = [];
    function Spy() {
      const conversation = useConversation();
      return (
        <ChatConversation
          conversation={{
            ...conversation,
            send: (text, date) => {
              sent.push([text, date]);
              conversation.send(text, date);
            },
          }}
          referenceDate="2026-09-15"
        />
      );
    }
    render(<Spy />);
    await userEvent.type(composer(), "Qual o prazo?{Enter}");
    expect(sent).toEqual([["Qual o prazo?", "2026-09-15"]]);
  });
});
