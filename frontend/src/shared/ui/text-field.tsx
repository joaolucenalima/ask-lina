import { PaperPlaneRight, WarningCircle } from "@phosphor-icons/react";
import { cn } from "@/shared/lib/utils";
import * as React from "react";
import { Button } from "./button";
import { Icon } from "./icon";

const LINE_HEIGHT = 22;
/** From this many lines on the pill becomes a rounded rectangle (Penpot: 4+ lines). */
const LARGE_RADIUS_FROM_LINES = 4;
const EMPTY_ERROR = "Escreva a pergunta antes de enviar.";
const counterFormat = new Intl.NumberFormat("pt-BR");

type TextFieldProps = Omit<
  React.ComponentProps<"div">,
  "defaultValue" | "onSubmit" | "onChange" | "children"
> & {
  value?: string;
  defaultValue?: string;
  onValueChange?: (value: string) => void;
  /** Called with the trimmed text on Send click or Enter. Uncontrolled fields clear themselves afterwards. */
  onSubmit?: (text: string) => void;
  /** Hard limit, also set as the textarea `maxLength` (backend limit). */
  maxLength?: number;
  /** The "1.950/2.000" counter shows from this length on. */
  nearLimitAt?: number;
  disabled?: boolean;
  /** Error text. Without it, submitting an empty field shows "Escreva a pergunta antes de enviar.". */
  error?: string;
  placeholder?: string;
  /** Helper text shown when there is no error. */
  helper?: string;
  /** A message is being sent: Send shows its spinner and further submits are ignored. */
  sending?: boolean;
  /** Accessible name of the textarea. */
  label?: string;
};

/**
 * Chat composer: auto-growing pill with a circular Send button, always vertically centred. Enter sends, Shift+Enter adds a
 * line (Enter while composing with an IME is left alone). The pill turns into a rounded
 * rectangle from 4 lines on, measured from the textarea's scroll height, so it also follows
 * wrapping. Growth uses CSS `field-sizing: content`, with a JS height fallback where it is
 * unsupported. Input fields use `--color-border` (not the glass stroke) per product decision.
 */
function TextField({
  className,
  value: valueProp,
  defaultValue = "",
  onValueChange,
  onSubmit,
  maxLength = 2000,
  nearLimitAt = 1800,
  disabled = false,
  error: errorProp,
  placeholder = "Pergunte sobre os documentos…",
  helper,
  sending = false,
  label = "Pergunta",
  ...props
}: TextFieldProps) {
  const id = React.useId();
  const helperId = `${id}-helper`;
  const counterId = `${id}-counter`;

  const textareaRef = React.useRef<HTMLTextAreaElement>(null);

  const [innerValue, setInnerValue] = React.useState(defaultValue);
  const [emptyError, setEmptyError] = React.useState(false);
  const [large, setLarge] = React.useState(false);

  const controlled = valueProp !== undefined;
  const value = controlled ? valueProp : innerValue;
  const isEmpty = value.trim().length === 0;
  const error = errorProp ?? (emptyError ? EMPTY_ERROR : undefined);
  const helperText = helper ?? `Máximo de ${counterFormat.format(maxLength)} caracteres.`;
  const showCounter = value.length >= nearLimitAt;
  // The default limit text only shows near the limit; an explicit `helper` or an error always shows.
  const showMessage = Boolean(error) || helper !== undefined || showCounter;

  const measure = React.useCallback(() => {
    const textarea = textareaRef.current;
    if (!textarea) return;
    const supportsFieldSizing =
      typeof CSS !== "undefined" && typeof CSS.supports === "function"
        ? CSS.supports("field-sizing", "content")
        : true;
    if (!supportsFieldSizing) {
      textarea.style.height = "auto";
      if (textarea.scrollHeight > 0) textarea.style.height = `${textarea.scrollHeight}px`;
    }
    // Padding is 11px above and below one line, so lines = (height - 22) / 22.
    const lines = Math.round((textarea.scrollHeight - LINE_HEIGHT) / LINE_HEIGHT);
    setLarge(lines >= LARGE_RADIUS_FROM_LINES);
  }, []);

  React.useLayoutEffect(measure, [measure, value]);

  React.useEffect(() => {
    const textarea = textareaRef.current;
    if (!textarea || typeof ResizeObserver === "undefined") return;
    const observer = new ResizeObserver(measure);
    observer.observe(textarea);
    return () => observer.disconnect();
  }, [measure]);

  function update(next: string) {
    if (!controlled) setInnerValue(next);
    setEmptyError(false);
    onValueChange?.(next);
  }

  function submit() {
    if (disabled || sending) return;
    if (isEmpty) {
      setEmptyError(true);
      return;
    }
    onSubmit?.(value.trim());
    if (!controlled) update("");
  }

  const describedBy =
    [showCounter ? counterId : null, showMessage ? helperId : null].filter(Boolean).join(" ") ||
    undefined;

  return (
    <div
      data-slot="text-field"
      data-disabled={disabled ? "" : undefined}
      data-invalid={error ? "" : undefined}
      className={cn("flex flex-col gap-1", className)}
      {...props}
    >
      <div
        data-slot="text-field-control"
        data-large={large ? "" : undefined}
        className={cn(
          "flex items-center gap-3 border border-border bg-surface p-1.75 pl-5.75 transition-[border-color,box-shadow] duration-(--duration-quick) ease-standard",
          large ? "rounded-large" : "rounded-full",
          "hover:border-border-hover focus-within:border-focus focus-within:inset-ring-1 focus-within:inset-ring-focus",
          disabled &&
            "border-divider bg-fill-1 hover:border-divider focus-within:border-divider focus-within:inset-ring-0",
          error &&
            "border-error-border inset-ring-1 inset-ring-error-border hover:border-error-border focus-within:border-error-border focus-within:inset-ring-error-border",
        )}
      >
        <textarea
          ref={textareaRef}
          data-slot="text-field-input"
          rows={1}
          value={value}
          maxLength={maxLength}
          disabled={disabled}
          placeholder={placeholder}
          aria-label={label}
          aria-invalid={error ? true : undefined}
          aria-describedby={describedBy}
          onChange={(event) => update(event.target.value)}
          onKeyDown={(event) => {
            if (event.key !== "Enter" || event.shiftKey) return;
            if (event.nativeEvent.isComposing || event.keyCode === 229) return;
            event.preventDefault();
            submit();
          }}
          className="field-sizing-content max-h-49.5 min-h-0 min-w-0 flex-1 resize-none self-stretch overflow-y-auto bg-transparent py-[11px] text-small leading-5.5 text-foreground outline-none placeholder:text-placeholder disabled:text-disabled disabled:placeholder:text-disabled"
        />
        <Button
          type="button"
          aria-label="Enviar"
          loading={sending}
          disabled={disabled || isEmpty}
          onClick={submit}
          className="size-control-m shrink-0 rounded-full p-0"
        >
          <Icon icon={PaperPlaneRight} size="m" />
        </Button>
      </div>
      {showMessage ? (
        <div className="flex items-start justify-between gap-3 px-6 text-caption">
          <p
            id={helperId}
            role={error ? "alert" : undefined}
            className={cn(
              "flex items-center gap-1",
              error ? "text-error" : "text-muted-foreground",
            )}
          >
            {error ? <Icon icon={WarningCircle} size="s" /> : null}
            <span>{error ?? helperText}</span>
          </p>
          {showCounter ? (
            <span
              id={counterId}
              data-slot="text-field-counter"
              className="shrink-0 font-semibold text-warning"
            >
              {counterFormat.format(value.length)}/{counterFormat.format(maxLength)}
            </span>
          ) : null}
        </div>
      ) : null}
    </div>
  );
}

export { TextField };
export type { TextFieldProps };
