import tailwindcss from "@tailwindcss/vite";
import { tanstackRouter } from "@tanstack/router-plugin/vite";
import react from "@vitejs/plugin-react";
import { defineConfig, loadEnv } from "vite";

export default defineConfig(({ mode }) => ({
  server: {
    port: 3001,
    // The backend only allows the CORS origin :5173, so the dev server forwards `/api` instead.
    proxy: { "/api": loadEnv(mode, ".", "VITE_").VITE_API_URL || "http://127.0.0.1:8000" },
  },
  resolve: {
    tsconfigPaths: true,
  },
  plugins: [
    tailwindcss(),
    tanstackRouter({
      target: "react",
      autoCodeSplitting: true,
      // Tests live next to the routes they cover; they are not routes.
      routeFileIgnorePattern: "\\.test\\.tsx?$",
    }),
    react(),
  ],
}));
