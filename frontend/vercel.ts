const backend = new URL(process.env.VITE_API_URL ?? "");

if (
  backend.protocol !== "https:" ||
  backend.origin !== process.env.VITE_API_URL
) {
  throw new Error("VITE_API_URL must be the HTTPS origin of the API without a trailing slash");
}

export const config = {
  rewrites: [
    {
      source: "/api/:path*",
      destination: `${process.env.VITE_API_URL}/api/:path*`,
    },
    { source: "/documentos/:path*", destination: "/index.html" },
  ],
};
