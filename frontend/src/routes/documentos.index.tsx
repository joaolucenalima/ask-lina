import { Link, createFileRoute, useRouter } from "@tanstack/react-router";
import { z } from "zod";

import { getTodayIsoDate } from "@/shared/lib/date";
import { AppShell } from "@/app/layouts/app-shell";
import {
  DocumentsError,
  DocumentsList,
  DocumentsListSkeleton,
  getDocumentsForDate,
} from "@/modules/documents";

const searchSchema = z.object({ date: z.iso.date().optional().catch(undefined) });

export const Route = createFileRoute("/documentos/")({
  validateSearch: (search) => searchSchema.parse(search),
  loaderDeps: ({ search }) => ({ referenceDate: search.date ?? getTodayIsoDate() }),
  loader: ({ deps, abortController }) =>
    getDocumentsForDate(deps.referenceDate, abortController.signal),
  pendingMs: 0,
  pendingMinMs: 0,
  pendingComponent: DocumentsPending,
  errorComponent: DocumentsFailed,
  component: DocumentsPage,
});

function DocumentsPage() {
  const { referenceDate } = Route.useLoaderDeps();
  const { effective, other } = Route.useLoaderData();

  return (
    <AppShell section="documents" referenceDate={referenceDate}>
      <DocumentsList
        effective={effective}
        other={other}
        referenceDate={referenceDate}
        renderDocumentLink={(document) => (
          <Link
            to="/documentos/$docVersion"
            params={{ docVersion: document.ref }}
            search={{ date: referenceDate }}
          />
        )}
      />
    </AppShell>
  );
}

function DocumentsPending() {
  const { referenceDate } = Route.useLoaderDeps();

  return (
    <AppShell section="documents" referenceDate={referenceDate}>
      <DocumentsListSkeleton />
    </AppShell>
  );
}

function DocumentsFailed({ reset }: { reset: () => void }) {
  const router = useRouter();
  const { referenceDate } = Route.useLoaderDeps();

  return (
    <AppShell section="documents" referenceDate={referenceDate}>
      <DocumentsError
        onRetry={() => {
          reset();
          void router.invalidate();
        }}
      />
    </AppShell>
  );
}
