import { readdirSync, readFileSync, statSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";

const ALLOWED = [
  join("src", "features", "location", "LocationSheet.tsx"),
  join("src", "app", "admin", "ar", "ArLab.tsx"),
  // Sign up's own "Use my location", before there is an account to save a place to.
  join("src", "app", "join", "JoinFlow.tsx"),
  // Follow Me alerts: where the phone is now, not a saved place.
  join("src", "app", "notifications", "NotifyView.tsx"),
  join("src", "features", "notify", "FollowPing.tsx"),
];

function files(dir: string): string[] {
  return readdirSync(dir).flatMap((n) => {
    const p = join(dir, n);
    if (statSync(p).isDirectory()) return files(p);
    return /\.(ts|tsx)$/.test(n) ? [p] : [];
  });
}

describe("one location for the site (W5-31)", () => {
  it("only the location sheet asks the browser where the person is", () => {
    const offenders = files("src").filter(
      (f) =>
        !ALLOWED.includes(f) &&
        /navigator\.geolocation/.test(readFileSync(f, "utf8")),
    );
    expect(offenders).toEqual([]);
  });
});
