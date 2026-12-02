import type { MetadataRoute } from "next";
import { getAppBasePath, withAppBasePath } from "@/lib/app-base-path";
import { isDummyEnvironment } from "@/lib/environment-policy";

export default function manifest(): MetadataRoute.Manifest {
  const isDummy = isDummyEnvironment();
  const basePath = isDummy ? getAppBasePath() || "/pengujian" : getAppBasePath();
  const scopePath = basePath ? `${basePath}/` : "/";
  const startUrl = basePath || "/";

  return {
    name: isDummy ? "SPARTA SIAGA (EKOSISTEM DUMMY)" : "SPARTA SIAGA",
    short_name: isDummy ? "SIAGA DUMMY" : "SPARTA SIAGA",
    description: isDummy
      ? "Ekosistem Dummy Pengujian Terisolasi SPARTA SIAGA"
      : "Sistem Pemantauan Cabang & Mitigasi Bencana Alfamart",
    start_url: startUrl,
    scope: scopePath,
    display: "standalone",
    orientation: "portrait-primary",
    theme_color: "#123B6D",
    background_color: "#F5F7FA",
    lang: "id",
    categories: ["productivity", "utilities", "business"],
    icons: [
      {
        src: withAppBasePath("/icons/icon-192x192.png", basePath),
        sizes: "192x192",
        type: "image/png",
        purpose: "any",
      },
      {
        src: withAppBasePath("/icons/icon-512x512.png", basePath),
        sizes: "512x512",
        type: "image/png",
        purpose: "any",
      },
      {
        src: withAppBasePath("/icons/icon-maskable-192x192.png", basePath),
        sizes: "192x192",
        type: "image/png",
        purpose: "maskable",
      },
      {
        src: withAppBasePath("/icons/icon-maskable-512x512.png", basePath),
        sizes: "512x512",
        type: "image/png",
        purpose: "maskable",
      },
      {
        src: withAppBasePath("/icons/apple-touch-icon.png", basePath),
        sizes: "180x180",
        type: "image/png",
      },
    ],
  };
}
