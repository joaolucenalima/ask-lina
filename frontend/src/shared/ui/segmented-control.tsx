import { Radio } from "@base-ui/react/radio";
import { RadioGroup } from "@base-ui/react/radio-group";
import type { Icon as PhosphorIcon } from "@phosphor-icons/react";
import { cn } from "@/shared/lib/utils";
import { Icon } from "./icon";

type SegmentedControlProps = Omit<RadioGroup.Props<string>, "onValueChange"> & {
  orientation?: "horizontal" | "vertical";
  onValueChange?: (value: string) => void;
};

/**
 * Pill with 2-3 mutually exclusive options, exposed as a `radiogroup` (arrow keys move and
 * select, one tab stop). Controlled with `value` + `onValueChange`, or uncontrolled with
 * `defaultValue`. Always pass `aria-label`. Use `orientation="vertical"` in the collapsed sidebar.
 */
function SegmentedControl({
  className,
  orientation = "horizontal",
  onValueChange,
  ...props
}: SegmentedControlProps) {
  return (
    <RadioGroup
      data-slot="segmented-control"
      data-orientation={orientation}
      aria-orientation={orientation}
      onValueChange={onValueChange ? (value) => onValueChange(value) : undefined}
      className={cn(
        "inline-flex gap-1 rounded-full border border-glass-stroke bg-surface p-1 data-[orientation=horizontal]:h-control-m data-[orientation=horizontal]:items-center data-[orientation=vertical]:flex-col",
        className,
      )}
      {...props}
    />
  );
}

type SegmentProps = Omit<Radio.Root.Props, "value"> & {
  value: string;
  /** Optional 16px leading glyph. Without children the segment is square: add an `aria-label`. */
  icon?: PhosphorIcon;
};

/** One option of a `SegmentedControl`. Children are the visible label. */
function Segment({ className, icon, children, ...props }: SegmentProps) {
  return (
    <Radio.Root
      data-slot="segment"
      data-icon-only={children ? undefined : ""}
      className={cn(
        "focus-ring inline-flex h-control-s cursor-pointer items-center justify-center gap-2 rounded-full px-4 text-small font-normal whitespace-nowrap text-muted-foreground transition-colors duration-(--duration-quick) ease-standard select-none hover:bg-tint-hover hover:text-foreground active:bg-tint-pressed data-checked:bg-primary data-checked:text-on-primary data-checked:cursor-default data-checked:hover:bg-primary data-checked:hover:text-on-primary data-checked:active:bg-primary data-disabled:pointer-events-none data-disabled:text-disabled data-icon-only:w-control-s data-icon-only:px-0",
        className,
      )}
      {...props}
    >
      {icon ? <Icon icon={icon} size="s" /> : null}
      {children}
    </Radio.Root>
  );
}

export { SegmentedControl, Segment };
export type { SegmentedControlProps, SegmentProps };
