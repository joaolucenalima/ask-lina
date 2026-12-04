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
  getDocumentsForDate,
} from "@/modules/documents";

const searchSchema = z.object({ date: z.iso.date().optional().catch(undefined) });

export const Route = createFileRoute("/documentos/$docVersion")({
  validateSearch: (search) => searchSchema.parse(search),
  loaderDeps: ({ search }) => ({ referenceDate: search.date ?? getTodayIsoDate() }),
  loader: async ({ deps, params }) => {
    const [document, grouped] = await Promise.all([
      getDocument(params.docVersion),
      getDocumentsForDate(deps.referenceDate),
    ]);
    const effectiveVersion = grouped.effective.find(
      (candidate) => candidate.docId === document?.docId,
    );

    return { document, effectiveVersion };
  },
  pendingComponent: DocumentPending,
  errorComponent: DocumentFailed,
  component: DocumentPage,
});

function DocumentPage() {
  const { referenceDate } = Route.useLoaderDeps();
  const { document, effectiveVersion } = Route.useLoaderData();
  const backLink = <Link to="/documentos" search={{ date: referenceDate }} />;

  return (
    <AppShell section="documents" showDocumentsMenu={false} referenceDate={referenceDate}>
      {document ? (
        <DocumentReading
          document={document}
          referenceDate={referenceDate}
          backLink={backLink}
          effectiveVersionLink={
            effectiveVersion && effectiveVersion.ref !== document.ref ? (
              <Link
                to="/documentos/$docVersion"
                params={{ docVersion: effectiveVersion.ref }}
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
