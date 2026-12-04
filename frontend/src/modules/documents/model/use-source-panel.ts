import * as React from "react";
import type { SourcePanelState } from "@/shared/ui/lina/source-panel";
import type { SourceGroup } from "@/shared/ui/lina/source-types";
import { loadSourceDocuments, type SourceDocument } from "../api/source-document";

type SourcePanelData = {
  /** The source being shown; `undefined` when nothing was opened. */
  source?: SourceGroup;
  state: SourcePanelState;
  document?: SourceDocument;
  /** Starts loading `source` for `referenceDate`. Call it from the click handler. */
  open: (source: SourceGroup, referenceDate: string) => void;
  retry: () => void;
  close: () => void;
};

/**
 * Loads all cited versions, then keeps only the cited excerpts for the source panel.
 */
function useSourcePanel(): SourcePanelData {
  const [source, setSource] = React.useState<SourceGroup>();
  const [state, setState] = React.useState<SourcePanelState>("loading");
  const [document, setDocument] = React.useState<SourceDocument>();
  const controller = React.useRef<AbortController | null>(null);
  const last = React.useRef<{ source: SourceGroup; referenceDate: string } | null>(null);

  React.useEffect(() => () => controller.current?.abort(), []);

  const open = React.useCallback((next: SourceGroup, referenceDate: string) => {
    controller.current?.abort();
    const current = new AbortController();
    controller.current = current;
    last.current = { source: next, referenceDate };
    setSource(next);
    setState("loading");
    setDocument(undefined);
    loadSourceDocuments(
      next.sources.map((source) => ({
        id: source.id,
        docId: source.docId,
        version: source.version,
        item: source.item,
        fileName: source.fileName,
        excerpt: source.excerpt ?? "",
      })),
      referenceDate,
      current.signal,
    )
      .then((loaded) => {
        if (current.signal.aborted) return;
        setDocument(loaded);
        setState("open");
      })
      .catch(() => {
        if (!current.signal.aborted) setState("error");
      });
  }, []);

  const retry = React.useCallback(() => {
    if (last.current) open(last.current.source, last.current.referenceDate);
  }, [open]);

  const close = React.useCallback(() => {
    controller.current?.abort();
    last.current = null;
    setSource(undefined);
  }, []);

  return { source, state, document, open, retry, close };
}

export { useSourcePanel };
export type { SourcePanelData };
