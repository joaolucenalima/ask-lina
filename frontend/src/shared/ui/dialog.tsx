import { Dialog as DialogPrimitive } from "@base-ui/react/dialog";
import { cn } from "@/shared/lib/utils";

/**
 * Modal dialog on Base UI Dialog: traps focus, closes on Esc and overlay click, returns focus to
 * the element that was focused before it opened (also without a `DialogTrigger`, e.g. a link).
 * Compose `Dialog` > `DialogContent` > `DialogTitle` … `DialogClose`.
 */
function Dialog(props: DialogPrimitive.Root.Props) {
  return <DialogPrimitive.Root {...props} />;
}

function DialogTitle({ className, ...props }: DialogPrimitive.Title.Props) {
  return (
    <DialogPrimitive.Title
      data-slot="dialog-title"
      className={cn("text-body font-semibold", className)}
      {...props}
    />
  );
}

function DialogDescription({ className, ...props }: DialogPrimitive.Description.Props) {
  return (
    <DialogPrimitive.Description
      data-slot="dialog-description"
      className={cn("text-caption text-muted-foreground", className)}
      {...props}
    />
  );
}

/** Unstyled close trigger; render your own `Button`: `<DialogClose render={<Button … />} />`. */
function DialogClose(props: DialogPrimitive.Close.Props) {
  return <DialogPrimitive.Close data-slot="dialog-close" {...props} />;
}

/**
 * Portal + overlay + popup. Centered with a 47.5rem cap on desktop; full screen on mobile. The
 * popup scrolls inside itself, never the page behind.
 */
function DialogContent({ className, children, ...props }: DialogPrimitive.Popup.Props) {
  return (
    <DialogPrimitive.Portal>
      <DialogPrimitive.Backdrop
        data-slot="dialog-overlay"
        className="fixed inset-0 z-40 min-h-dvh bg-overlay transition-opacity duration-(--duration-open) ease-standard data-starting-style:opacity-0 data-ending-style:opacity-0 data-ending-style:duration-(--duration-quick)"
      />
      <DialogPrimitive.Viewport className="fixed inset-0 z-40 flex items-stretch justify-center md:items-center md:p-6">
        <DialogPrimitive.Popup
          data-slot="dialog-content"
          className={cn(
            "flex max-h-dvh min-h-0 w-full flex-col overflow-y-auto overscroll-contain bg-surface p-5 text-foreground outline-none transition-opacity duration-(--duration-open) ease-standard data-starting-style:opacity-0 data-ending-style:opacity-0 data-ending-style:duration-(--duration-quick) md:max-h-[calc(100dvh-3rem)] md:max-w-[47.5rem] md:rounded-large md:border md:border-glass-stroke md:p-6 md:shadow-dialog",
            className,
          )}
          {...props}
        >
          {children}
        </DialogPrimitive.Popup>
      </DialogPrimitive.Viewport>
    </DialogPrimitive.Portal>
  );
}

export { Dialog, DialogClose, DialogContent, DialogDescription, DialogTitle };
