import { render, screen } from "@testing-library/react";
import { describe, expect, it } from "vitest";
import { ConversationEvent } from "./conversation-event";

describe("ConversationEvent", () => {
  it("is a status region with the ticket", () => {
    render(<ConversationEvent ticketId="ESC-2026-0142" />);
    const status = screen.getByRole("status");
    expect(status).toHaveTextContent("Encaminhado para a equipe");
    expect(status).toHaveTextContent("Ticket #ESC-2026-0142");
    expect(status).toHaveTextContent("Uma pessoa vai responder pelo canal digital.");
  });
});
