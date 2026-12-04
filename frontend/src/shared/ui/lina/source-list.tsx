import { FileText } from "@phosphor-icons/react";
import * as React from "react";
import { cn } from "@/shared/lib/utils";
import { Icon } from "@/shared/ui/icon";
import { groupSources, type Source } from "./source-types";

type SourceItemProps = Omit<React.ComponentProps<"button">, "children"> & {
  /** File name only, e.g. `regulamento-v2.md`. Version and item live in the SourcePanel. */
  fileName: string;
  /** True for the source whose panel is open (`aria-pressed`). */
  selected?: boolean;
  referenceCount?: number;
};

/**
 * Clickable source chip: FileText icon + file name. The selected state uses
 * `--color-source-highlight` (same hue as Penpot's `--palette-teal-50`, slightly stronger).
 * Pass `aria-controls` with the SourcePanel id so assistive tech links the two.
 */
function SourceItem({
  className,
  fileName,
  selected = false,
  referenceCount,
  type,
  ...props
}: SourceItemProps) {
  return (
    <button
      data-slot="source-item"
      data-selected={selected || undefined}
      type={type ?? "button"}
      aria-pressed={selected}
      className={cn(
        "focus-ring inline-flex max-w-full items-center gap-2 rounded-small px-2 py-1 text-small text-foreground transition-colors duration-(--duration-quick) ease-standard hover:bg-tint-hover",
        selected && "bg-source-highlight hover:bg-source-highlight",
        className,
      )}
      {...props}
    >
      <Icon icon={FileText} size="s" />
      <span className="min-w-0 truncate">{fileName}</span>
      {referenceCount ? (
        <span className="shrink-0 text-caption text-muted-foreground">
          {referenceCount} {referenceCount === 1 ? "referência" : "referências"}
        </span>
      ) : null}
    </button>
  );
}

type SourceListProps = Omit<React.ComponentProps<"div">, "children" | "onSelect"> & {
  sources: Source[];
  /** `docId` of the document whose panel is open. */
  selectedId?: string;
  onSelect?: (id: string) => void;
  /** `id` of the SourcePanel element, forwarded as `aria-controls` on every item. */
  controlsId?: string;
  /** Prefix that scopes this answer's document IDs across conversation turns. */
  idPrefix?: string;
};

/** "FONTES" title followed by one entry per document. Renders nothing for an empty list. */
function SourceList({
  className,
  sources,
  selectedId,
  onSelect,
  controlsId,
  idPrefix,
  ...props
}: SourceListProps) {
  const titleId = React.useId();
  if (sources.length === 0) return null;
  const groups = groupSources(sources, idPrefix);
  return (
    <div data-slot="source-list" className={cn("flex flex-col gap-1", className)} {...props}>
      <p
        id={titleId}
        className="text-caption font-bold tracking-[0.6px] text-muted-foreground uppercase"
      >
        Fontes
      </p>
      <ul aria-labelledby={titleId} className="m-0 flex list-none flex-col items-start gap-1 p-0">
        {groups.map((group) => (
          <li key={group.id} className="max-w-full">
            <SourceItem
              fileName={group.fileName}
              referenceCount={group.sources.length}
              aria-label={`${group.fileName}, ${group.sources.length} ${group.sources.length === 1 ? "referência" : "referências"}`}
              selected={group.id === selectedId}
              aria-controls={controlsId}
              onClick={() => onSelect?.(group.id)}
            />
          </li>
        ))}
      </ul>
    </div>
  );
}

export { SourceItem, SourceList };
export type { SourceItemProps, SourceListProps };
