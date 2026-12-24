import { createHash } from "node:crypto";

/**
 * A JSON answer our edge keeps for `keep` seconds, with a fingerprint of what it says. Pages that
 * ask again every minute or two (warnings, reports, the TV) then get an empty "nothing new"
 * (HTTP 304) from the edge while nothing changed, instead of the whole list again.
 *
 * `same` is what the fingerprint covers: leave out anything that changes on its own, such as the
 * time the answer was made. `error` is how long an old copy may stand in while this fails. The
 * answer itself is always sent whole from here; only the edge, which holds a copy, sends a 304.
 */
export function kept(
  data: unknown,
  keep: number,
  stale: number,
  { same = data, error }: { same?: unknown; error?: number } = {},
) {
  const mark = createHash("sha1")
    .update(JSON.stringify(same))
    .digest("base64url")
    .slice(0, 22);
  return Response.json(data, {
    headers: {
      "Cache-Control": `public, max-age=0, s-maxage=${keep}, stale-while-revalidate=${stale}${error ? `, stale-if-error=${error}` : ""}`,
      ETag: `W/"${mark}"`,
    },
  });
}
