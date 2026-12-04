import { createFileRoute, useNavigate } from "@tanstack/react-router";
import { z } from "zod";
import { AppShell } from "@/app/layouts/app-shell";
import { ChatConversation, useConversation } from "@/modules/chat";
import { getTodayIsoDate } from "@/shared/lib/date";

const searchSchema = z.object({ date: z.iso.date().optional().catch(undefined) });

export const Route = createFileRoute("/")({
  validateSearch: (search) => searchSchema.parse(search),
  component: HomeComponent,
});

function HomeComponent() {
  const { date } = Route.useSearch();
  const referenceDate = date ?? getTodayIsoDate();
  const navigate = useNavigate({ from: Route.fullPath });
  const conversation = useConversation();

  return (
    <AppShell
      referenceDate={referenceDate}
      onReferenceDateChange={(next) =>
        // Replace: the date is a view setting, and Back must not step through dates while the
        // in-memory conversation stays as it is.
        void navigate({ search: { date: next }, replace: true })
      }
      onNewConversation={conversation.reset}
    >
      <ChatConversation conversation={conversation} referenceDate={referenceDate} />
    </AppShell>
  );
}
