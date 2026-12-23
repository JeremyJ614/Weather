import type { MetadataRoute } from "next";

// Phones keep an app icon until its address changes: raise the number with a new logo.
const icon = (name: string) => `/icons/${name}.png?v=2`;

export default function manifest(): MetadataRoute.Manifest {
  return {
    id: "/",
    name: "StormSync Media",
    short_name: "StormSync",
    description:
      "Severe weather, forecasts and storm chasing from StormSync Media.",
    start_url: "/",
    scope: "/",
    display: "standalone",
    orientation: "portrait",
    background_color: "#0b0c14",
    theme_color: "#0b0c14",
    categories: ["weather", "news", "education"],
    // Long-press the installed app's icon for these.
    shortcuts: [
      {
        name: "SSWXCon Score",
        url: "/sswxcon",
        icons: [{ src: icon("icon-192"), sizes: "192x192" }],
      },
      {
        name: "SPC outlook",
        url: "/spc-probability",
        icons: [{ src: icon("icon-192"), sizes: "192x192" }],
      },
      {
        name: "Radar",
        url: "/radar-model-runs",
        icons: [{ src: icon("icon-192"), sizes: "192x192" }],
      },
      {
        name: "Warnings",
        url: "/warnings-reports",
        icons: [{ src: icon("icon-192"), sizes: "192x192" }],
      },
    ],
    icons: [
      { src: icon("icon-192"), sizes: "192x192", type: "image/png" },
      { src: icon("icon-512"), sizes: "512x512", type: "image/png" },
      {
        src: icon("maskable-512"),
        sizes: "512x512",
        type: "image/png",
        purpose: "maskable",
      },
    ],
  };
}
