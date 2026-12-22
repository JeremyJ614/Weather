import "server-only";

type JobEvent = "stormscope" | "hq-share" | "social-render" | "outages";

/**
 * Starts a GitHub Actions job right away (`repository_dispatch`): StormScope
 * scans, high-quality shares and the half-hourly outage read. Needs GITHUB_DISPATCH_TOKEN (a token with Contents: write on
 * the Weather repo); without it the jobs workflow's schedule starts them within minutes.
 * GitHub wants a JSON content type and a User-Agent, or it turns the call down.
 */
export async function dispatch(event: JobEvent) {
  return (await dispatchWhy(event)).ok;
}

/** Same, with GitHub's answer: 401/403 means GITHUB_DISPATCH_TOKEN expired or lost access. */
export async function dispatchWhy(
  event: JobEvent,
): Promise<{ ok: boolean; status: number | "no-token" | "error" }> {
  // One quick second try on a blip (a timeout or GitHub's 5xx), so a clip never falls to the hourly run.
  const first = await once(event);
  if (
    first.ok ||
    first.status === "no-token" ||
    (typeof first.status === "number" && first.status < 500)
  )
    return first;
  return once(event);
}

async function once(
  event: JobEvent,
): Promise<{ ok: boolean; status: number | "no-token" | "error" }> {
  const token = process.env.GITHUB_DISPATCH_TOKEN;
  if (!token) return { ok: false, status: "no-token" };
  try {
    const r = await fetch(
      "https://api.github.com/repos/JeremyJ614/Weather/dispatches",
      {
        method: "POST",
        headers: {
          authorization: `Bearer ${token}`,
          accept: "application/vnd.github+json",
          "content-type": "application/json",
          "user-agent": "StormSync-Weather",
          "x-github-api-version": "2022-11-28",
        },
        body: JSON.stringify({ event_type: event }),
        signal: AbortSignal.timeout(8000),
      },
    );
    if (!r.ok) console.error(`dispatch ${event}: GitHub said ${r.status}`);
    return { ok: r.ok, status: r.status };
  } catch (e) {
    console.error(`dispatch ${event}:`, e);
    return { ok: false, status: "error" };
  }
}
