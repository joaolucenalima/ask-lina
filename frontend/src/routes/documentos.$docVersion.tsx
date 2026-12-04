import { Link, createFileRoute, useRouter } from "@tanstack/react-router";
import { z } from "zod";

import { getTodayIsoDate } from "@/shared/lib/date";
import { AppShell } from "@/app/layouts/app-shell";
import {
  DocumentNotFound,
  DocumentReading,
  DocumentReadingError,
  DocumentReadingSkeleton,
  getDocument,
} from "@/modules/documents";

const searchSchema = z.object({
  date: z.iso.date().optional().catch(undefined),
});

export const Route = createFileRoute("/documentos/$docVersion")({
  validateSearch: (search) => searchSchema.parse(search),
  loaderDeps: ({ search }) => ({
    referenceDate: search.date ?? getTodayIsoDate(),
  }),
  loader: ({ deps, params, abortController }) =>
    getDocument(params.docVersion, deps.referenceDate, abortController.signal),
  pendingComponent: DocumentPending,
  errorComponent: DocumentFailed,
  component: DocumentPage,
});

function DocumentPage() {
  const { referenceDate } = Route.useLoaderDeps();
  const document = Route.useLoaderData();
  const backLink = <Link to="/documentos" search={{ date: referenceDate }} />;

  return (
    <AppShell section="documents" showDocumentsMenu={false} referenceDate={referenceDate}>
      {document ? (
        <DocumentReading
          key={document.ref}
          document={document}
          backLink={backLink}
          effectiveVersionLink={
            document.effectiveVersion && document.effectiveVersion !== document.version ? (
              <Link
                to="/documentos/$docVersion"
                params={{ docVersion: `${document.docId}@${document.effectiveVersion}` }}
                search={{ date: referenceDate }}
              />
            ) : undefined
          }
        />
      ) : (
        <DocumentNotFound backLink={backLink} />
      )}
    </AppShell>
  );
}

function DocumentPending() {
  const { referenceDate } = Route.useLoaderDeps();

  return (
    <AppShell section="documents" showDocumentsMenu={false} referenceDate={referenceDate}>
      <DocumentReadingSkeleton />
    </AppShell>
  );
}

function DocumentFailed({ reset }: { reset: () => void }) {
  const router = useRouter();
  const { referenceDate } = Route.useLoaderDeps();

  return (
    <AppShell section="documents" showDocumentsMenu={false} referenceDate={referenceDate}>
      <DocumentReadingError
        backLink={<Link to="/documentos" search={{ date: referenceDate }} />}
        onRetry={() => {
          reset();
          void router.invalidate();
        }}
      />
    </AppShell>
  );
}
