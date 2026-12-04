import * as React from "react";
import type { SourcePanelState } from "@/shared/ui/lina/source-panel";
import type { Source } from "@/shared/ui/lina/source-types";
import { loadSourceDocument, type SourceDocument } from "../api/source-document";

type SourcePanelData = {
  /** The source being shown; `undefined` when nothing was opened. */
  source?: Source;
  state: SourcePanelState;
  document?: SourceDocument;
  /** Starts loading `source` for `referenceDate`. Call it from the click handler. */
  open: (source: Source, referenceDate: string) => void;
  retry: () => void;
  close: () => void;
};

/**
 * Data for the SourcePanel: the cited item of the cited version (the date only says whether that
 * version is in force) plus the other items of the document. Loading starts from `open` (an
 * event handler); a newer `open` or `close` aborts the one in flight.
 */
function useSourcePanel(): SourcePanelData {
  const [source, setSource] = React.useState<Source>();
  const [state, setState] = React.useState<SourcePanelState>("loading");
  const [document, setDocument] = React.useState<SourceDocument>();
  const controller = React.useRef<AbortController | null>(null);
  const last = React.useRef<{ source: Source; referenceDate: string } | null>(null);

  React.useEffect(() => () => controller.current?.abort(), []);

  const open = React.useCallback((next: Source, referenceDate: string) => {
    controller.current?.abort();
    const current = new AbortController();
    controller.current = current;
    last.current = { source: next, referenceDate };
    setSource(next);
    setState("loading");
    setDocument(undefined);
    loadSourceDocument(next, referenceDate, current.signal)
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
