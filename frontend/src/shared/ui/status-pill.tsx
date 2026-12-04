import type { Icon as PhosphorIcon } from "@phosphor-icons/react";
import { cn } from "@/shared/lib/utils";
import { Icon } from "./icon";

type StatusPillTone = "neutral" | "info" | "success" | "warning" | "error";

const toneClasses: Record<StatusPillTone, string> = {
  neutral: "bg-fill-1 text-muted-foreground",
  info: "bg-info-bg text-info",
  success: "bg-success-bg text-success",
  warning: "bg-warning-bg text-warning",
  error: "bg-error-bg text-error",
};

type StatusPillProps = Omit<React.ComponentProps<"span">, "children"> & {
  tone?: StatusPillTone;
  icon: PhosphorIcon;
  children: React.ReactNode;
};

/** Small soft pill with icon and label for a status. Not used in chat answers. */
function StatusPill({ className, tone = "neutral", icon, children, ...props }: StatusPillProps) {
  return (
    <span
      data-slot="status-pill"
      data-tone={tone}
      className={cn(
        "inline-flex shrink-0 items-center gap-1 rounded-full px-2 py-0.5 text-caption font-semibold whitespace-nowrap",
        toneClasses[tone],
        className,
      )}
      {...props}
    >
      <Icon icon={icon} size="s" />
      {children}
    </span>
  );
}

export { StatusPill };
export type { StatusPillProps, StatusPillTone };
