import { HeadContent, Outlet, createRootRouteWithContext } from "@tanstack/react-router";
import { TanStackRouterDevtools } from "@tanstack/react-router-devtools";

import { MotionProvider } from "@/app/providers/motion-provider";
import { ThemeProvider } from "@/app/providers/theme-provider";

import { HistoryProvider } from "@/modules/chat/model/history-provider";
import "@/app/styles/index.css";

export interface RouterAppContext {}

export const Route = createRootRouteWithContext<RouterAppContext>()({
  component: RootComponent,
  head: () => ({
    meta: [
      {
        title: "Lina",
      },
      {
        name: "description",
        content: "Assistente de compliance — ambiente fictício",
      },
    ],
    links: [
      {
        rel: "icon",
        href: "/favicon.ico",
      },
    ],
  }),
});

function RootComponent() {
  return (
    <>
      <HeadContent />
      <ThemeProvider
        attribute="data-theme"
        defaultTheme="system"
        enableSystem
        themes={["light", "dark"]}
        disableTransitionOnChange
        storageKey="lina-theme"
      >
        <MotionProvider>
          <HistoryProvider>
            <Outlet />
          </HistoryProvider>
        </MotionProvider>
      </ThemeProvider>
      <TanStackRouterDevtools position="bottom-left" />
    </>
  );
}
