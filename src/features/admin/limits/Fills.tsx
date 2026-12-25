import { amount, daily } from "./units";
import { CopyLine } from "./CopyLine";
import s from "./Limits.module.css";

type Item = { name: string; bytes: number; n?: number };
export type Space = {
  tables: Item[];
  files: Item[];
  people: number;
  maps: number;
  tidy: boolean;
};

const TABLE: Record<string, string> = {
  "storage.objects": "The list of stored files",
  "cron.job_run_details": "The scheduler's log",
  "public.engine_maps": "Weather Engine maps",
  "public.engine_checks": "Weather Engine checks",
  "public.chase_grades": "Chase forecast grades",
  "public.chase_days": "Chase outlooks",
  "public.history_days": "Tornado Archive days",
  "public.history_campaigns": "Tornado Archive stories",
  "public.archive_auto": "Tornado Archive write-ups",
  "public.model_scores": "Model scores",
  "public.forecast_scores": "Forecast Game scores",
  "public.forecast_picks": "Forecast Game picks",
  "public.sswxcon_snapshots": "SSWXCon history",
  "public.audit_log": "Audit log",
  "public.page_views": "Page visits",
  "public.notify_sent": "Alerts that went out",
  "public.member_badges": "Members' badges",
};
const FILES: Record<string, string> = {
  history: "Tornado Archive",
  "hq-shares": "Shared videos",
  ops: "The app's own data",
  news: "News pictures",
  sswx: "SSWX section",
  tv: "Weather Center TV",
  badges: "Badge pictures",
  outdoor: "Outdoor report photos",
  covers: "Cover pictures",
};
const plain = (x: string) => {
  const t = x.replace(/^\w+\./, "").replace(/[_-]+/g, " ");
  return t[0].toUpperCase() + t.slice(1);
};

const LINE =
  "select cron.schedule('cron-history-prune', '23 6 * * *', $$delete from cron.job_run_details where end_time < now() - interval '7 days'$$);";

/** What takes the room, biggest first, and the one tidy-up that is waiting. */
export function Fills({ space }: { space: Partial<Space> }) {
  const log = space.tables?.find((t) => t.name === "cron.job_run_details");
  const ref = process.env.NEXT_PUBLIC_SUPABASE_URL?.match(/\/\/(\w+)\./)?.[1];
  return (
    <>
      {log && !space.tidy && log.bytes > 3 * 1024 ** 2 && (
        <section className={s.tidy}>
          <b>One tidy-up is waiting</b>
          <p>
            The scheduler&apos;s log is {amount(log.bytes, "mb")} and nothing
            clears it. Paste this once and it keeps only the last week.
          </p>
          <code>{LINE}</code>
          <div>
            <CopyLine text={LINE} />
            <a
              href={`https://supabase.com/dashboard/project/${ref}/sql/new`}
              target="_blank"
              rel="noopener noreferrer"
            >
              Open the SQL editor
            </a>
          </div>
        </section>
      )}
      <section className={s.fill}>
        <Bars
          title="What takes the database"
          rows={space.tables ?? []}
          names={TABLE}
        />
        <Bars
          title="What takes the file space"
          rows={space.files ?? []}
          names={FILES}
        />
      </section>
      <p className={s.note}>
        Vercel numbers are counted by this app, so they leave out your other
        three, which share the same allowance.{" "}
        <a
          href="https://vercel.com/dashboard/usage"
          target="_blank"
          rel="noopener noreferrer"
        >
          Vercel&apos;s own page
        </a>{" "}
        has the exact totals, and the two it keeps to itself: builds a day and
        stored builds.
        {space.people !== undefined &&
          ` Supabase also allows 50,000 people a month; ${space.people.toLocaleString("en-US")} signed in this month.`}
      </p>
    </>
  );
}

function Bars({
  title,
  rows,
  names,
}: {
  title: string;
  rows: Item[];
  names: Record<string, string>;
}) {
  const top = Math.max(1, ...rows.map((r) => r.bytes));
  return (
    <div>
      <h2>{title}</h2>
      <ul>
        {rows.map((r) => (
          <li key={r.name}>
            {names[r.name] ?? plain(r.name)}
            <span>{r.bytes ? daily(r.bytes, "mb") : "0 MB"}</span>
            <i style={{ transform: `scaleX(${r.bytes / top})` }} aria-hidden />
          </li>
        ))}
      </ul>
    </div>
  );
}
