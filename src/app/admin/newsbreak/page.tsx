import type { Metadata } from "next";
import { requireAdmin } from "@/lib/auth/admin-guard";
import { NB_MIN_WORDS, newsbreakDrafts } from "@/lib/newsbreak/drafts";
import { Copy } from "./Copy";
import s from "./NewsBreak.module.css";

export const metadata: Metadata = {
  title: "NewsBreak posts · Admin · StormSync Media",
};
export const dynamic = "force-dynamic";

/**
 * NewsBreak Creator Program (post-launch A10, B9): how to apply, and today's ready-to-post
 * drafts (a storm-day explainer and town forecasts) built from live SPC and NWS data.
 */
export default async function NewsBreakAdmin() {
  await requireAdmin("news");
  const d = await newsbreakDrafts().catch(() => null);
  return (
    <div className={s.wrap}>
      <header>
        <h1>NewsBreak posts</h1>
        <p>
          NewsBreak is the largest local news app in the U.S. Approved
          contributors post local stories and, once eligible, get paid for them.
          Ours are storm-day explainers and town forecasts, written to
          NewsBreak&apos;s rules: {NB_MIN_WORDS} words or more, one credited
          picture, a plain headline and no links (StormSync Weather is named in
          words at the end instead).
        </p>
      </header>
      <section className={s.card}>
        <h2>Apply once</h2>
        <ol>
          <li>
            Open creators.newsbreak.com, tap Apply Now and sign up as a
            contributor under your own name (NewsBreak needs one person per
            account, located in the U.S.).
          </li>
          <li>
            Fill the profile: StormSync Weather as the name you write as, a
            photo, and local weather and severe storms as your topics.
          </li>
          <li>
            Post the day&apos;s drafts on storm days with the picture each one
            names; they change every 30 minutes with the outlook.
          </li>
          <li>
            When the Contributor Portal says you meet the minimums (a number of
            approved posts and followers it lists there), set up Tipalti in the
            portal and apply for monetization.
          </li>
        </ol>
      </section>
      <section className={s.card}>
        <h2>Today&apos;s drafts</h2>
        {!d && (
          <p className={s.muted}>
            The outlook isn&apos;t answering right now. Try again in a few
            minutes.
          </p>
        )}
        {d && !d.drafts.length && (
          <p className={s.muted}>
            No Slight risk or higher on today&apos;s SPC outlook, so
            there&apos;s nothing worth posting. Drafts appear here by themselves
            on storm days.
          </p>
        )}
        {d?.drafts.map((x) => (
          <article key={x.title} className={s.draft}>
            <small>
              {x.kind === "explainer"
                ? `Storm-day explainer · ${d.risk}`
                : `Town forecast · ${x.town}`}
            </small>
            <h3>{x.title}</h3>
            <p>{x.body}</p>
            <small>
              {x.words} words
              {x.words < NB_MIN_WORDS
                ? `: add ${NB_MIN_WORDS - x.words} more before posting`
                : ""}{" "}
              · {x.image}
            </small>
            <Copy text={`${x.title}\n\n${x.body}`} />
          </article>
        ))}
      </section>
    </div>
  );
}
