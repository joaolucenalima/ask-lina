import { routes, type VercelConfig } from "@vercel/config/v1";

const apiUrl = process.env.VITE_API_URL ?? "";
const backend = new URL(apiUrl);

if (backend.protocol !== "https:" || backend.origin !== apiUrl) {
  throw new Error("VITE_API_URL must be the HTTPS origin of the API without a trailing slash");
}

export const config: VercelConfig = {
  rewrites: [
    routes.rewrite("/api/:path*", `${apiUrl}/api/:path*`),
    routes.rewrite("/documentos/:path*", "/index.html"),
  ],
};
