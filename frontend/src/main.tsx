import { RouterProvider, createRouter } from "@tanstack/react-router";
import ReactDOM from "react-dom/client";
import { getTodayIsoDate, isValidIsoDate } from "@/modules/documents";

import { routeTree } from "./routeTree.gen";

const router = createRouter({
  routeTree,
  defaultPreload: "intent",
  scrollRestoration: true,
  getScrollRestorationKey: (location) => {
    if (location.pathname === "/documentos" || location.pathname === "/documentos/") {
      const date = new URLSearchParams(location.searchStr).get("date");
      const referenceDate = date && isValidIsoDate(date) ? date : getTodayIsoDate();

      return `/documentos?date=${referenceDate}`;
    }

    return location.state.__TSR_key ?? location.href;
  },
  context: {},
});

declare module "@tanstack/react-router" {
  interface Register {
    router: typeof router;
  }
}

const rootElement = document.getElementById("app");

if (!rootElement) {
  throw new Error("Root element not found");
}

if (!rootElement.innerHTML) {
  const root = ReactDOM.createRoot(rootElement);
  root.render(<RouterProvider router={router} />);
}
