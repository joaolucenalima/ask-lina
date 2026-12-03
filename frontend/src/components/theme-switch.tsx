import { Moon, Sun } from "@phosphor-icons/react";
import { useTheme } from "next-themes";
import {
  Segment,
  SegmentedControl,
  type SegmentedControlProps,
} from "@/components/ui/segmented-control";

/**
 * Claro / Escuro switch wired to next-themes. The selected segment follows `resolvedTheme`, so
 * while the stored theme is still "system" the segment of the OS theme is shown selected;
 * choosing a segment stores that theme.
 */
function ThemeSwitch({
  orientation,
  className,
  iconOnly = false,
}: Pick<SegmentedControlProps, "orientation" | "className"> & {
  /** Hides the labels (collapsed sidebar); the segments keep their accessible names. */
  iconOnly?: boolean;
}) {
  const { resolvedTheme, setTheme } = useTheme();
  return (
    <SegmentedControl
      aria-label="Tema"
      orientation={orientation}
      className={className}
      value={resolvedTheme ?? ""}
      onValueChange={setTheme}
    >
      <Segment value="light" icon={Sun} aria-label="Claro">
        {iconOnly ? null : "Claro"}
      </Segment>
      <Segment value="dark" icon={Moon} aria-label="Escuro">
        {iconOnly ? null : "Escuro"}
      </Segment>
    </SegmentedControl>
  );
}

export { ThemeSwitch };
