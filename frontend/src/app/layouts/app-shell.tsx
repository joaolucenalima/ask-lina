import { Link, useNavigate } from "@tanstack/react-router";
import { SidebarSimple } from "@phosphor-icons/react";
import * as React from "react";
import { ChatHeader } from "@/shared/ui/lina/chat-header";
import { Sidebar, SidebarDrawer, type SidebarNavId } from "@/shared/ui/lina/sidebar";
import { Button } from "@/shared/ui/button";
import { Icon } from "@/shared/ui/icon";

import { useHistory } from "@/modules/chat/model/history-provider";

type AppShellProps = {
  referenceDate: string;
  section?: "conversation" | "documents" | "traces";
  showDocumentsMenu?: boolean;
  /** Conversation section: when given, the header date pill opens the date picker. */
  onReferenceDateChange?: (referenceDate: string) => void;
  /** Called by "Nova conversa" in the sidebar. */
  activeSession?: string;
  onNewConversation?: () => void;
  /** Optional panel rendered beside the page column from the header to the bottom edge. */
  sideContent?: React.ReactNode;
  children: React.ReactNode;
};

/**
 * Page frame shared by the app routes: sidebar (desktop) or drawer (mobile), conversation header
 * and the `<main>` area.
 */
function AppShell({
  referenceDate,
  section = "conversation",
  showDocumentsMenu = true,
  onReferenceDateChange,
  activeSession,
  onNewConversation,
  sideContent,
  children,
}: AppShellProps) {
  const [collapsed, setCollapsed] = React.useState(false);
  const [drawerOpen, setDrawerOpen] = React.useState(false);
  const renderNavLink = ({ id }: { id: SidebarNavId; href: string }) => {
    if (id === "conversation") return <Link to="/" search={{ date: referenceDate }} />;
    if (id === "documents") {
      return <Link to="/documentos" search={{ date: referenceDate }} />;
    }

    return <Link to="/traces" search={{ date: referenceDate }} />;
  };
  const history = useHistory();
  const navigate = useNavigate();
  const openConversation = (session?: string) =>
    void navigate({ to: "/", search: { date: referenceDate, session } });
  const nav = {
    current: activeSession ? null : section,
    renderNavLink,
    recents: history.sessions.map(({ session_id, title }) => ({
      id: session_id,
      title,
      selected: session_id === activeSession,
    })),
    recentsState: history.state,
    onRetryRecents: history.retry,
    onSelectRecent: openConversation,
    onNewConversation: onNewConversation ?? (() => openConversation()),
  } as const;

  return (
    <div className="flex h-dvh gap-8 md:p-6 md:pr-0">
      <Sidebar
        {...nav}
        state={collapsed ? "collapsed" : "open"}
        onToggle={() => setCollapsed((value) => !value)}
        className="hidden md:flex"
      />
      <SidebarDrawer {...nav} open={drawerOpen} onOpenChange={setDrawerOpen} />
      <div
        className={
          section !== "conversation"
            ? "flex min-w-0 flex-1 flex-col px-5 pt-7 md:px-0 md:pt-4 md:pr-8"
            : `flex min-w-0 flex-1 flex-col px-5 pt-7 md:px-0 md:pt-3 md:pr-8 ${sideContent ? "min-[72rem]:pr-6 min-[72rem]:pt-0" : ""}`
        }
      >
        <div
          className={`mx-auto flex min-h-0 min-w-0 w-full flex-1 justify-center ${section === "conversation" ? (sideContent ? "gap-6 min-[72rem]:justify-between" : "max-w-220") : ""}`}
        >
          <div
            className={`flex min-h-0 min-w-0 flex-1 flex-col ${section === "conversation" ? "mx-auto max-w-220" : ""} ${sideContent ? "min-[72rem]:pt-3" : ""}`}
          >
            {section === "conversation" ? (
              <ChatHeader
                referenceDate={referenceDate}
                onReferenceDateChange={onReferenceDateChange}
                onOpenMenu={() => setDrawerOpen(true)}
              />
            ) : showDocumentsMenu ? (
              <Button
                variant="icon"
                aria-label="Abrir menu"
                onClick={() => setDrawerOpen(true)}
                className="fixed top-7 left-5 z-10 border-glass-stroke bg-surface shadow-bubble hover:bg-surface md:hidden"
              >
                <Icon icon={SidebarSimple} size="m" />
              </Button>
            ) : null}
            <main
              data-scroll-restoration-id={
                section === "traces"
                  ? "traces"
                  : section === "documents"
                    ? showDocumentsMenu
                      ? "documents-list"
                      : "documents-reading"
                    : undefined
              }
              className={
                section !== "conversation"
                  ? `flex min-h-0 flex-1 flex-col items-center overflow-y-auto pb-6 ${showDocumentsMenu ? "pt-16 md:pt-0" : ""}`
                  : "flex min-h-0 flex-1 flex-col items-center px-3 pt-5 pb-6 md:px-0 md:pt-0"
              }
            >
              {section === "documents" ? (
                <div className="w-full max-w-[704px]">{children}</div>
              ) : section === "traces" ? (
                <div className="w-full max-w-240">{children}</div>
              ) : (
                children
              )}
            </main>
          </div>
          {sideContent}
        </div>
      </div>
    </div>
  );
}

export { AppShell };
