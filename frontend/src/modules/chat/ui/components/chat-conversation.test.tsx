import { render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { finalPayload, frame, jsonResponse, sseResponse } from "@/test/sse";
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

/** A stream that never ends, so the answer stays pending. */
function hangingResponse(): Response {
  return new Response(new ReadableStream<Uint8Array>(), {
    headers: { "Content-Type": "text/event-stream" },
  });
}

const fetchMock = vi.fn();
beforeEach(() => {
  fetchMock.mockReset().mockImplementation(() => Promise.resolve(hangingResponse()));
  vi.stubGlobal("fetch", fetchMock);
});
afterEach(() => vi.unstubAllGlobals());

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

  describe("with the chat stream", () => {
    const startedFrame = frame("status", {
      stage: "started",
      message: "Começando…",
      trace_id: "trace-1",
    });

    it("posts the question with a session id and the reference date", async () => {
      render(<Harness referenceDate="2026-09-15" />);
      await userEvent.type(composer(), "Qual o prazo?{Enter}");
      const [url, init] = fetchMock.mock.calls[0] as [string, RequestInit];
      expect(url).toBe("/api/chat");
      const body = JSON.parse(init.body as string) as Record<string, string>;
      expect(body).toMatchObject({ question: "Qual o prazo?", reference_date: "2026-09-15" });
      expect(body.session_id).toMatch(/^[A-Za-z0-9_-]{1,64}$/);
    });

    it("uses a new session id after reset", async () => {
      render(<Harness />);
      await userEvent.type(composer(), "um{Enter}");
      await userEvent.click(screen.getByRole("button", { name: "reset" }));
      await userEvent.type(await screen.findByRole("textbox", { name: "Pergunta" }), "dois{Enter}");
      const ids = fetchMock.mock.calls.map(
        ([, init]) =>
          (JSON.parse((init as RequestInit).body as string) as { session_id: string }).session_id,
      );
      expect(ids[0]).not.toBe(ids[1]);
    });

    it("streams a draft, then shows the answered text with its sources", async () => {
      let release!: () => void;
      const gate = new Promise<void>((resolve) => (release = resolve));
      const encoder = new TextEncoder();
      fetchMock.mockImplementation(() =>
        Promise.resolve(
          new Response(
            new ReadableStream<Uint8Array>({
              async start(controller) {
                controller.enqueue(encoder.encode(startedFrame));
                controller.enqueue(
                  encoder.encode(frame("delta", { text: "O prazo ", attempt: 0 })),
                );
                controller.enqueue(
                  encoder.encode(frame("delta", { text: "é rascunho", attempt: 0 })),
                );
                await gate;
                controller.enqueue(encoder.encode(frame("final", finalPayload())));
                controller.close();
              },
            }),
            { headers: { "Content-Type": "text/event-stream" } },
          ),
        ),
      );
      render(<Harness />);
      await userEvent.type(composer(), "Qual o prazo?{Enter}");

      const draft = await screen.findByText(/O prazo é rascunho/);
      expect(draft.closest("[data-slot=answer-block]")).toHaveAttribute("data-status", "draft");
      expect(document.querySelector("[data-slot='typing-indicator']")).toBeNull();
      expect(composer()).toBeDisabled();

      release();
      expect(await screen.findByText("O prazo é de cinco dias úteis.")).toBeInTheDocument();
      expect(screen.queryByText(/rascunho/)).toBeNull();
      expect(screen.getByRole("button", { name: /regulamento-v2\.md/ })).toBeInTheDocument();
      expect(screen.queryByText(/Ticket #/)).toBeNull();
      expect(screen.queryByText(/Limites da informação/i)).toBeNull();
      await waitFor(() => expect(composer()).toBeEnabled());
      expect(composer()).toHaveFocus();
    });

    it("shows backend progress while waiting for the first answer text", async () => {
      const encoder = new TextEncoder();
      fetchMock.mockResolvedValueOnce(
        new Response(
          new ReadableStream<Uint8Array>({
            start(controller) {
              controller.enqueue(
                encoder.encode(
                  frame("status", {
                    stage: "started",
                    message: "Começando…",
                    trace_id: "trace-1",
                  }) +
                    frame("status", {
                      stage: "searching",
                      message: "Buscando no regulamento…",
                    }),
                ),
              );
            },
          }),
          { headers: { "Content-Type": "text/event-stream" } },
        ),
      );
      render(<Harness />);
      await userEvent.type(composer(), "Qual o prazo?{Enter}");
      const progress = await screen.findByText("Buscando no regulamento…");
      expect(progress).toHaveAttribute("role", "status");
      expect(screen.getByText("Buscando no regulamento…").parentElement).toContainElement(
        document.querySelector("[data-slot='typing-indicator']"),
      );
    });

    it("shows the ticket pill when the answer is an escalation", async () => {
      fetchMock.mockImplementation(() =>
        Promise.resolve(
          sseResponse([
            startedFrame,
            frame(
              "final",
              finalPayload({
                action: "abstain_and_escalate",
                answer: "Não sei, vou chamar alguém.",
                ticketId: "ESC-2026-0142",
                citations: [],
              }),
            ),
          ]),
        ),
      );
      render(<Harness />);
      await userEvent.type(composer(), "Posso investir em cripto?{Enter}");
      expect(await screen.findByText("Não sei, vou chamar alguém.")).toBeInTheDocument();
      expect(screen.getByText("Ticket #ESC-2026-0142")).toBeInTheDocument();
    });

    it("shows the generic unavailable message on 503 and retries with a new request", async () => {
      fetchMock.mockResolvedValueOnce(
        jsonResponse(
          { detail: "A Lina está indisponível no momento. Tente novamente mais tarde." },
          { status: 503 },
        ),
      );
      render(<Harness />);
      await userEvent.type(composer(), "Qual o prazo?{Enter}");
      expect(
        await screen.findByText("A Lina está indisponível no momento. Tente novamente mais tarde."),
      ).toBeInTheDocument();
      await waitFor(() => expect(composer()).toBeEnabled());

      fetchMock.mockResolvedValueOnce(sseResponse([startedFrame, frame("final", finalPayload())]));
      await userEvent.click(screen.getByRole("button", { name: "Tentar de novo" }));
      expect(await screen.findByText("O prazo é de cinco dias úteis.")).toBeInTheDocument();
      expect(fetchMock).toHaveBeenCalledTimes(2);
      const bodies = fetchMock.mock.calls.map(([, init]) => (init as RequestInit).body);
      expect(bodies[0]).toBe(bodies[1]);
    });

    it("says how long to wait on 429", async () => {
      fetchMock.mockResolvedValueOnce(
        jsonResponse(
          { detail: "Muitas perguntas" },
          { status: 429, headers: { "Retry-After": "12" } },
        ),
      );
      render(<Harness />);
      await userEvent.type(composer(), "oi{Enter}");
      expect(await screen.findByText(/Aguarde 12 segundos/)).toBeInTheDocument();
    });

    it.each([
      [
        "an error event",
        [frame("error", { message: "Tive um problema interno." })],
        /Tive um problema interno/,
      ],
      ["a stream that ends without final", [startedFrame], /A resposta foi interrompida/],
      [
        "an invalid final",
        [frame("final", { ...finalPayload(), answer: { action: "answer" } })],
        /A resposta foi interrompida/,
      ],
    ])("shows the retry state for %s", async (_name, frames, message) => {
      fetchMock.mockResolvedValueOnce(sseResponse(frames));
      render(<Harness />);
      await userEvent.type(composer(), "oi{Enter}");
      expect(await screen.findByText(message)).toBeInTheDocument();
      expect(screen.getByRole("button", { name: "Tentar de novo" })).toBeInTheDocument();
    });

    it("shows the retry state on a network failure", async () => {
      fetchMock.mockRejectedValueOnce(new TypeError("Failed to fetch"));
      render(<Harness />);
      await userEvent.type(composer(), "oi{Enter}");
      expect(await screen.findByText(/A resposta foi interrompida/)).toBeInTheDocument();
    });

    it("aborts the stream on unmount", async () => {
      const { unmount } = render(<Harness />);
      await userEvent.type(composer(), "oi{Enter}");
      const signal = (fetchMock.mock.calls[0]![1] as RequestInit).signal!;
      expect(signal.aborted).toBe(false);
      unmount();
      expect(signal.aborted).toBe(true);
    });
  });
});
