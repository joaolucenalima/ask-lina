import { createFileRoute } from "@tanstack/react-router";
import { AppShell } from "@/app/layouts/app-shell";
import { ChatWelcome } from "@/modules/chat";

export const Route = createFileRoute("/")({
  component: HomeComponent,
});

/** Local date as ISO `yyyy-mm-dd` (placeholder until the reference date lives in the URL). */
function todayIso() {
  const now = new Date();
  const month = String(now.getMonth() + 1).padStart(2, "0");
  const day = String(now.getDate()).padStart(2, "0");
  return `${now.getFullYear()}-${month}-${day}`;
}

function HomeComponent() {
  return (
    <AppShell referenceDate={todayIso()}>
      <ChatWelcome />
    </AppShell>
  );
}
