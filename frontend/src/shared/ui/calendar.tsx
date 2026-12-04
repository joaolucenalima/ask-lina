import { CaretDown, CaretLeft, CaretRight } from "@phosphor-icons/react";
import * as React from "react";
import { DayPicker, getDefaultClassNames, type DayButtonProps } from "react-day-picker";
import { ptBR } from "react-day-picker/locale";
import { cn } from "@/shared/lib/utils";
import { Icon } from "./icon";

const dayBase =
  "focus-ring flex size-control-s cursor-pointer items-center justify-center rounded-full text-small transition-colors duration-(--duration-quick) ease-standard";

/** Day cell. Selected is the primary fill; today gets a border ring and bold weight. */
function CalendarDayButton({ day, modifiers, className, ...props }: DayButtonProps) {
  const ref = React.useRef<HTMLButtonElement>(null);

  // DayPicker marks the keyboard-focused day; move real focus onto it.
  React.useEffect(() => {
    if (modifiers.focused) ref.current?.focus();
  }, [modifiers.focused]);

  return (
    <button
      ref={ref}
      {...props}
      data-day={day.isoDate}
      data-selected={modifiers.selected || undefined}
      className={cn(
        dayBase,
        "hover:bg-tint-hover active:bg-tint-pressed",
        modifiers.today && "font-bold inset-ring-1 inset-ring-border",
        modifiers.outside && "text-placeholder",
        modifiers.disabled && "pointer-events-none text-disabled",
        modifiers.selected &&
          "bg-primary text-on-primary inset-ring-0 hover:bg-primary-hover active:bg-primary-pressed",
        className,
      )}
    />
  );
}

/**
 * Lina calendar, the shadcn/ui `Calendar` (react-day-picker v10) restyled with the Lina tokens
 * and Phosphor icons. Portuguese (Brazil) locale, week starting on Sunday. Pass
 * `captionLayout="dropdown"` with `startMonth`/`endMonth` for month and year selects.
 */
function Calendar({
  className,
  classNames,
  showOutsideDays = true,
  captionLayout = "label",
  locale = ptBR,
  weekStartsOn = 0,
  components,
  ...props
}: React.ComponentProps<typeof DayPicker>) {
  const defaults = getDefaultClassNames();

  return (
    <DayPicker
      showOutsideDays={showOutsideDays}
      captionLayout={captionLayout}
      locale={locale}
      weekStartsOn={weekStartsOn}
      className={cn("w-fit text-foreground", className)}
      classNames={{
        root: cn("w-fit", defaults.root),
        months: cn("relative flex flex-col", defaults.months),
        month: cn("flex w-full flex-col gap-2", defaults.month),
        nav: cn("absolute inset-x-0 top-0 flex w-full items-center justify-between", defaults.nav),
        button_previous: cn(
          dayBase,
          "text-foreground hover:bg-tint-hover active:bg-tint-pressed aria-disabled:text-disabled aria-disabled:pointer-events-none",
          defaults.button_previous,
        ),
        button_next: cn(
          dayBase,
          "text-foreground hover:bg-tint-hover active:bg-tint-pressed aria-disabled:text-disabled aria-disabled:pointer-events-none",
          defaults.button_next,
        ),
        month_caption: cn(
          "flex h-control-s w-full items-center justify-center px-control-s text-small font-bold",
          defaults.month_caption,
        ),
        dropdowns: cn(
          "relative flex h-control-s items-center justify-center gap-1 text-small font-bold",
          defaults.dropdowns,
        ),
        dropdown_root: cn(
          "relative rounded-full transition-colors duration-(--duration-quick) ease-standard hover:bg-tint-hover has-[select:focus-visible]:outline-2 has-[select:focus-visible]:outline-offset-2 has-[select:focus-visible]:outline-focus",
          defaults.dropdown_root,
        ),
        dropdown: cn(
          "absolute inset-0 cursor-pointer appearance-none opacity-0",
          defaults.dropdown,
        ),
        caption_label: cn(
          "flex h-control-s items-center gap-1 rounded-full text-small font-bold select-none",
          captionLayout !== "label" && "pr-2 pl-3",
          defaults.caption_label,
        ),
        month_grid: cn("w-full border-collapse", defaults.month_grid),
        weekdays: cn("flex", defaults.weekdays),
        weekday: cn(
          "flex size-control-s items-center justify-center text-caption font-normal text-muted-foreground select-none",
          defaults.weekday,
        ),
        week: cn("flex w-full", defaults.week),
        day: cn("size-control-s p-0 text-center select-none", defaults.day),
        hidden: cn("invisible", defaults.hidden),
        ...classNames,
      }}
      components={{
        Chevron: ({ orientation, className: chevronClass }) => (
          <Icon
            icon={
              orientation === "left" ? CaretLeft : orientation === "right" ? CaretRight : CaretDown
            }
            size="s"
            className={cn(orientation === "down" && "text-muted-foreground", chevronClass)}
          />
        ),
        DayButton: CalendarDayButton,
        ...components,
      }}
      {...props}
    />
  );
}

export { Calendar };
