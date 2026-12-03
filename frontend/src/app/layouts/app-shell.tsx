import { Link } from "@tanstack/react-router";
import * as React from "react";
import { ChatHeader } from "@/shared/ui/lina/chat-header";
import { Sidebar, SidebarDrawer, type SidebarNavId } from "@/shared/ui/lina/sidebar";

type AppShellProps = {
  referenceDate: string;
  children: React.ReactNode;
};

/** Navigation items whose routes do not exist yet render as disabled placeholders. */
function renderNavLink({ id }: { id: SidebarNavId; href: string }) {
  if (id === "conversation") return <Link to="/" />;
  return <button type="button" aria-disabled data-disabled="" />;
}

/**
 * Page frame shared by the app routes: sidebar (desktop) or drawer (mobile), conversation header
 * and the `<main>` area.
 */
function AppShell({ referenceDate, children }: AppShellProps) {
  const [collapsed, setCollapsed] = React.useState(false);
  const [drawerOpen, setDrawerOpen] = React.useState(false);
  const nav = { current: "conversation", renderNavLink, recentsState: "empty" } as const;

  return (
    <div className="flex h-dvh gap-8 md:p-6 md:pr-0">
      <Sidebar
        {...nav}
        state={collapsed ? "collapsed" : "open"}
        onToggle={() => setCollapsed((value) => !value)}
        className="hidden md:flex"
      />
      <SidebarDrawer {...nav} open={drawerOpen} onOpenChange={setDrawerOpen} />
      <div className="flex min-w-0 flex-1 flex-col px-5 pt-7 md:px-0 md:pt-3 md:pr-8">
        <ChatHeader referenceDate={referenceDate} onOpenMenu={() => setDrawerOpen(true)} />
        <main className="flex min-h-0 flex-1 flex-col items-center overflow-y-auto px-3 pt-5 pb-6 md:px-0 md:pt-0">
          {children}
        </main>
      </div>
    </div>
  );
}

export { AppShell };
