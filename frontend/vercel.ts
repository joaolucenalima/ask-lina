const backend = new URL(process.env.VITE_API_URL ?? "");
if (backend.protocol !== "https:" || backend.href !== backend.origin + "/") {
  throw new Error("VITE_API_URL must be the HTTPS origin of the API");
}

export const config = {
  rewrites: [
    { source: "/api/:path*", destination: `${backend.origin}/api/:path*` },
    { source: "/documentos/:path*", destination: "/index.html" },
  ],
};
