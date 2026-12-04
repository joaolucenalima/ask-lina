import * as React from "react";
import { createFileRoute, useNavigate } from "@tanstack/react-router";
import { z } from "zod";
import { AppShell } from "@/app/layouts/app-shell";
import { ChatConversation, useConversation } from "@/modules/chat";
import { useSourcePanel } from "@/modules/documents";
import { getTodayIsoDate } from "@/shared/lib/date";
import { SourcePanel } from "@/shared/ui/lina/source-panel";

import { loadEntries, sessionIdSchema } from "@/modules/chat/api/history";
import { useHistory } from "@/modules/chat/model/history-provider";
import type { ConversationEntry } from "@/modules/chat/model/conversation";
import { ApiError } from "@/shared/api/api";

const SOURCE_PANEL_ID = "source-panel";

const searchSchema = z.object({
  session: sessionIdSchema.optional().catch(undefined),
  date: z.iso.date().optional().catch(undefined),
  /** `chunk_id` of the cited source whose panel is open. */
  source: z.string().optional().catch(undefined),
});

export const Route = createFileRoute("/")({
  validateSearch: (search) => searchSchema.parse(search),
  component: HomeComponent,
});

function HomeComponent() {
  const { session } = Route.useSearch();
  const [draft, setDraft] = React.useState(() => crypto.randomUUID());
  const active = session ?? draft;

  return (
    <SessionView
      key={active}
      session={active}
      restore={Boolean(session && session !== draft)}
      onNew={() => setDraft(crypto.randomUUID())}
    />
  );
}

function SessionView({
  session,
  restore,
  onNew,
}: {
  session: string;
  restore: boolean;
  onNew: () => void;
}) {
  const { date } = Route.useSearch();
  const navigate = useNavigate({ from: "/" });
  const history = useHistory();
  const [entries, setEntries] = React.useState<ConversationEntry[]>();
  const [error, setError] = React.useState<ApiError | Error>();
  const [attempt, setAttempt] = React.useState(0);
  const bootstrapping = history.state === "loading";

  React.useEffect(() => {
    if (!restore || bootstrapping) return;
    const controller = new AbortController();
    loadEntries(session, controller.signal).then(
      (result) => {
        if (!controller.signal.aborted) setEntries(result);
      },
      (failure: Error) => {
        if (!controller.signal.aborted) setError(failure);
      },
    );
    return () => controller.abort();
  }, [session, restore, attempt, bootstrapping]);

  const newConversation = () => {
    onNew();
    void navigate({ search: (prev) => ({ ...prev, session: undefined, source: undefined }) });
  };

  if (restore && !entries) {
    return (
      <AppShell
        referenceDate={date ?? getTodayIsoDate()}
        activeSession={session}
        onNewConversation={newConversation}
      >
        {error ? (
          <div role="alert">
            <p>
              {error instanceof ApiError && error.detail
                ? error.detail
                : "Não consegui abrir a conversa."}
            </p>
            {!(error instanceof ApiError && error.status === 404) && (
              <button
                type="button"
                onClick={() => {
                  setError(undefined);
                  setAttempt(attempt + 1);
                }}
              >
                Tentar de novo
              </button>
            )}
          </div>
        ) : (
          <p role="status">Carregando conversa…</p>
        )}
      </AppShell>
    );
  }

  return <ConversationView session={session} entries={entries} onNew={newConversation} />;
}

function ConversationView({
  session,
  entries,
  onNew,
}: {
  session: string;
  entries?: ConversationEntry[];
  onNew: () => void;
}) {
  const { date, source, session: savedSession } = Route.useSearch();
  const referenceDate = date ?? getTodayIsoDate();
  const navigate = useNavigate({ from: Route.fullPath });
  const { state, refresh } = useHistory();
  const mounted = React.useRef(false);
  React.useEffect(() => {
    mounted.current = true;
    return () => {
      mounted.current = false;
    };
  }, []);
  const conversation = useConversation(session, entries, (id) => {
    void refresh().then((sessions) => {
      if (mounted.current && !savedSession && sessions?.some((item) => item.session_id === id)) {
        void navigate({ search: (prev) => ({ ...prev, session: id }), replace: true });
      }
    });
  });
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
      activeSession={savedSession}
      onNewConversation={onNew}
      sideContent={
        panelOpen && panel.source ? (
          <SourcePanel
            id={SOURCE_PANEL_ID}
            state={panel.state}
            fileName={panel.source.fileName}
            version={panel.document?.version ?? panel.source.sources[0]?.version}
            effectiveFrom={panel.document?.effectiveFrom}
            items={panel.document?.items}
            highlightedItem={panel.source.sources[0]?.item}
            highlightedVersion={panel.source.sources[0]?.version}
            onClose={closePanel}
            onRetry={panel.retry}
            className="shrink-0 min-[72rem]:self-stretch min-[72rem]:h-full min-[72rem]:max-h-full"
          />
        ) : null
      }
    >
      <div className="flex min-h-0 w-full max-w-220 flex-1 justify-center">
        <ChatConversation
          bootstrapping={state === "loading"}
          animateWelcome={!savedSession && entries === undefined}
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
    </AppShell>
  );
}
