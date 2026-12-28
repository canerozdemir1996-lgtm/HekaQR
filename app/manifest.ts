import type { MetadataRoute } from "next";
import { BRAND_ASSET_VERSION } from "@/lib/brand";

export default function manifest(): MetadataRoute.Manifest {
  return {
    name: "QR Publish",
    short_name: "QR Publish",
    description: "QR kod oluşturun ve restoran menünüzü yönetin.",
    start_url: "/dashboard",
    display: "standalone",
    background_color: "#f8fafc",
    theme_color: "#1a1c19",
    icons: [
      { src: `/icons/icon-192.png?v=${BRAND_ASSET_VERSION}`, sizes: "192x192", type: "image/png", purpose: "any" },
      { src: `/icons/icon-512.png?v=${BRAND_ASSET_VERSION}`, sizes: "512x512", type: "image/png", purpose: "any" },
      { src: `/icons/icon-maskable-192.png?v=${BRAND_ASSET_VERSION}`, sizes: "192x192", type: "image/png", purpose: "maskable" },
      { src: `/icons/icon-maskable-512.png?v=${BRAND_ASSET_VERSION}`, sizes: "512x512", type: "image/png", purpose: "maskable" },
    ],
  };
}
