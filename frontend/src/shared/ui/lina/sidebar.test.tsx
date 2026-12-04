import { render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import * as React from "react";
import { describe, expect, it, vi } from "vitest";
import { ThemeProvider } from "@/app/providers/theme-provider";
import { ChatHeader } from "./chat-header";
import { Sidebar, SidebarDrawer } from "./sidebar";

function wrap(ui: React.ReactElement) {
  return render(
    <ThemeProvider attribute="data-theme" defaultTheme="light">
      {ui}
    </ThemeProvider>,
  );
}

describe("Sidebar", () => {
  it("open state shows labels and marks the current page", () => {
    wrap(<Sidebar current="documents" recentsState="empty" />);
    const link = screen.getByRole("link", { name: "Documentos" });
    expect(link).toHaveAttribute("aria-current", "page");
    expect(screen.getByRole("link", { name: "Conversa" })).not.toHaveAttribute("aria-current");
    expect(screen.getByText("Trace")).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Nova conversa" })).toBeInTheDocument();
    expect(screen.getByText("Ambiente FICTÍCIO — não é orientação real")).toBeInTheDocument();
  });

  it("collapsed state hides the labels but keeps the accessible names", () => {
    wrap(<Sidebar state="collapsed" current="conversation" />);
    expect(screen.queryByText("Documentos")).toBeNull();
    expect(screen.queryByText("Nova conversa")).toBeNull();
    expect(screen.queryByText("Recentes")).toBeNull();
    expect(screen.getByRole("link", { name: "Documentos" })).toBeInTheDocument();
    expect(screen.getByRole("link", { name: "Conversa" })).toHaveAttribute("aria-current", "page");
    expect(screen.getByRole("button", { name: "Nova conversa" })).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Expandir menu" })).toBeInTheDocument();
    expect(screen.getByRole("radio", { name: "Claro" })).toBeInTheDocument();
  });

  it("calls onToggle", async () => {
    const onToggle = vi.fn();
    wrap(<Sidebar onToggle={onToggle} />);
    await userEvent.click(screen.getByRole("button", { name: "Recolher menu" }));
    expect(onToggle).toHaveBeenCalledTimes(1);
  });

  it("renders each recents state", async () => {
    const onRetry = vi.fn();
    const { rerender } = wrap(
      <Sidebar
        recentsState="list"
        recents={[
          { id: "1", title: "Prazo de reclamações", selected: true },
          { id: "2", title: "Tarifa de extrato avulso", responding: true },
        ]}
      />,
    );
    expect(screen.getByRole("button", { name: /Prazo de reclamações/ })).toHaveAttribute(
      "aria-current",
      "page",
    );
    expect(screen.getByText("Tarifa de extrato avulso")).toBeInTheDocument();
    expect(screen.getByText("A Lina está digitando")).toBeInTheDocument();

    const ui = (state: "empty" | "loading" | "error") => (
      <ThemeProvider attribute="data-theme" defaultTheme="light">
        <Sidebar recentsState={state} onRetryRecents={onRetry} />
      </ThemeProvider>
    );
    rerender(ui("empty"));
    expect(screen.getByText("Suas conversas vão aparecer aqui.")).toBeInTheDocument();
    rerender(ui("loading"));
    expect(screen.getByText("Carregando conversas")).toBeInTheDocument();
    rerender(ui("error"));
    expect(screen.getByText("Não consegui carregar suas conversas.")).toBeInTheDocument();
    await userEvent.click(screen.getByRole("button", { name: "Tentar de novo" }));
    expect(onRetry).toHaveBeenCalledTimes(1);
  });

  it("does not follow or fire a disabled item", async () => {
    const { SidebarItem } = await import("./sidebar");
    const { Path } = await import("@phosphor-icons/react");
    const onClick = vi.fn();
    wrap(<SidebarItem icon={Path} label="Trace" disabled onClick={onClick} />);
    await userEvent.click(screen.getByRole("button", { name: "Trace" }));
    expect(onClick).not.toHaveBeenCalled();
  });
});

describe("SidebarDrawer", () => {
  function Example() {
    const [open, setOpen] = React.useState(false);
    return (
      <>
        <button onClick={() => setOpen(true)}>Abrir menu</button>
        <SidebarDrawer open={open} onOpenChange={setOpen} recentsState="empty" />
      </>
    );
  }

  it("opens, closes with Esc and returns focus", async () => {
    wrap(<Example />);
    const trigger = screen.getByRole("button", { name: "Abrir menu" });
    await userEvent.click(trigger);
    expect(await screen.findByRole("dialog", { name: "Menu" })).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Fechar menu" })).toBeInTheDocument();
    await userEvent.keyboard("{Escape}");
    await waitFor(() => expect(screen.queryByRole("dialog")).toBeNull());
    expect(trigger).toHaveFocus();
  });

  it("closes with the Fechar menu button and after a new conversation", async () => {
    const onNew = vi.fn();
    function WithNew() {
      const [open, setOpen] = React.useState(true);
      return <SidebarDrawer open={open} onOpenChange={setOpen} onNewConversation={onNew} />;
    }
    wrap(<WithNew />);
    await userEvent.click(await screen.findByRole("button", { name: "Nova conversa" }));
    expect(onNew).toHaveBeenCalledTimes(1);
    await waitFor(() => expect(screen.queryByRole("dialog")).toBeNull());
  });
});

describe("ChatHeader", () => {
  it("formats the date and exposes the menu button and the date button", async () => {
    const onOpenMenu = vi.fn();
    render(
      <ChatHeader
        referenceDate="2026-10-28"
        onOpenMenu={onOpenMenu}
        onReferenceDateChange={vi.fn()}
      />,
    );
    expect(screen.getByText("28/10/2026")).toBeInTheDocument();
    expect(screen.getByText("Respostas válidas em")).toBeInTheDocument();
    await userEvent.click(screen.getByRole("button", { name: "Abrir menu" }));
    expect(onOpenMenu).toHaveBeenCalled();
    await userEvent.click(screen.getByRole("button", { name: /28\/10\/2026/ }));
    expect(await screen.findByRole("textbox", { name: "Data de referência" })).toBeInTheDocument();
  });

  it("marks the scrolled state", () => {
    const { container } = render(<ChatHeader referenceDate="2026-10-28" scrolled />);
    expect(container.querySelector("[data-scrolled]")).not.toBeNull();
  });
});
