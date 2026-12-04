import { CalendarBlank } from "@phosphor-icons/react";
import { Popover } from "@base-ui/react/popover";
import * as React from "react";
import { cn } from "@/shared/lib/utils";
import { Button } from "@/shared/ui/button";
import { DateField, formatIsoDate } from "@/shared/ui/date-field";
import { Icon } from "@/shared/ui/icon";

type ReferenceDatePickerProps = {
  /** Current reference date as ISO `yyyy-mm-dd`. */
  value: string;
  /** Called with the confirmed ISO date. */
  onValueChange: (value: string) => void;
  className?: string;
};

/**
 * The header's "Respostas válidas em dd/mm/aaaa" pill as a button that opens a popover with a
 * `DateField` and an "Aplicar" action. Enter confirms, Esc closes, focus returns to the pill.
 * Not in the Penpot file yet: built from the pill, `DateField` and the float surface tokens.
 */
function ReferenceDatePicker({ value, onValueChange, className }: ReferenceDatePickerProps) {
  const [open, setOpen] = React.useState(false);
  const date = formatIsoDate(value) || value;

  return (
    <Popover.Root open={open} onOpenChange={setOpen}>
      <Popover.Trigger
        aria-label={`Alterar a data de referência. Respostas válidas em ${date}`}
        className={cn(
          "focus-ring inline-flex h-control-s shrink-0 cursor-pointer items-center gap-2 rounded-full border border-glass-stroke bg-surface px-4 text-small text-foreground transition-colors duration-(--duration-quick) ease-standard hover:border-divider data-popup-open:border-border",
          className,
        )}
      >
        <Icon icon={CalendarBlank} size="s" className="text-muted-foreground" />
        <span aria-hidden className="hidden text-muted-foreground md:inline">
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
            className="flex w-[min(20rem,calc(100vw-2.5rem))] flex-col gap-3 rounded-large border border-glass-stroke bg-surface p-5 text-foreground shadow-float outline-none"
          >
            <ReferenceDateForm
              initialValue={value}
              onConfirm={(next) => {
                onValueChange(next);
                setOpen(false);
              }}
            />
          </Popover.Popup>
        </Popover.Positioner>
      </Popover.Portal>
    </Popover.Root>
  );
}

/** Mounted only while the popover is open, so each opening starts from the current date. */
function ReferenceDateForm({
  initialValue,
  onConfirm,
}: {
  initialValue: string;
  onConfirm: (value: string) => void;
}) {
  const [draft, setDraft] = React.useState<string | null>(initialValue);

  return (
    <form
      className="flex flex-col gap-3"
      onSubmit={(event) => {
        event.preventDefault();
        if (draft) onConfirm(draft);
      }}
    >
      <Popover.Description className="text-caption text-muted-foreground">
        As respostas usam os documentos vigentes nesta data.
      </Popover.Description>
      <DateField
        value={draft}
        onValueChange={setDraft}
        label="Data de referência"
        helper=""
        className="w-full"
      />
      <Button type="submit" disabled={!draft} className="self-end">
        Aplicar
      </Button>
    </form>
  );
}

export { ReferenceDatePicker };
export type { ReferenceDatePickerProps };
