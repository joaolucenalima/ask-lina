import { Drawer } from "@base-ui/react/drawer";
import { cn } from "@/shared/lib/utils";
import { cva } from "class-variance-authority";
import * as React from "react";

type SheetSide = "right" | "left" | "bottom";

const SheetContext = React.createContext<SheetSide>("right");

const swipeDirections = { right: "right", left: "left", bottom: "down" } as const;

/**
 * Surface classes shared by the modal sheet and any docked panel that must look the same
 * (e.g. the desktop SourcePanel rendered in an `<aside>` beside the conversation).
 */
const sheetSurfaceClasses =
  "flex flex-col gap-4 border border-glass-stroke bg-surface p-6 text-foreground shadow-float outline-none";

type SheetProps = Omit<Drawer.Root.Props, "swipeDirection" | "modal"> & {
  /** Edge the sheet slides from. `bottom` is a swipe-down bottom sheet. */
  side?: SheetSide;
};

/**
 * Modal sheet built on Base UI Drawer (a Dialog with swipe-to-dismiss). Traps focus, closes on
 * Esc, overlay click or swipe, and returns focus to the trigger. Compose:
 *
 * ```tsx
 * <Sheet side="bottom" open={open} onOpenChange={setOpen}>
 *   <SheetContent>
 *     <SheetTitle>regulamento-v2.md</SheetTitle> … <SheetClose />
 *   </SheetContent>
 * </Sheet>
 * ```
 *
 * Desktop docked panels are not modal: render the panel in a normal `<aside>` next to the
 * conversation and reuse `sheetSurfaceClasses` instead of using `Sheet`.
 */
function Sheet({ side = "right", ...props }: SheetProps) {
  return (
    <SheetContext.Provider value={side}>
      <Drawer.Root swipeDirection={swipeDirections[side]} {...props} />
    </SheetContext.Provider>
  );
}

function SheetTrigger(props: Drawer.Trigger.Props) {
  return <Drawer.Trigger data-slot="sheet-trigger" {...props} />;
}

function SheetTitle({ className, ...props }: Drawer.Title.Props) {
  return (
    <Drawer.Title
      data-slot="sheet-title"
      className={cn("text-body font-bold", className)}
      {...props}
    />
  );
}

function SheetDescription({ className, ...props }: Drawer.Description.Props) {
  return (
    <Drawer.Description
      data-slot="sheet-description"
      className={cn("text-caption text-muted-foreground", className)}
      {...props}
    />
  );
}

/** Unstyled close trigger; render your own `Button`: `<SheetClose render={<Button … />} />`. */
function SheetClose(props: Drawer.Close.Props) {
  return <Drawer.Close data-slot="sheet-close" {...props} />;
}

const viewportVariants = cva("fixed inset-0 z-40 flex", {
  variants: {
    side: {
      right: "items-stretch justify-end",
      left: "items-stretch justify-start",
      bottom: "items-end justify-center",
    },
  },
});

const popupVariants = cva(
  cn(
    sheetSurfaceClasses,
    "relative touch-auto overflow-y-auto overscroll-contain transition-[transform,opacity] duration-(--duration-open) ease-standard data-swiping:select-none data-swiping:duration-0 data-starting-style:opacity-0 data-ending-style:opacity-0 data-ending-style:duration-[calc(var(--drawer-swipe-strength,1)*var(--duration-quick))]",
  ),
  {
    variants: {
      side: {
        right:
          "h-full w-(--source-panel-width) max-w-[calc(100vw-2rem)] rounded-l-large [transform:translateX(var(--drawer-swipe-movement-x,0px))] data-starting-style:[transform:translateX(100%)] data-ending-style:[transform:translateX(100%)] motion-reduce:data-starting-style:[transform:none] motion-reduce:data-ending-style:[transform:none]",
        left: "h-full w-75 max-w-[calc(100vw-2rem)] rounded-r-large [transform:translateX(var(--drawer-swipe-movement-x,0px))] data-starting-style:[transform:translateX(-100%)] data-ending-style:[transform:translateX(-100%)] motion-reduce:data-starting-style:[transform:none] motion-reduce:data-ending-style:[transform:none]",
        bottom:
          "max-h-[85dvh] w-full rounded-t-large pb-[calc(var(--spacing)*6+env(safe-area-inset-bottom,0px))] [transform:translateY(var(--drawer-swipe-movement-y,0px))] data-starting-style:[transform:translateY(100%)] data-ending-style:[transform:translateY(100%)] motion-reduce:data-starting-style:[transform:none] motion-reduce:data-ending-style:[transform:none]",
      },
    },
  },
);

type SheetContentProps = Drawer.Popup.Props & {
  /** Bottom sheets show a 40x4 grab handle by default. */
  showHandle?: boolean;
};

/** Portal + overlay + positioned popup. Children are the sheet body. */
function SheetContent({ className, children, showHandle, ...props }: SheetContentProps) {
  const side = React.useContext(SheetContext);
  const handle = showHandle ?? side === "bottom";
  return (
    <Drawer.Portal>
      <Drawer.Backdrop
        data-slot="sheet-overlay"
        className="fixed inset-0 z-40 min-h-dvh bg-overlay opacity-[calc(1-var(--drawer-swipe-progress,0))] transition-opacity duration-(--duration-open) ease-standard data-swiping:duration-0 data-starting-style:opacity-0 data-ending-style:opacity-0 data-ending-style:duration-(--duration-quick)"
      />
      <Drawer.Viewport className={viewportVariants({ side })}>
        <Drawer.Popup
          data-slot="sheet-content"
          data-side={side}
          className={cn(popupVariants({ side }), className)}
          {...props}
        >
          {handle ? (
            <span
              data-slot="sheet-handle"
              aria-hidden
              className="mx-auto -mt-2 mb-0 block h-(--sheet-handle-height) w-(--sheet-handle-width) shrink-0 rounded-full bg-divider"
            />
          ) : null}
          <Drawer.Content className="flex min-h-0 flex-1 flex-col gap-4">{children}</Drawer.Content>
        </Drawer.Popup>
      </Drawer.Viewport>
    </Drawer.Portal>
  );
}

export {
  Sheet,
  SheetTrigger,
  SheetContent,
  SheetTitle,
  SheetDescription,
  SheetClose,
  sheetSurfaceClasses,
};
export type { SheetProps, SheetContentProps, SheetSide };
