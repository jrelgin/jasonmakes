import type { MetadataRoute } from "next";

import { SITE_DESCRIPTION } from "../../lib/config/site";

/**
 * Serves /manifest.webmanifest. Icons come from scripts/generate-site-icons.ts;
 * colours are the logo plate (#17191e) and the light theme's sky.
 */
export default function manifest(): MetadataRoute.Manifest {
  return {
    name: "Jason Makes",
    short_name: "Jason Makes",
    description: SITE_DESCRIPTION,
    start_url: "/",
    display: "browser",
    background_color: "#e8eef7",
    theme_color: "#17191e",
    icons: [
      { src: "/icons/icon-192.png", sizes: "192x192", type: "image/png" },
      { src: "/icons/icon-512.png", sizes: "512x512", type: "image/png" },
      {
        src: "/icons/icon-maskable-512.png",
        sizes: "512x512",
        type: "image/png",
        purpose: "maskable",
      },
    ],
  };
}
