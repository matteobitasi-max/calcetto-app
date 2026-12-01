import type { NextConfig } from "next";

const nextConfig: NextConfig = {
  /* config options here */
  cacheComponents: true,
  poweredByHeader: false,
  // Protezioni del browser su tutte le pagine: niente pagine dentro siti altrui (clickjacking),
  // niente "indovinare" il tipo dei file, indirizzo di provenienza ridotto, sensori e posizione solo per noi.
  async headers() {
    return [
      {
        source: '/:path*',
        headers: [
          { key: 'X-Frame-Options', value: 'DENY' },
          { key: 'Content-Security-Policy', value: "frame-ancestors 'none'" },
          { key: 'X-Content-Type-Options', value: 'nosniff' },
          { key: 'Referrer-Policy', value: 'strict-origin-when-cross-origin' },
          { key: 'Permissions-Policy', value: 'camera=(self), microphone=(), geolocation=(self), accelerometer=(self), gyroscope=(self)' },
        ],
      },
    ]
  },
  partialPrefetching: true,
  // L'emulatore Android raggiunge il Mac all'indirizzo 10.0.2.2 (solo sviluppo).
  allowedDevOrigins: ["10.0.2.2"],
  experimental: {
    // Le foto profilo vengono ridimensionate nel browser, ma lasciamo margine.
    serverActions: { bodySizeLimit: "5mb" },
    // tornando su una pagina vista da meno di 30 secondi (es. Home → Rosa → Home) compare subito, senza
    // aspettare il server; ogni modifica (revalidatePath) e "tira per aggiornare" la ricaricano comunque
    staleTimes: { dynamic: 30 },
  },
  turbopack: {
    rules: {
      "*.css": {
        loaders: ["@tailwindcss/turbopack"],
        as: "*.css",
      },
    },
  },
};

export default nextConfig;
