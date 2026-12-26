import { readFileSync } from "node:fs";
import type { NextConfig } from "next";

/** The build stamp (scripts/build-id.mjs): open pages compare it with /version.json. */
let build = "dev";
try {
  build = JSON.parse(readFileSync("public/version.json", "utf8")).id ?? "dev";
} catch {}

const nextConfig: NextConfig = {
  env: { SSWX_BUILD: build },
  // Off until measured against the performance budget (it adds shared JS).
  reactCompiler: false,
  poweredByHeader: false,
  // Vercel limits (owner, 2026-12-16): Next's data cache lives in each instance's memory, so
  // fetch caching never writes to Vercel's Runtime Cache (cache-handler.cjs).
  cacheHandler: require.resolve("./cache-handler.cjs"),
  cacheMaxMemorySize: 0,
  // Free-limit guard (docs/11-FREE-TIER-AUDIT.md): Vercel serves /_next/image itself, so no
  // function needs sharp. Its native libraries (~45 MB) were packed into every function bundle,
  // and each retained deployment counts its bundles against Vercel's Functions Storage
  // (10 GB on Hobby, shared by every project). scripts/bundle-budget.mjs fails the build if
  // they come back.
  outputFileTracingExcludes: {
    "/**": ["node_modules/sharp/**", "node_modules/@img/**"],
  },
  // The Tornado Database (scripts/tornado_db.py) is read from disk by these routes.
  outputFileTracingIncludes: {
    "/severe-weather-history": ["./src/data/tornado/index.json"],
    "/severe-weather-history/tornado-database/*": ["./src/data/tornado/**/*"],
    "/api/tornado/*": ["./src/data/tornado/**/*"],
    // City forecast pages list the tornadoes near each city (W10-8).
    "/weather/*": ["./src/data/tornado/**/*"],
  },
  // The Tornado Database is Severe Weather History's third tab (owner, 2026-11-26).
  // The Supabase project from before the November 2026 move still calls the timers, about 400 times
  // a day, with a key that no longer works. Each refusal woke a server (about a sixth of the free
  // processor time), so the network answers them with a small file instead. The current project's
  // timers carry `x-sswx-db` (migration 20261226000000): a new timer needs that header too.
  async rewrites() {
    return {
      beforeFiles: [
        {
          source: "/api/cron/:path*",
          has: [{ type: "header", key: "user-agent", value: "pg_net.*" }],
          missing: [{ type: "header", key: "x-sswx-db" }],
          destination: "/timer-off.txt",
        },
      ],
      afterFiles: [
        // Terrain for the Newsroom's maps, for a phone or network that can't reach Amazon's
        // address itself. No function runs: the edge passes the picture on.
        {
          source: "/dem/:z(\\d{1,2})/:x(\\d+)/:y(\\d+).png",
          destination:
            "https://s3.amazonaws.com/elevation-tiles-prod/terrarium/:z/:x/:y.png",
        },
      ],
      fallback: [],
    };
  },
  async redirects() {
    return [
      {
        source: "/tornado-database",
        destination: "/severe-weather-history#tornado-database",
        permanent: true,
      },
      {
        source: "/severe-weather-history/tornado-database",
        destination: "/severe-weather-history#tornado-database",
        permanent: true,
      },
      {
        source: "/tornado-database/:county",
        destination: "/severe-weather-history/tornado-database/:county",
        permanent: true,
      },
    ];
  },
  async headers() {
    return [
      {
        // City forecast pages: held by Vercel's own edge cache, which has no monthly limit on
        // writes (src/app/weather/[city]/page.tsx).
        source: "/weather/:city",
        headers: [
          {
            key: "Cache-Control",
            value: "public, max-age=0, must-revalidate",
          },
          {
            key: "Vercel-CDN-Cache-Control",
            value: "max-age=21600, stale-while-revalidate=86400",
          },
        ],
      },
      {
        source: "/_next/static/:path*",
        headers: [
          {
            key: "Cache-Control",
            value: "public, max-age=31536000, immutable",
          },
        ],
      },
      {
        // Versioned copies of third-party worker files (scripts/vendor-maplibre.mjs).
        source: "/vendor/:path*",
        headers: [
          {
            key: "Cache-Control",
            value: "public, max-age=31536000, immutable",
          },
        ],
      },
      {
        // The badge globes' pictures and engraving letters. A new look gets a new folder (v2).
        source: "/badges/:path*",
        headers: [
          {
            key: "Cache-Control",
            value: "public, max-age=31536000, immutable",
          },
        ],
      },
      {
        // The hurricane history archive (scripts/build-tracks.py): rebuilt a few times a year,
        // so a week in the browser and the CDN, then checked again.
        source: "/extras/tracks/:path*",
        headers: [
          {
            key: "Cache-Control",
            value: "public, max-age=604800, stale-while-revalidate=86400",
          },
        ],
      },
    ];
  },
};

export default nextConfig;
