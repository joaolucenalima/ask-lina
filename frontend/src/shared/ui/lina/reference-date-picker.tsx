import { CalendarBlank } from "@phosphor-icons/react";
import { Popover } from "@base-ui/react/popover";
import * as React from "react";
import { cn } from "@/shared/lib/utils";
import { Calendar } from "@/shared/ui/calendar";
import { formatIsoDate } from "@/shared/ui/date-field";
import { Icon } from "@/shared/ui/icon";

type ReferenceDatePickerProps = {
  /** Current reference date as ISO `yyyy-mm-dd`. */
  value: string;
  /** Called with the confirmed ISO date. */
  onValueChange: (value: string) => void;
  className?: string;
};

/** Local-midnight `Date` from ISO `yyyy-mm-dd` (no UTC parsing, so no off-by-one). */
function parseIsoDate(value: string): Date {
  const [year = 0, month = 1, day = 1] = value.split("-").map(Number);
  return new Date(year, month - 1, day);
}

/** ISO `yyyy-mm-dd` from a local `Date`. */
function toIsoDate(date: Date): string {
  const month = String(date.getMonth() + 1).padStart(2, "0");
  const day = String(date.getDate()).padStart(2, "0");
  return `${date.getFullYear()}-${month}-${day}`;
}

/**
 * The header's "Respostas válidas em dd/mm/aaaa" pill as a button that opens a popover with a
 * `Calendar`. Picking a day applies it and closes; Esc closes, focus returns to the pill.
 * Not in the Penpot file yet: built from the pill, `Calendar` and the float surface tokens.
 */
function ReferenceDatePicker({ value, onValueChange, className }: ReferenceDatePickerProps) {
  const [open, setOpen] = React.useState(false);
  const date = formatIsoDate(value) || value;
  const selected = parseIsoDate(value);

  return (
    <Popover.Root open={open} onOpenChange={setOpen}>
      <Popover.Trigger
        aria-label={`Alterar a data de referência. Respostas válidas em ${date}`}
        className={cn(
          "focus-ring inline-flex h-control-s max-w-full shrink-0 cursor-pointer items-center gap-2 rounded-full border border-glass-stroke bg-surface px-4 text-small text-foreground transition-colors duration-(--duration-quick) ease-standard hover:border-divider data-popup-open:border-border",
          className,
        )}
      >
        <Icon icon={CalendarBlank} size="s" className="text-muted-foreground" />
        <span aria-hidden className="hidden text-muted-foreground xl:inline">
          Respostas válidas em
        </span>
        <time dateTime={value} className="font-bold">
          {date}
        </time>
      </Popover.Trigger>
      <Popover.Portal>
        <Popover.Positioner side="bottom" align="end" sideOffset={8} className="z-50">
          <Popover.Popup
            data-slot="reference-date-popup"
            className="flex w-[min(22rem,calc(100vw-2.5rem))] flex-col gap-2 rounded-large border border-glass-stroke bg-surface p-4 text-foreground shadow-float outline-none origin-(--transform-origin) transition-[translate,scale,opacity] duration-(--duration-open) ease-standard data-starting-style:-translate-y-1 data-starting-style:scale-95 data-starting-style:opacity-0 data-ending-style:scale-95 data-ending-style:opacity-0 data-ending-style:duration-(--duration-quick) motion-reduce:data-starting-style:translate-y-0 motion-reduce:data-starting-style:scale-100 motion-reduce:data-ending-style:scale-100"
          >
            <Popover.Description className="text-center text-caption text-muted-foreground">
              As respostas usam os documentos vigentes nesta data.
            </Popover.Description>
            <Calendar
              mode="single"
              required
              captionLayout="dropdown"
              startMonth={new Date(Math.min(selected.getFullYear(), 2025), 0)}
              endMonth={new Date(Math.max(selected.getFullYear(), 2028), 11)}
              defaultMonth={selected}
              selected={selected}
              onSelect={(next) => {
                onValueChange(toIsoDate(next));
                setOpen(false);
              }}
              className="self-center"
            />
          </Popover.Popup>
        </Popover.Positioner>
      </Popover.Portal>
    </Popover.Root>
  );
}

export { ReferenceDatePicker };
export type { ReferenceDatePickerProps };
