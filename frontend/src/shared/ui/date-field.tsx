import { CalendarBlank, WarningCircle } from "@phosphor-icons/react";
import { cn } from "@/shared/lib/utils";
import * as React from "react";
import { Icon } from "./icon";

const FORMAT_ERROR = "Use o formato dd/mm/aaaa.";
const MISSING_DATE_ERROR = "Essa data não existe. Confira o dia e o mês.";

/** `2026-10-28` -> `28/10/2026`. Returns "" for anything that is not an ISO date. */
function formatIsoDate(iso: string | null | undefined): string {
  const match = iso ? /^(\d{4})-(\d{2})-(\d{2})$/.exec(iso) : null;
  return match ? `${match[3]}/${match[2]}/${match[1]}` : "";
}

/** Keeps up to 8 digits and inserts the slashes: `2810` -> `28/10`. */
function maskDate(text: string): string {
  const digits = text.replace(/\D/g, "").slice(0, 8);
  if (digits.length <= 2) return digits;
  if (digits.length <= 4) return `${digits.slice(0, 2)}/${digits.slice(2)}`;
  return `${digits.slice(0, 2)}/${digits.slice(2, 4)}/${digits.slice(4)}`;
}

/**
 * Parses a full `dd/mm/aaaa` text. `iso` is set only for a real calendar date (no 31/02);
 * `complete` tells whether all 10 characters were typed.
 */
function parseBrDate(text: string): { complete: boolean; iso: string | null } {
  const match = /^(\d{2})\/(\d{2})\/(\d{4})$/.exec(text);
  if (!match) return { complete: false, iso: null };
  const [day, month, year] = [Number(match[1]), Number(match[2]), Number(match[3])];
  const date = new Date(Date.UTC(year, month - 1, day));
  const real =
    year >= 1000 &&
    date.getUTCFullYear() === year &&
    date.getUTCMonth() === month - 1 &&
    date.getUTCDate() === day;
  return { complete: true, iso: real ? `${match[3]}-${match[2]}-${match[1]}` : null };
}

type DateFieldProps = Omit<
  React.ComponentProps<"input">,
  "value" | "defaultValue" | "onChange" | "type" | "size"
> & {
  /** ISO date `yyyy-mm-dd`, or null when empty/invalid. */
  value: string | null;
  /** Emits the ISO date once a real date is typed, otherwise null. */
  onValueChange: (value: string | null) => void;
  label?: string;
  helper?: string;
  /** Forces an error message (e.g. a date outside the corpus range). */
  error?: string;
};

/**
 * "Data de referência" field: a `dd/mm/aaaa` masked text input (digits only, slashes inserted)
 * with a calendar glyph. Controlled by an ISO value; typing a real date emits it, anything
 * else emits null. An incomplete text is flagged on blur, an impossible date at once. Input
 * fields use `--color-border` (not the glass stroke) per product decision. The calendar icon is a button that opens the browser's native date picker.
 */
function DateField({
  className,
  value,
  onValueChange,
  label = "Data de referência",
  helper = "Formato dd/mm/aaaa.",
  error: errorProp,
  disabled,
  placeholder = "dd/mm/aaaa",
  id: idProp,
  onBlur,
  ...props
}: DateFieldProps) {
  const autoId = React.useId();
  const id = idProp ?? autoId;
  const helperId = `${id}-helper`;
  const [text, setText] = React.useState(() => formatIsoDate(value));
  const [touched, setTouched] = React.useState(false);
  const textRef = React.useRef<HTMLInputElement>(null);
  const nativeRef = React.useRef<HTMLInputElement>(null);

  // Follow external changes of `value` without discarding a half-typed text (which maps to null).
  React.useEffect(() => {
    setText((current) => (parseBrDate(current).iso === value ? current : formatIsoDate(value)));
  }, [value]);

  const parsed = parseBrDate(text);
  let error = errorProp;
  if (!error && text) {
    if (parsed.complete && !parsed.iso) error = MISSING_DATE_ERROR;
    else if (!parsed.complete && touched) error = FORMAT_ERROR;
  }
  const message = error ?? helper;

  function openCalendar() {
    const native = nativeRef.current;
    try {
      if (!native || typeof native.showPicker !== "function") throw new Error("no showPicker");
      native.showPicker();
    } catch {
      // Unsupported or not allowed (e.g. cross-origin iframe): fall back to typing.
      textRef.current?.focus();
    }
  }

  return (
    <div data-slot="date-field" className={cn("flex w-62 flex-col gap-1", className)}>
      <label htmlFor={id} className="text-small font-semibold text-foreground">
        {label}
      </label>
      <div
        data-slot="date-field-control"
        className={cn(
          "flex h-control-m items-center gap-3 rounded-medium border border-border bg-surface px-4 transition-[border-color,box-shadow] duration-(--duration-quick) ease-standard",
          "hover:border-border-hover focus-within:border-focus focus-within:inset-ring-1 focus-within:inset-ring-focus",
          disabled &&
            "border-divider bg-fill-1 hover:border-divider focus-within:border-divider focus-within:inset-ring-0",
          error &&
            "border-error-border inset-ring-1 inset-ring-error-border hover:border-error-border focus-within:border-error-border focus-within:inset-ring-error-border",
        )}
      >
        <input
          ref={textRef}
          id={id}
          type="text"
          inputMode="numeric"
          autoComplete="off"
          maxLength={10}
          disabled={disabled}
          placeholder={placeholder}
          value={text}
          aria-invalid={error ? true : undefined}
          aria-describedby={message ? helperId : undefined}
          onChange={(event) => {
            const next = maskDate(event.target.value);
            setText(next);
            const result = parseBrDate(next);
            onValueChange(result.iso);
          }}
          onBlur={(event) => {
            setTouched(true);
            onBlur?.(event);
          }}
          className="min-w-0 flex-1 bg-transparent text-small text-foreground outline-none placeholder:text-placeholder disabled:text-disabled disabled:placeholder:text-disabled"
          {...props}
        />
        <span className="relative inline-flex shrink-0">
          <button
            type="button"
            disabled={disabled}
            aria-label="Abrir calendário"
            onClick={openCalendar}
            className={cn(
              "focus-ring inline-flex cursor-pointer items-center justify-center rounded-full disabled:cursor-not-allowed",
              disabled ? "text-disabled" : "text-muted-foreground hover:text-foreground",
            )}
          >
            <Icon icon={CalendarBlank} size="m" />
          </button>
          {/* Hidden native input: only provides the browser's date picker, anchored under the icon. */}
          <input
            ref={nativeRef}
            type="date"
            tabIndex={-1}
            aria-hidden
            disabled={disabled}
            value={parsed.iso ?? ""}
            onChange={(event) => {
              const iso = event.target.value;
              if (!iso) return;
              setText(formatIsoDate(iso));
              onValueChange(iso);
            }}
            className="pointer-events-none absolute inset-0 size-full opacity-0"
          />
        </span>
      </div>
      {message ? (
        <p
          id={helperId}
          role={error ? "alert" : undefined}
          className={cn(
            "flex items-center gap-1 px-6 text-caption",
            error ? "text-error" : "text-muted-foreground",
          )}
        >
          {error ? <Icon icon={WarningCircle} size="s" /> : null}
          <span>{message}</span>
        </p>
      ) : null}
    </div>
  );
}

export { DateField, formatIsoDate, maskDate, parseBrDate };
export type { DateFieldProps };
