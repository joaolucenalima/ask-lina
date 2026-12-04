import {
  CheckCircle,
  Info,
  Warning,
  WarningCircle,
  type Icon as PhosphorIcon,
} from "@phosphor-icons/react";
import { cn } from "@/shared/lib/utils";
import { Icon } from "./icon";

type AlertTone = "neutral" | "info" | "success" | "warning" | "error";

const toneConfig: Record<AlertTone, { icon: PhosphorIcon; chip: string }> = {
  neutral: { icon: Info, chip: "bg-fill-1 text-muted-foreground" },
  info: { icon: Info, chip: "bg-info-bg text-info" },
  success: { icon: CheckCircle, chip: "bg-success-bg text-success" },
  warning: { icon: Warning, chip: "bg-warning-bg text-warning" },
  error: { icon: WarningCircle, chip: "bg-error-bg text-error" },
};

const alertClasses =
  "flex w-full max-w-(--bubble-max-width) items-center gap-3 rounded-medium border border-glass-stroke bg-surface p-4 shadow-bubble";

type AlertProps = Omit<React.ComponentProps<"div">, "title"> & {
  tone?: AlertTone;
  /** Overrides the tone's default icon. */
  icon?: PhosphorIcon;
  title: React.ReactNode;
  /** Optional body text under the title. */
  description?: React.ReactNode;
  /** Optional trailing action, usually `<Button variant="secondary" size="s">Tentar de novo</Button>`. */
  action?: React.ReactNode;
};

/**
 * Inline message with a tone icon chip. `role="status"` (polite) for every tone except `error`,
 * which is `role="alert"`.
 */
function Alert({
  className,
  tone = "neutral",
  icon: iconOverride,
  title,
  description,
  action,
  role,
  ...props
}: AlertProps) {
  const { icon: toneIcon, chip } = toneConfig[tone];
  const icon = iconOverride ?? toneIcon;
  return (
    <div
      data-slot="alert"
      data-tone={tone}
      role={role ?? (tone === "error" ? "alert" : "status")}
      className={cn(alertClasses, className)}
      {...props}
    >
      <span
        data-slot="alert-icon"
        className={cn(
          "flex size-(--avatar-l) shrink-0 items-center justify-center rounded-small",
          chip,
        )}
      >
        <Icon icon={icon} size="l" />
      </span>
      <div className="flex min-w-0 flex-1 basis-48 flex-col">
        <p data-slot="alert-title" className="text-small font-semibold">
          {title}
        </p>
        {description ? (
          <p data-slot="alert-description" className="text-small text-muted-foreground">
            {description}
          </p>
        ) : null}
      </div>
      {action ? (
        <div data-slot="alert-action" className="shrink-0">
          {action}
        </div>
      ) : null}
    </div>
  );
}

export { Alert };
export type { AlertProps, AlertTone };
