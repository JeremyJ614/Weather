import { supabaseAdmin } from "@/lib/supabase/admin";
import { Card, Note, Row, Rows, TONE } from "@/components/admin/Dash";
import type { Health } from "@/lib/ops/feedwatch";

const ago = (iso: string) => {
  const m = Math.max(0, Math.round((Date.now() - Date.parse(iso)) / 60000));
  return m < 60 ? `${m} min ago` : `${Math.round(m / 60)} h ago`;
};

/**
 * Radar and model feeds (A1): the latest check of each upstream the Radar & Model Runs pages
 * depend on, and the last day or so as a strip (green: all fine, red: something was down).
 * Written every few minutes by /api/cron/feed-watch.
 */
export async function FeedCard() {
  const { data } = await supabaseAdmin()
    .from("app_config")
    .select("value")
    .eq("key", "feed_health")
    .maybeSingle();
  const h = (data?.value ?? null) as Health | null;
  if (!h?.checks?.length)
    return (
      <Card title="Radar and model feeds" meta="no check yet">
        <Note>
          The first check runs within a few minutes of the next scheduled job.
        </Note>
      </Card>
    );
  const down = h.checks.filter((c) => !c.ok);
  const strip = h.history.slice(-144);
  return (
    <Card
      title="Radar and model feeds"
      meta={`${down.length ? `${down.length} down` : "all answering"} · checked ${ago(h.at)}`}
    >
      <Rows>
        {[...h.checks]
          .sort((a, b) => Number(a.ok) - Number(b.ok))
          .map((c) => (
            <Row
              key={c.id}
              color={c.ok ? TONE.good : TONE.bad}
              name={c.label}
              detail={`${c.detail}${c.ok ? "" : ` · ${h.fails[c.id] ?? 1} checks in a row`} · ${c.ms} ms`}
            />
          ))}
      </Rows>
      <div
        role="img"
        aria-label="Feed checks over the last day: green is all fine, red is something down"
        style={{ display: "flex", gap: 1, marginTop: 12, height: 18 }}
      >
        {strip.map((e) => (
          <i
            key={e.at}
            title={`${new Date(e.at).toLocaleString()}${e.bad.length ? `: ${e.bad.join(", ")}` : ""}`}
            style={{
              flex: 1,
              borderRadius: 2,
              background: e.bad.length ? TONE.bad : TONE.good,
              opacity: e.bad.length ? 1 : 0.55,
            }}
          />
        ))}
      </div>
      <Note>
        When a source stays down for three checks in a row you get an email and
        a push. Radar and the model pages switch to backups and saved copies on
        their own.
      </Note>
    </Card>
  );
}
