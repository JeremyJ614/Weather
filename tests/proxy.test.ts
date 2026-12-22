import { readdirSync, statSync } from "node:fs";
import { unstable_doesMiddlewareMatch } from "next/experimental/testing/server";
import { describe, expect, it, vi } from "vitest";
import { config } from "@/proxy";
import { SELLABLE_SLUGS } from "@/lib/billing/sellable";
import { EVERY_PAGE } from "@/lib/nav/extras";
import { GUEST_PATHS } from "@/lib/nav/guest";

vi.mock("server-only", () => ({}));

const runs = (url: string, cookies?: Record<string, string>) =>
  unstable_doesMiddlewareMatch({ config, nextConfig: {}, url, cookies });
const SESSION = { "sb-katgjzkvscexswsqqooi-auth-token.0": "base64-x" };
const folders = readdirSync("src/app").filter(
  (d) => statSync(`src/app/${d}`).isDirectory() && /^[a-z0-9]/.test(d),
);

describe("where the proxy runs", () => {
  it("covers every members' page, in all the ways a page is asked for", () => {
    const members = [
      ...new Set([...EVERY_PAGE.map((p) => p.slug), ...folders]),
    ].filter((s) => s && !GUEST_PATHS.test(`/${s}`) && !s.includes("."));
    expect(members.length).toBeGreaterThan(40);
    for (const s of members)
      for (const path of [`/${s}`, `/${s}/`, `/${s}/deeper`, `/${s}?_rsc=1x2y`])
        // Static files share these two names; the page itself is covered.
        if (!/^\/(extras|stormscope)\//.test(path))
          expect(runs(path), path).toBe(true);
  });

  it("covers admin and account pages", () => {
    for (const p of ["/admin", "/admin/members", "/profile", "/settings"])
      expect(runs(p), p).toBe(true);
  });

  it("keeps the gate for someone signed in on the public pages a plan can hold back", () => {
    const held = SELLABLE_SLUGS.filter((s) => GUEST_PATHS.test(`/${s}`));
    expect(held.length).toBeGreaterThan(0);
    for (const s of held) {
      expect(runs(`/${s}`), s).toBe(false);
      expect(runs(`/${s}`, SESSION), s).toBe(true);
      expect(
        runs(`/${s}`, { "sb-katgjzkvscexswsqqooi-auth-token": "base64-x" }),
        s,
      ).toBe(true);
    }
  });

  it("leaves out the data routes, the public pages and files", () => {
    for (const p of [
      "/",
      "/api/me",
      "/api/chat",
      "/tv",
      "/news/some-story",
      "/weather/dallas-tx",
      "/privacy",
      "/web-stories",
      "/fonts/a.woff2",
      "/library/a.webp",
      "/version.json",
      "/sw.js",
      "/tv/opengraph-image-1x2y",
    ])
      expect(runs(p, SESSION), p).toBe(false);
  });
});
