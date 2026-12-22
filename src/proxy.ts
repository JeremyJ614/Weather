import { REMEMBER_COOKIE, sessionOptions } from "@/lib/supabase/remember";
import { NextResponse, type NextRequest } from "next/server";
import { GUEST_PATHS } from "@/lib/nav/guest";
import { isJobsToken } from "@/lib/jobs/oidc";
import { EVERY_PAGE } from "@/lib/nav/extras";
import { cleanBilling, planOpens, type MemberPlan } from "@/lib/billing/plans";
import { SELLABLE_SLUGS } from "@/lib/billing/sellable";
import { PASS_COOKIE, passValid } from "@/lib/billing/pass";
import { teaserFor } from "@/lib/nav/teaser";

const SLUGS = new Set(EVERY_PAGE.map((p) => p.slug).filter(Boolean));
const SELLABLE_SET = new Set(SELLABLE_SLUGS);
const SESSION = /^sb-.+-auth-token(\.\d+)?$/;

/**
 * Pages the gate just opened, for one member on this server: opening a page asks for it in
 * several pieces (and again when a link to it is reached for), and each piece asked the database
 * the same question. Only a yes is remembered, for a minute, so a page an admin closes or a plan
 * that ends still takes effect at once for practical purposes (free limits, 2026-12-22).
 */
const opened = new Map<string, number>();
const OPEN_MS = 60_000;
const rememberOpen = (key: string) => {
  if (opened.size > 2000) opened.clear();
  opened.set(key, Date.now() + OPEN_MS);
};

/**
 * Refreshes the Supabase session cookie on each members' page request so sign-ins stay alive, and
 * sends guests asking for a members' page to its teaser (or the signup gate on the Homepage).
 */
export async function proxy(request: NextRequest) {
  let response = NextResponse.next({ request });
  const url = process.env.NEXT_PUBLIC_SUPABASE_URL;
  const key = process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY;
  if (!url || !key) return response;
  // A guest (or a crawler) has no session to read: answered without loading the auth client.
  const supabase = request.cookies.getAll().some((c) => SESSION.test(c.name))
    ? (await import("@supabase/ssr")).createServerClient(url, key, {
        cookies: {
          getAll: () => request.cookies.getAll(),
          setAll: (list) => {
            list.forEach(({ name, value }) => request.cookies.set(name, value));
            response = NextResponse.next({ request });
            const remember = request.cookies.get(REMEMBER_COOKIE)?.value;
            list.forEach(({ name, value, options }) =>
              response.cookies.set(
                name,
                value,
                sessionOptions(remember, options),
              ),
            );
          },
        },
      })
    : null;
  // Verified locally against the project's signing key (no round trip to the auth server);
  // it still refreshes an expiring session.
  const claims = (await supabase?.auth.getClaims())?.data;
  const user = claims?.claims?.sub ? { id: claims.claims.sub } : null;
  const path = request.nextUrl.pathname;
  // Local testing only: `next dev` with SSWX_DEV_OPEN=1 lets a signed-out browser see members'
  // pages (a production build is never "development", so this can't open the live site).
  const devOpen =
    process.env.NODE_ENV === "development" && process.env.SSWX_DEV_OPEN === "1";
  // Admin → Page capture: the capture workflow's browser shows its GitHub OIDC token, so it can
  // record members' pages (no account, no plan gate). Checked only when the header is present.
  const capture = request.headers.get("x-sswx-capture");
  if (capture && (await isJobsToken(capture))) return response;
  if (
    !user &&
    !devOpen &&
    !GUEST_PATHS.test(path) &&
    request.method === "GET"
  ) {
    const to = request.nextUrl.clone();
    // A members' page answers guests, link preview bots and crawlers with its teaser at the same
    // URL (its own words, its plan and a way in; W8-2, W8-3) instead of a silent homepage redirect.
    const seg = path.split("/")[1];
    if (teaserFor(seg)) {
      to.pathname = `/preview/${seg}`;
      to.search = "";
      return NextResponse.rewrite(to);
    }
    to.pathname = "/";
    to.search = `?join=${encodeURIComponent(path)}`;
    return NextResponse.redirect(to);
  }
  // A page an admin closed to this member (admin → Members → Pages), and, once the owner
  // turns plan locks on (admin → Pricing), a page the member's plan doesn't open.
  const slug = path.split("/")[1];
  const pass = `${user?.id}:${slug}`;
  if (
    supabase &&
    user &&
    SLUGS.has(slug) &&
    slug !== "admin" &&
    !((opened.get(pass) ?? 0) > Date.now())
  ) {
    const { data } = await supabase.rpc("page_gate", { p_slug: slug });
    const gate = data as {
      closed?: boolean;
      locks?: boolean;
      plan?: MemberPlan;
      billing?: unknown;
    } | null;
    const to = request.nextUrl.clone();
    if (gate?.closed) {
      to.pathname = "/closed";
      to.search = `?page=${slug}`;
      return NextResponse.redirect(to);
    }
    // SSWX Members and Recruits see every page (owner, 2026-11-04).
    const sswx =
      (claims?.claims?.app_metadata as { sswx_recruit?: boolean } | undefined)
        ?.sswx_recruit ||
      (gate?.locks &&
        Boolean(
          (
            await supabase
              .from("user_roles")
              .select("role")
              .eq("user_id", user.id)
              .eq("role", "member")
              .maybeSingle()
          ).data,
        ));
    if (
      !sswx &&
      gate?.locks &&
      // A Storm Day Pass opens everything until it runs out (post-launch A4).
      !(await passValid(request.cookies.get(PASS_COOKIE)?.value, user.id)) &&
      !planOpens(
        cleanBilling(gate.billing, SELLABLE_SET),
        gate.plan ?? null,
        slug,
        SELLABLE_SLUGS,
      )
    ) {
      // The page's teaser at the same URL, which unlocks it in place (W9-2).
      if (teaserFor(slug)) {
        to.pathname = `/preview/${slug}`;
        to.search = request.nextUrl.search;
        return NextResponse.rewrite(to);
      }
      to.pathname = "/join";
      to.search = `?locked=${slug}`;
      return NextResponse.redirect(to);
    }
    if (gate) rememberOpen(pass);
  }
  return response;
}

export const config = {
  /*
   * Where this runs. Every run is a server function, so it is kept to the pages that need it (free
   * limits, 2026-12-22); tests/proxy.test.ts holds the list to that. Left out:
   *  - the site's own data routes, which check the session themselves where they use one (and renew
   *    it: /api/me asks on every full load);
   *  - the public pages, the same for everyone and served whole from the edge;
   *  - static files, share images, feeds and the service worker.
   * Five public pages can also be part of a plan or closed to one member, so someone signed in
   * still goes through the gate there. Both lists have to be written out here: Next reads them at
   * build time.
   */
  matcher: [
    "/((?!$|(?:api|_next/static|_next/image|\\.well-known|downloads|vendor|icons|brand|fonts|geo|samples|sky|embed|web-stories|tv|tv-render|weather|privacy|news|offline|disaster-response|donate|contact|faq|widgets|open-data|press|reports|sswxcon|spc-probability|weather-glossary|free-content-library|on-this-day)(?:/|$)|archive/|extras/|maps/|globe/|stormscope/|library/|sw\\.js|manifest\\.webmanifest|.*opengraph-image|.*twitter-image|.*\\.(?:png|jpe?g|webp|avif|svg|ico|mjs|js|css|woff2?|bin|txt|xml|json)$).*)",
    {
      source:
        "/(sswxcon|spc-probability|weather-glossary|free-content-library|on-this-day)",
      has: [{ type: "cookie", key: "sb-katgjzkvscexswsqqooi-auth-token" }],
    },
    {
      source:
        "/(sswxcon|spc-probability|weather-glossary|free-content-library|on-this-day)",
      has: [{ type: "cookie", key: "sb-katgjzkvscexswsqqooi-auth-token.0" }],
    },
  ],
};
