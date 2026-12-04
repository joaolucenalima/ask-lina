import { RouterProvider, createMemoryHistory, createRouter } from "@tanstack/react-router";
import { render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { describe, expect, it } from "vitest";
import { getTodayIsoDate } from "@/shared/lib/date";
import { formatIsoDate } from "@/shared/ui/date-field";
import { routeTree } from "../routeTree.gen";

async function renderAt(url: string) {
  const router = createRouter({
    routeTree,
    history: createMemoryHistory({ initialEntries: [url] }),
  });
  await router.load();
  render(<RouterProvider router={router} />);
  return router;
}

const pillName = /^Alterar a data de referência\. Respostas válidas em (.+)$/;

describe("home route reference date", () => {
  it("reads a valid ?date= into the header pill", async () => {
    await renderAt("/?date=2026-09-15");
    expect(await screen.findByRole("button", { name: pillName })).toHaveAccessibleName(
      /15\/09\/2026/,
    );
  });

  it.each(["/", "/?date=2026-02-31", "/?date=abc"])("falls back to today for %s", async (url) => {
    await renderAt(url);
    const pill = await screen.findByRole("button", { name: pillName });
    expect(pill).toHaveAccessibleName(new RegExp(formatIsoDate(getTodayIsoDate())));
  });

  it("changing the date updates the pill, the URL and the Documentos link", async () => {
    const router = await renderAt("/?date=2026-10-28");
    await userEvent.click(await screen.findByRole("button", { name: pillName }));
    await userEvent.selectOptions(await screen.findByRole("combobox", { name: "Escolha o ano" }), "2027");
    await userEvent.selectOptions(screen.getByRole("combobox", { name: "Escolha o mês" }), "0");
    await userEvent.click(await screen.findByRole("button", { name: /15 de janeiro/ }));

    expect(await screen.findByRole("button", { name: /15\/01\/2027/ })).toBeInTheDocument();
    expect(router.state.location.search).toEqual({ date: "2027-01-15" });
    const links = screen.getAllByRole("link", { name: /Documentos/ });
    expect(links[0]).toHaveAttribute("href", expect.stringContaining("date=2027-01-15"));
  });

  it("keeps the conversation when the date changes", async () => {
    await renderAt("/?date=2026-10-28");
    await userEvent.type(await screen.findByRole("textbox", { name: "Pergunta" }), "oi{Enter}");
    await userEvent.click(screen.getByRole("button", { name: pillName }));
    await userEvent.click(await screen.findByRole("button", { name: "Ir para o mês anterior" }));
    await userEvent.click(await screen.findByRole("button", { name: /15 de setembro/ }));
    expect(await screen.findByRole("button", { name: /15\/09\/2026/ })).toBeInTheDocument();
    expect(screen.getByRole("log")).toHaveTextContent("oi");
  });
});
