import { useRender } from "@base-ui/react/use-render";
import {
  Bug,
  CaretLeft,
  CaretRight,
  ChatCircle,
  FileText,
  Info,
  Plus,
  X,
  type Icon as PhosphorIcon,
} from "@phosphor-icons/react";
import { ThemeSwitch } from "@/shared/ui/theme-switch";
import { cn } from "@/shared/lib/utils";
import * as React from "react";
import { Avatar } from "@/shared/ui/avatar";
import { Button } from "@/shared/ui/button";
import { RetryButton } from "@/shared/ui/retry-button";
import { Icon } from "@/shared/ui/icon";
import {
  Sheet,
  SheetClose,
  SheetContent,
  SheetTitle,
  sheetSurfaceClasses,
} from "@/shared/ui/sheet";
import { Skeleton } from "@/shared/ui/skeleton";
import { TypingIndicator } from "@/shared/ui/typing-indicator";

type SidebarItemProps = Omit<React.ComponentProps<"button">, "children"> & {
  icon: PhosphorIcon;
  label: string;
  /** Current page: sets `aria-current="page"` and the selected fill. */
  selected?: boolean;
  disabled?: boolean;
  /** Lina is answering in this conversation: shows the typing dots (open sidebar only). */
  responding?: boolean;
  /** Icon-only 44x44 item; the label becomes the `aria-label`. */
  collapsed?: boolean;
  /** Renders a link. Use `render` for a router link. */
  href?: string;
  render?: React.ReactElement;
};

/**
 * Sidebar row: 44px pill with a 20px icon and a label. Renders a `<button>`, or an `<a>` with
 * `href`, or the element given in `render` (router link). Not Base UI `Button`, so links keep
 * their link role.
 */
function SidebarItem({
  className,
  icon,
  label,
  selected = false,
  disabled = false,
  responding = false,
  collapsed = false,
  href,
  render,
  onClick,
  ...props
}: SidebarItemProps) {
  const isLink = Boolean(href) || Boolean(render);
  return useRender({
    defaultTagName: href ? "a" : "button",
    render,
    props: {
      "data-slot": "sidebar-item",
      "data-disabled": disabled ? "" : undefined,
      "aria-current": selected ? "page" : undefined,
      "aria-disabled": disabled || undefined,
      "aria-label": collapsed ? label : undefined,
      href: disabled ? undefined : href,
      type: isLink ? undefined : "button",
      onClick: (event: React.MouseEvent<HTMLButtonElement>) => {
        if (disabled) {
          event.preventDefault();
          return;
        }
        onClick?.(event);
      },
      className: cn(
        "focus-ring relative flex shrink-0 cursor-pointer items-center rounded-medium text-small font-normal text-foreground transition-colors duration-(--duration-quick) ease-standard select-none hover:bg-tint-hover data-disabled:pointer-events-none data-disabled:text-disabled [&_svg]:shrink-0",
        selected && "bg-nav-selected-bg hover:bg-nav-selected-bg",
        collapsed ? "size-control-m justify-center" : "h-control-m w-full gap-3 px-4 text-left",
        className,
      ),
      children: (
        <>
          <Icon icon={icon} size="m" />
          {collapsed ? null : <span className="min-w-0 flex-1 truncate">{label}</span>}
          {responding && !collapsed ? <TypingIndicator className="shrink-0 p-0" /> : null}
        </>
      ),
      ...props,
    },
  });
}

type SidebarNavId = "conversation" | "documents" | "traces";

const navEntries: { id: SidebarNavId; label: string; icon: PhosphorIcon; href: string }[] = [
  { id: "conversation", label: "Conversa", icon: ChatCircle, href: "/" },
  { id: "documents", label: "Documentos", icon: FileText, href: "/documentos" },
  { id: "traces", label: "Traces", icon: Bug, href: "/traces" },
];

type SidebarRecent = {
  id: string;
  title: string;
  /** The open conversation. */
  selected?: boolean;
  /** Lina is still answering in this conversation. */
  responding?: boolean;
  href?: string;
};

type SidebarContentProps = {
  /** Which navigation item is the current page. A new empty conversation is "conversation"; with a recent open, pass null. */
  current?: SidebarNavId | null;
  /** Builds the element a navigation item renders as (e.g. a router `<Link>`). Default: `<a href>`. */
  renderNavLink?: (item: { id: SidebarNavId; href: string }) => React.ReactElement;
  recents?: SidebarRecent[];
  recentsState?: "list" | "empty" | "loading" | "error";
  onRetryRecents?: () => void;
  onSelectRecent?: (id: string) => void;
  onNewConversation?: () => void;
};

type SidebarBodyProps = SidebarContentProps & {
  variant: "open" | "collapsed" | "drawer";
  onToggle?: () => void;
  /** Called after a navigation, recent or "Nova conversa" action (the drawer closes itself). */
  onAfterAction?: () => void;
};

const sectionLabel = "text-caption font-bold tracking-[0.6px] text-muted-foreground uppercase";

function RecentsSection({
  recents = [],
  recentsState = "list",
  onRetryRecents,
  onSelectRecent,
  onAfterAction,
}: Pick<
  SidebarBodyProps,
  "recents" | "recentsState" | "onRetryRecents" | "onSelectRecent" | "onAfterAction"
>) {
  const labelId = React.useId();
  return (
    <section
      aria-labelledby={labelId}
      data-slot="sidebar-recents"
      className="flex min-h-0 flex-1 flex-col gap-2"
    >
      <h2 id={labelId} className={cn(sectionLabel, "px-3")}>
        Recentes
      </h2>
      {recentsState === "loading" ? (
        <div role="status" aria-busy className="flex flex-col gap-1">
          <span className="sr-only">Carregando conversas</span>
          {[0, 1, 2].map((row) => (
            <Skeleton key={row} className="h-control-m w-full rounded-full" />
          ))}
        </div>
      ) : recentsState === "empty" ? (
        <p className="px-3 text-small text-muted-foreground">Suas conversas vão aparecer aqui.</p>
      ) : recentsState === "error" ? (
        <div className="flex flex-1 flex-col items-center justify-center gap-4 px-3 text-center">
          <p role="alert" className="text-small font-semibold text-error">
            Não foi possível carregar suas conversas.
          </p>
          <RetryButton onClick={onRetryRecents} />
        </div>
      ) : (
        <ul className="flex min-h-0 flex-col gap-1 overflow-y-auto">
          {recents.map((recent) => (
            <li key={recent.id}>
              <SidebarItem
                icon={ChatCircle}
                label={recent.title}
                href={recent.href}
                selected={recent.selected}
                responding={recent.responding}
                onClick={() => {
                  onSelectRecent?.(recent.id);
                  onAfterAction?.();
                }}
              />
            </li>
          ))}
        </ul>
      )}
    </section>
  );
}

function SidebarBody({
  variant,
  onToggle,
  onAfterAction,
  current = "conversation",
  renderNavLink,
  onNewConversation,
  ...recentsProps
}: SidebarBodyProps) {
  const collapsed = variant === "collapsed";
  return (
    <>
      <div
        data-slot="sidebar-header"
        className={cn("flex items-center gap-3", collapsed && "flex-col")}
      >
        <Avatar size="m" />
        {collapsed ? null : (
          <span className="flex-1 text-body leading-6 font-semibold">Ask Lina</span>
        )}
        {variant === "drawer" ? (
          <SheetClose
            render={
              <Button variant="icon" size="s" aria-label="Fechar menu">
                <Icon icon={X} size="s" />
              </Button>
            }
          />
        ) : (
          <Button
            variant="icon"
            size={collapsed ? "m" : "s"}
            aria-label={collapsed ? "Expandir menu" : "Recolher menu"}
            aria-expanded={!collapsed}
            onClick={onToggle}
          >
            <Icon icon={collapsed ? CaretRight : CaretLeft} size="s" />
          </Button>
        )}
      </div>

      <Button
        aria-label={collapsed ? "Nova conversa" : undefined}
        onClick={() => {
          onNewConversation?.();
          onAfterAction?.();
        }}
        className={cn(collapsed ? "size-control-m self-center p-0" : "w-full")}
      >
        <Icon icon={Plus} size="m" />
        {collapsed ? null : "Nova conversa"}
      </Button>

      <nav aria-label="Navegação principal" className="flex flex-col gap-1">
        {navEntries.map((entry) => (
          <SidebarItem
            key={entry.id}
            icon={entry.icon}
            label={entry.label}
            collapsed={collapsed}
            selected={current === entry.id}
            href={renderNavLink ? undefined : entry.href}
            render={renderNavLink?.({ id: entry.id, href: entry.href })}
            onClick={onAfterAction}
          />
        ))}
      </nav>

      <hr className="border-divider" />

      {collapsed ? (
        <div className="flex-1" />
      ) : (
        <RecentsSection {...recentsProps} onAfterAction={onAfterAction} />
      )}

      {collapsed ? (
        <div
          role="note"
          aria-label="Ambiente FICTÍCIO — não é orientação real"
          className="flex size-control-m shrink-0 items-center justify-center self-center rounded-medium bg-fill-1"
        >
          <Icon icon={Info} size="m" className="text-muted-foreground" />
        </div>
      ) : (
        <p
          role="note"
          className="flex shrink-0 items-start gap-2 rounded-medium bg-fill-1 p-3 text-caption text-muted-foreground"
        >
          <Icon icon={Info} size="s" className="mt-0.5" />
          <span>Ambiente FICTÍCIO — não é orientação real</span>
        </p>
      )}

      <ThemeSwitch
        orientation={collapsed ? "vertical" : "horizontal"}
        iconOnly={collapsed}
        className={cn("shrink-0", collapsed ? "self-center" : "w-full [&>*]:flex-1")}
      />
    </>
  );
}

let sidebarEntranceStarted = false;

type SidebarProps = SidebarContentProps &
  Omit<React.ComponentProps<"aside">, "children"> & {
    /** `open` is 280px wide, `collapsed` 76px (icons only). */
    state?: "open" | "collapsed";
    onToggle?: () => void;
  };

/**
 * Desktop sidebar: Lina header with collapse toggle, "Nova conversa", Conversa / Documentos /
 * Traces navigation, recents (open state only), the fictitious-environment notice and the theme
 * switch. Fills the height of its container.
 */
function Sidebar({
  className,
  state = "open",
  onToggle,
  current,
  renderNavLink,
  recents,
  recentsState,
  onRetryRecents,
  onSelectRecent,
  onNewConversation,
  onAnimationStart,
  ...props
}: SidebarProps) {
  const collapsed = state === "collapsed";
  const [shouldAnimate] = React.useState(() => !sidebarEntranceStarted);
  return (
    <aside
      data-slot="sidebar"
      data-state={state}
      aria-label="Barra lateral"
      onAnimationStart={(event) => {
        if (event.target === event.currentTarget && event.animationName === "sidebar-enter") {
          sidebarEntranceStarted = true;
        }

        onAnimationStart?.(event);
      }}
      className={cn(
        sheetSurfaceClasses,
        "h-full shrink-0 rounded-large p-[15px] transition-[width] duration-(--duration-open) ease-standard",
        shouldAnimate &&
          "motion-safe:animate-[sidebar-enter_var(--duration-open)_var(--ease-standard)]",
        collapsed ? "w-(--sidebar-width-collapsed)" : "w-(--sidebar-width)",
        className,
      )}
      {...props}
    >
      <SidebarBody
        variant={collapsed ? "collapsed" : "open"}
        onToggle={onToggle}
        {...{
          current,
          renderNavLink,
          recents,
          recentsState,
          onRetryRecents,
          onSelectRecent,
          onNewConversation,
        }}
      />
    </aside>
  );
}

type SidebarDrawerProps = SidebarContentProps & {
  open: boolean;
  onOpenChange: (open: boolean) => void;
};

/**
 * Mobile menu: the sidebar content in a modal left `Sheet` (300px). Closes on Esc, overlay,
 * swipe, the "Fechar menu" button, and after picking an item. Focus returns to the element that
 * opened it.
 */
function SidebarDrawer({ open, onOpenChange, ...content }: SidebarDrawerProps) {
  return (
    <Sheet side="left" open={open} onOpenChange={onOpenChange}>
      <SheetContent className="p-4">
        <SheetTitle className="sr-only">Menu</SheetTitle>
        <SidebarBody variant="drawer" onAfterAction={() => onOpenChange(false)} {...content} />
      </SheetContent>
    </Sheet>
  );
}

export { Sidebar, SidebarItem, SidebarDrawer };
export type {
  SidebarProps,
  SidebarItemProps,
  SidebarDrawerProps,
  SidebarRecent,
  SidebarNavId,
  SidebarContentProps,
};
