import "server-only";

type JobEvent = "stormscope" | "hq-share" | "social-render" | "outages";

/** The workflow each event starts, for GitHub's second way in (see `dispatchWhy`). */
const FILE: Record<JobEvent, string> = {
  stormscope: "stormscope.yml",
  "hq-share": "capture.yml",
  "social-render": "social-render.yml",
  outages: "outages.yml",
};

export type DispatchResult = {
  ok: boolean;
  /** GitHub's HTTP answer; "no-token" when Vercel has none, "error" when GitHub never answered. */
  status: number | "no-token" | "error";
  /** GitHub's own words, and the permission it says the token lacks ("actions=write"). */
  said?: string;
  needs?: string;
};

const REPO = "https://api.github.com/repos/JeremyJ614/Weather";

/**
 * GitHub has two calls that start the same job, and a fine-grained token may be allowed only one
 * of them: `workflow` (POST .../workflows/x.yml/dispatches) needs Actions: write, `event`
 * (POST .../dispatches) needs Contents: write. The site used to know only the second, so a token
 * with Actions access was turned down (403) and clips sat on "Waiting" (bug 527). Now the way that
 * worked last goes first and the other one follows on a refusal.
 */
type Way = "workflow" | "event";
let last: Way = "workflow";

async function call(event: JobEvent, way: Way): Promise<DispatchResult> {
  const token = process.env.GITHUB_DISPATCH_TOKEN?.trim();
  if (!token) return { ok: false, status: "no-token" };
  const [url, body] =
    way === "workflow"
      ? [`${REPO}/actions/workflows/${FILE[event]}/dispatches`, { ref: "main" }]
      : [`${REPO}/dispatches`, { event_type: event }];
  try {
    const r = await fetch(url, {
      method: "POST",
      headers: headers(token),
      body: JSON.stringify(body),
      signal: AbortSignal.timeout(8000),
    });
    if (r.ok) return { ok: true, status: r.status };
    return refused(r);
  } catch (e) {
    console.error(`dispatch ${event}:`, e);
    return { ok: false, status: "error" };
  }
}

/** GitHub wants a JSON content type and a User-Agent, or it turns the call down. */
const headers = (token: string) => ({
  authorization: `Bearer ${token}`,
  accept: "application/vnd.github+json",
  "content-type": "application/json",
  "user-agent": "StormSync-Weather",
  "x-github-api-version": "2022-11-28",
});

async function refused(r: Response): Promise<DispatchResult> {
  const said = await r
    .json()
    .then((j: { message?: string }) => j.message?.slice(0, 160))
    .catch(() => undefined);
  return {
    ok: false,
    status: r.status,
    said,
    needs: r.headers.get("x-accepted-github-permissions") ?? undefined,
  };
}

const down = (r: DispatchResult) =>
  r.status === "error" || (typeof r.status === "number" && r.status >= 500);

/**
 * Starts a GitHub Actions job right away: StormScope scans, high-quality shares, Social Corner
 * clips and the half-hourly outage read. Needs GITHUB_DISPATCH_TOKEN with Actions: write or
 * Contents: write on the Weather repository; without it the workflows' own schedules pick the
 * work up later.
 */
export async function dispatch(event: JobEvent) {
  return (await dispatchWhy(event)).ok;
}

/** Same, with GitHub's answer when both ways were turned down. */
export async function dispatchWhy(event: JobEvent): Promise<DispatchResult> {
  let first: DispatchResult | null = null;
  for (const way of last === "workflow"
    ? (["workflow", "event"] as const)
    : (["event", "workflow"] as const)) {
    let r = await call(event, way);
    // One quick second try on a blip (a timeout or GitHub's 5xx).
    if (down(r)) r = await call(event, way);
    if (r.ok) {
      last = way;
      return r;
    }
    if (r.status === "no-token") return r;
    first ??= r;
    console.error(
      `dispatch ${event} (${way}): GitHub said ${r.status} ${r.said ?? ""} needs ${r.needs ?? "?"}`,
    );
  }
  return first!;
}

/**
 * Can the token start work, each way? Asks for a branch that doesn't exist, so GitHub checks the
 * permission (403 or 404 when it is missing, 422 when only the branch is wrong) and starts nothing.
 */
export async function dispatchCheck() {
  const token = process.env.GITHUB_DISPATCH_TOKEN?.trim();
  if (!token) return { token: false as const };
  const r = await fetch(
    `${REPO}/actions/workflows/${FILE["social-render"]}/dispatches`,
    {
      method: "POST",
      headers: headers(token),
      body: JSON.stringify({ ref: "sswx-permission-check" }),
      signal: AbortSignal.timeout(8000),
    },
  );
  const a = await refused(r);
  // The other call has no harmless form that names a missing branch: an empty event name is
  // refused as invalid (422) after the same permission check.
  const e = await fetch(`${REPO}/dispatches`, {
    method: "POST",
    headers: headers(token),
    body: JSON.stringify({ event_type: "" }),
    signal: AbortSignal.timeout(8000),
  });
  const b = await refused(e);
  return {
    token: true as const,
    workflow: { can: a.status === 422, ...a },
    event: { can: b.status === 422, ...b },
    expires: r.headers.get("github-authentication-token-expiration"),
  };
}
