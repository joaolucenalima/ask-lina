import * as React from "react";
import { listSessions } from "../api/history";

type Sessions = Awaited<ReturnType<typeof listSessions>>["sessions"];

function useHistoryState() {
  const [sessions, setSessions] = React.useState<Sessions>([]);
  const [state, setState] = React.useState<"loading" | "list" | "empty" | "error">("loading");
  const controller = React.useRef<AbortController | null>(null);

  const refresh = React.useCallback(async () => {
    controller.current?.abort();
    const current = new AbortController();
    controller.current = current;

    try {
      const { sessions: next } = await listSessions(current.signal);
      if (current.signal.aborted) return;
      setSessions(next);
      setState(next.length ? "list" : "empty");
      return next;
    } catch {
      if (!current.signal.aborted) setState("error");
    }
  }, []);

  const retry = React.useCallback(() => {
    setState("loading");
    void refresh();
  }, [refresh]);

  React.useEffect(() => {
    void refresh();
    return () => controller.current?.abort();
  }, [refresh]);

  return { sessions, state, refresh, retry };
}

const HistoryContext = React.createContext<ReturnType<typeof useHistoryState> | null>(null);

function HistoryProvider({ children }: { children: React.ReactNode }) {
  const history = useHistoryState();
  return <HistoryContext.Provider value={history}>{children}</HistoryContext.Provider>;
}

function useHistory() {
  const history = React.useContext(HistoryContext);
  if (!history) throw new Error("HistoryProvider is missing");
  return history;
}

export { HistoryProvider, useHistory };
