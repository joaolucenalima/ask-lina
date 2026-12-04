import { motion } from "motion/react";
import { X } from "@phosphor-icons/react";
import * as React from "react";
import { riseWhen, useMotionAllowed } from "@/shared/lib/motion";
import { cn } from "@/shared/lib/utils";
import { Button } from "@/shared/ui/button";
import { Icon } from "@/shared/ui/icon";
import { RetryButton } from "@/shared/ui/retry-button";
import { Sheet, SheetContent, SheetTitle, sheetSurfaceClasses } from "@/shared/ui/sheet";
import { Skeleton } from "@/shared/ui/skeleton";
import { formatIsoDate, type SourcePanelItem } from "./source-types";

type SourcePanelState = "open" | "loading" | "error";
type SourcePanelVariant = "docked" | "sheet" | "auto";

type SourcePanelProps = {
  state?: SourcePanelState;
  /** Heading, e.g. `regulamento-v2.md`. */
  fileName: string;
  /** Subtitle, e.g. "Versão 2.0 · vigente desde 01/10/2026". Ignored when `version` is given. */
  versionLabel?: string;
  /** Builds the subtitle from version + ISO `effectiveFrom`: "Versão 2.0 · vigente desde 01/10/2026". */
  version?: string;
  effectiveFrom?: string;
  /** Document items listed in the body (state `open`). */
  items?: SourcePanelItem[];
  /** Item number to highlight and scroll into view (e.g. `5.2`). */
  highlightedItem?: string;
  highlightedVersion?: string;
  /** Whether the panel is shown. Lets a `sheet` play its exit animation; docked returns `null`. */
  open?: boolean;
  /** Close button, Esc (both variants), overlay tap and swipe down (sheet). */
  onClose: () => void;
  /** "Tentar de novo" in the error state. */
  onRetry?: () => void;
  /**
   * `docked` renders an `<aside>` (360px) beside the conversation, non-modal. `sheet` renders a
   * modal bottom sheet. `auto` (default) picks `docked` from the 1152px breakpoint and `sheet`
   * below it, following `matchMedia`.
   */
  variant?: SourcePanelVariant;
  /** Set on the root element so source items can point to it with `aria-controls`. */
  id?: string;
  className?: string;
};

const DOCKED_QUERY = "(min-width: 72rem)";

function subscribe(onChange: () => void) {
  const mql = window.matchMedia(DOCKED_QUERY);
  mql.addEventListener("change", onChange);
  return () => mql.removeEventListener("change", onChange);
}

/** True when there is room to dock the panel. Defaults to docked when `matchMedia` is unavailable (SSR). */
function useIsDesktop() {
  return React.useSyncExternalStore(
    subscribe,
    () => window.matchMedia(DOCKED_QUERY).matches,
    () => true,
  );
}

function normalizeCitationText(value: string): { text: string; starts: number[]; ends: number[] } {
  let text = "";
  const starts: number[] = [];
  const ends: number[] = [];
  const clusters = value.matchAll(/\P{M}\p{M}*/gu);

  for (const match of clusters) {
    const character = match[0];
    const start = match.index;
    const end = start + character.length;
    let normalized = character
      .normalize("NFKC")
      .toLowerCase()
      .replace(/[“”]/g, '"')
      .replace(/’/g, "'");

    if (/\s/u.test(normalized)) normalized = " ";
    for (const normalizedCharacter of normalized) {
      if (normalizedCharacter === " " && text.endsWith(" ")) {
        ends[ends.length - 1] = end;
        continue;
      }
      text += normalizedCharacter;
      for (let index = 0; index < normalizedCharacter.length; index += 1) {
        starts.push(start);
        ends.push(end);
      }
    }
  }

  while (text.startsWith(" ")) {
    text = text.slice(1);
    starts.shift();
    ends.shift();
  }
  while (text.endsWith(" ")) {
    text = text.slice(0, -1);
    starts.pop();
    ends.pop();
  }

  return { text, starts, ends };
}

function excerptRange(text: string, excerpt: string, fromIndex = 0): [number, number] | undefined {
  if (!excerpt) return undefined;

  const exactStart = text.indexOf(excerpt, fromIndex);
  if (exactStart >= 0) return [exactStart, exactStart + excerpt.length];

  const normalizedText = normalizeCitationText(text);
  const normalizedExcerpt = normalizeCitationText(excerpt).text.replace(
    /^[ .;:,"']+|[ .;:,"']+$/g,
    "",
  );
  if (!normalizedExcerpt) return undefined;

  const normalizedStart = normalizedText.starts.findIndex((start) => start >= fromIndex);
  const startAt = normalizedText.text.indexOf(normalizedExcerpt, Math.max(0, normalizedStart));
  if (startAt < 0) return undefined;

  const endAt = startAt + normalizedExcerpt.length - 1;
  const originalStart = normalizedText.starts[startAt];
  const originalEnd = normalizedText.ends[endAt];
  if (originalStart === undefined || originalEnd === undefined) return undefined;

  return [originalStart, originalEnd];
}

function HighlightedExcerpt({ text, excerpts = [] }: { text: string; excerpts?: string[] }) {
  const ranges = excerpts
    .map((excerpt) => excerptRange(text, excerpt))
    .filter((range): range is [number, number] => Boolean(range))
    .sort(([left], [right]) => left - right)
    .reduce<[number, number][]>((merged, range) => {
      const last = merged.at(-1);
      if (last && range[0] <= last[1]) last[1] = Math.max(last[1], range[1]);
      else merged.push([...range]);
      return merged;
    }, []);
  if (ranges.length === 0) return <>{text}</>;

  const parts: React.ReactNode[] = [];
  let cursor = 0;
  for (const [start, end] of ranges) {
    parts.push(text.slice(cursor, start));
    parts.push(
      <mark key={start} className="rounded-xs bg-source-highlight px-0.5">
        {text.slice(start, end)}
      </mark>,
    );
    cursor = end;
  }
  parts.push(text.slice(cursor));

  return <>{parts}</>;
}

function PanelBody({
  state,
  items,
  highlightedItem,
  highlightedVersion,
  onRetry,
  showVersions,
}: Pick<
  SourcePanelProps,
  "state" | "items" | "highlightedItem" | "highlightedVersion" | "onRetry"
> & {
  showVersions: boolean;
}) {
  const highlightRef = React.useRef<HTMLElement | null>(null);

  React.useEffect(() => {
    highlightRef.current?.scrollIntoView?.({ block: "center" });
  }, [highlightedItem, highlightedVersion, state]);

  return (
    <div data-slot="source-panel-body" className="flex min-h-0 flex-1 flex-col gap-4">
      {state === "loading" ? (
        <div role="status" aria-busy className="flex flex-col gap-3">
          <span className="sr-only">Carregando o documento</span>
          {Array.from({ length: 6 }, (_, index) => (
            <Skeleton key={index} className="h-16" />
          ))}
        </div>
      ) : state === "error" ? (
        <div role="alert" className="flex flex-col items-start gap-2">
          <p className="text-small font-semibold">Não consegui abrir o documento.</p>
          <p className="text-small text-muted-foreground">
            Confira a conexão e tente de novo. Sua conversa continua aqui.
          </p>
          <RetryButton onClick={onRetry} />
        </div>
      ) : (
        <ul className="m-0 flex min-h-0 list-none flex-col gap-2 overflow-y-auto p-0">
          {(items ?? []).map((item) => {
            const excerpts = item.excerpts ?? (item.excerpt ? [item.excerpt] : []);
            const current =
              item.number === highlightedItem &&
              (highlightedVersion === undefined || item.version === highlightedVersion);
            const highlighted = current || excerpts.length > 0;
            return (
              <li
                key={item.id ?? `${item.version ?? ""}:${item.number}`}
                ref={current ? (node) => void (highlightRef.current = node) : undefined}
                data-highlighted={highlighted || undefined}
                aria-current={current ? "true" : undefined}
                className={cn("rounded-small p-2", highlighted && "bg-source-highlight/30")}
              >
                <h3 className="text-small font-bold">
                  {showVersions && item.version ? `Versão ${item.version} · ` : ""}
                  {item.number} {item.title}
                </h3>
                <p className="text-small whitespace-pre-line">
                  <HighlightedExcerpt text={item.text} excerpts={excerpts} />
                </p>
              </li>
            );
          })}
        </ul>
      )}
    </div>
  );
}

/**
 * Source document panel. States: `open` (items, with `highlightedItem` marked and scrolled into
 * view), `loading` (6 skeleton blocks) and `error` (message + retry).
 *
 * Responsive via `variant`: docked `<aside aria-label="Fonte: …">` (non-modal, Esc closes it) or
 * a modal bottom `Sheet` (focus trap; Esc, overlay tap and swipe down close it). When it opens,
 * focus moves to the heading. Returning focus to the SourceItem that opened a docked panel is
 * the caller's job (the sheet restores it itself).
 */
function SourcePanel({
  state = "open",
  fileName,
  versionLabel,
  version,
  effectiveFrom,
  items,
  highlightedItem,
  highlightedVersion,
  open = true,
  onClose,
  onRetry,
  variant = "auto",
  id,
  className,
}: SourcePanelProps) {
  const isDesktop = useIsDesktop();
  const motionAllowed = useMotionAllowed();
  const mode = variant === "auto" ? (isDesktop ? "docked" : "sheet") : variant;
  const headingRef = React.useRef<HTMLHeadingElement>(null);
  const hasMultipleVersions = new Set((items ?? []).map((item) => item.version)).size > 1;

  const subtitle =
    versionLabel ??
    (version
      ? `Versão ${version}${effectiveFrom ? ` · vigente desde ${formatIsoDate(effectiveFrom)}` : ""}`
      : undefined);

  React.useEffect(() => {
    if (mode === "docked" && open) headingRef.current?.focus();
  }, [mode, open]);

  const headingClasses = "text-body font-bold outline-none";
  const header = (heading: React.ReactNode) => (
    <div data-slot="source-panel-header" className="flex items-start justify-between gap-3">
      <div className="min-w-0">
        {heading}
        {subtitle ? <p className="text-caption text-muted-foreground">{subtitle}</p> : null}
      </div>
      <Button
        variant="icon"
        size="m"
        aria-label="Fechar"
        className="shrink-0 bg-fill-1"
        onClick={onClose}
      >
        <Icon icon={X} size="m" />
      </Button>
    </div>
  );
  const body = (
    <PanelBody
      state={state}
      items={items}
      highlightedItem={highlightedItem}
      highlightedVersion={highlightedVersion}
      onRetry={onRetry}
      showVersions={hasMultipleVersions}
    />
  );

  if (mode === "sheet") {
    return (
      <Sheet
        side="bottom"
        open={open}
        onOpenChange={(next) => {
          if (!next) onClose();
        }}
      >
        <SheetContent
          id={id}
          data-slot="source-panel"
          initialFocus={headingRef}
          className={cn(
            "h-155 sm:max-w-160 data-starting-style:[transform:none] motion-safe:animate-[source-panel-enter-up_var(--duration-open)_var(--ease-standard)]",
            className,
          )}
        >
          {header(
            <SheetTitle ref={headingRef} tabIndex={-1} className={headingClasses}>
              {fileName}
            </SheetTitle>,
          )}
          {body}
        </SheetContent>
      </Sheet>
    );
  }

  if (!open) return null;
  return (
    <motion.aside
      {...riseWhen(motionAllowed)}
      id={id}
      data-slot="source-panel"
      aria-label={`Fonte: ${fileName}`}
      onKeyDown={(event) => {
        if (event.key === "Escape") onClose();
      }}
      className={cn(
        sheetSurfaceClasses,
        "max-h-170 w-(--source-panel-width) max-w-full rounded-large",
        className,
      )}
    >
      {header(
        <h2 ref={headingRef} tabIndex={-1} className={headingClasses}>
          {fileName}
        </h2>,
      )}
      {body}
    </motion.aside>
  );
}

export { SourcePanel };
export type { SourcePanelProps, SourcePanelState, SourcePanelVariant };
