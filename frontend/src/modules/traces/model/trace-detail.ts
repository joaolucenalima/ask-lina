import { getTrace, type TraceDetailResult } from "../api/traces";

const cache = new Map<string, Promise<TraceDetailResult>>();

/**
 * One request per trace id, shared by every render (React `use` needs a stable promise). A
 * failed lookup is dropped so "Tentar de novo" asks again.
 */
function loadTrace(traceId: string): Promise<TraceDetailResult> {
  let promise = cache.get(traceId);
  if (!promise) {
    promise = getTrace(traceId);
    cache.set(traceId, promise);
  }
  return promise;
}

function forgetTrace(traceId: string) {
  cache.delete(traceId);
}

function clearTraceCache() {
  cache.clear();
}

export { clearTraceCache, forgetTrace, loadTrace };
