import "server-only";

/**
 * Starts a GitHub Actions job right away (`repository_dispatch`): page captures, StormScope
 * scans and high-quality shares. Needs GITHUB_DISPATCH_TOKEN (a token with Contents: write on
 * the Weather repo); without it the jobs workflow's schedule starts them within minutes.
 * GitHub wants a JSON content type and a User-Agent, or it turns the call down.
 */
export async function dispatch(event: "capture" | "stormscope" | "hq-share") {
  const token = process.env.GITHUB_DISPATCH_TOKEN;
  if (!token) return false;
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
    return r.ok;
  } catch (e) {
    console.error(`dispatch ${event}:`, e);
    return false;
  }
}
