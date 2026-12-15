import { REMEMBER_COOKIE, sessionOptions } from "@/lib/supabase/remember";
import { NextResponse, type NextRequest } from "next/server";
import { createServerClient } from "@supabase/ssr";
import { GUEST_PATHS } from "@/lib/nav/guest";
import { isJobsToken } from "@/lib/jobs/oidc";
import { EVERY_PAGE } from "@/lib/nav/extras";
import { cleanBilling, planOpens, type MemberPlan } from "@/lib/billing/plans";
import { SELLABLE_SLUGS } from "@/lib/billing/sellable";
import { PASS_COOKIE, passValid } from "@/lib/billing/pass";
import { teaserFor } from "@/lib/nav/teaser";

const SLUGS = new Set(EVERY_PAGE.map((p) => p.slug).filter(Boolean));
const SELLABLE_SET = new Set(SELLABLE_SLUGS);

/**
 * Refreshes the Supabase session cookie on each page request so sign-ins stay alive, and
 * sends guests asking for a members' page to the signup gate on the Homepage.
 */
export async function proxy(request: NextRequest) {
  let response = NextResponse.next({ request });
  const url = process.env.NEXT_PUBLIC_SUPABASE_URL;
  const key = process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY;
  if (!url || !key) return response;
  const supabase = createServerClient(url, key, {
    cookies: {
      getAll: () => request.cookies.getAll(),
      setAll: (list) => {
        list.forEach(({ name, value }) => request.cookies.set(name, value));
        response = NextResponse.next({ request });
        const remember = request.cookies.get(REMEMBER_COOKIE)?.value;
        list.forEach(({ name, value, options }) =>
          response.cookies.set(name, value, sessionOptions(remember, options)),
        );
      },
    },
  });
  // Verified locally against the project's signing key (no round trip to the auth server);
  // it still refreshes an expiring session.
  const { data: claims } = await supabase.auth.getClaims();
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
  if (user && SLUGS.has(slug) && slug !== "admin") {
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
  }
  return response;
}

export const config = {
  // Skip static files, images, share images, feeds, the service worker and API routes that
  // don't need a session.
  matcher: [
    "/((?!_next/static|_next/image|\\.well-known|downloads/|vendor|icons|brand|archive/|extras/|maps/|globe/|stormscope/|sw.js|manifest.webmanifest|api/weather|api/geo|api/cron|api/sswxcon|api/outages|api/globe|api/sat/|api/earth-watch|api/warnings|api/reports|api/spc|api/ingredients|api/maps|api/tv|api/tropical|api/hazards|api/flood|api/fire|api/winter|api/history|api/public/|api/models|api/rivers|api/soundings|api/sky|api/aurora|api/lightning|api/climo|api/patterns|api/engines|api/ensemble|api/nowcast|api/radar|api/share/hq/done|api/archive|api/stripe/webhook|api/jobs/|embed/|news-sitemap|web-stories/|.*opengraph-image|.*twitter-image|.*\\.(?:png|jpe?g|webp|svg|ico|mjs|txt|xml|json)$).*)",
  ],
};
