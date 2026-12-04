import { createFileRoute, useNavigate } from "@tanstack/react-router";
import { z } from "zod";
import { AppShell } from "@/app/layouts/app-shell";
import { ChatConversation, useConversation } from "@/modules/chat";
import { useSourcePanel } from "@/modules/documents";
import { getTodayIsoDate } from "@/shared/lib/date";
import { SourcePanel } from "@/shared/ui/lina/source-panel";

const SOURCE_PANEL_ID = "source-panel";

const searchSchema = z.object({
  date: z.iso.date().optional().catch(undefined),
  /** `chunk_id` of the cited source whose panel is open. */
  source: z.string().optional().catch(undefined),
});

export const Route = createFileRoute("/")({
  validateSearch: (search) => searchSchema.parse(search),
  component: HomeComponent,
});

function HomeComponent() {
  const { date, source } = Route.useSearch();
  const referenceDate = date ?? getTodayIsoDate();
  const navigate = useNavigate({ from: Route.fullPath });
  const conversation = useConversation();
  const panel = useSourcePanel();
  // The panel data is in memory only: a `source` param without it (reload) shows nothing.
  const panelOpen = Boolean(source) && panel.source?.id === source;

  function closePanel() {
    const trigger = document.querySelector<HTMLElement>("[data-slot=source-item][data-selected]");
    panel.close();
    void navigate({ search: (prev) => ({ ...prev, source: undefined }), replace: true });
    trigger?.focus();
  }

  return (
    <AppShell
      referenceDate={referenceDate}
      onReferenceDateChange={(next) =>
        // Replace: the date is a view setting, and Back must not step through dates while the
        // in-memory conversation stays as it is.
        void navigate({ search: (prev) => ({ ...prev, date: next }), replace: true })
      }
      onNewConversation={() => {
        conversation.reset();
        panel.close();
        void navigate({ search: (prev) => ({ ...prev, source: undefined }), replace: true });
      }}
    >
      <div className="flex min-h-0 w-full flex-1 justify-center gap-6">
        <div className="flex min-h-0 min-w-0 flex-1 justify-center">
          <ChatConversation
            conversation={conversation}
            referenceDate={referenceDate}
            selectedSourceId={panelOpen ? source : undefined}
            sourcePanelId={SOURCE_PANEL_ID}
            onSelectSource={(selected, answerDate) => {
              panel.open(selected, answerDate);
              void navigate({
                search: (prev) => ({ ...prev, source: selected.id }),
                replace: true,
              });
            }}
          />
        </div>
        {panelOpen && panel.source ? (
          <SourcePanel
            id={SOURCE_PANEL_ID}
            state={panel.state}
            fileName={panel.source.fileName}
            version={panel.document?.version ?? panel.source.version}
            effectiveFrom={panel.document?.effectiveFrom}
            items={panel.document?.items}
            highlightedItem={panel.source.item}
            onClose={closePanel}
            onRetry={panel.retry}
            className="shrink-0 self-start"
          />
        ) : null}
      </div>
    </AppShell>
  );
}
