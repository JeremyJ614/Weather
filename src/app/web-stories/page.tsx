import type { Metadata } from "next";
import { PageHero } from "@/components/ui/PageHero";
import { seoMeta } from "@/lib/seo/copy";
import { allStories } from "@/lib/stories/build";
import { Stories } from "./Stories";
import s from "./Stories.module.css";

export const revalidate = 7200;
export const generateMetadata = (): Promise<Metadata> =>
  seoMeta(
    "/web-stories",
    "Web Stories",
    "Tap-through stories of America's most famous tornadoes and today's biggest storms.",
  );

/** Every Web Story (B8): today's big severe day when there is one, then the Tornado Archive. */
export default async function WebStories() {
  const list = await allStories();
  return (
    <main className="grid gap-4 pb-32">
      <PageHero
        eyebrow={["Stories", `${list.length} to tap through`]}
        title="Web Stories"
        subtitle="The biggest storms in a minute each: tracks, the story and the numbers. Tap a cover to start."
      />
      <Stories>
        {list.map((st) => (
          // An AMP page outside the app: a plain link, not client navigation.
          <a
            key={st.id}
            href={`/web-stories/${st.id}`}
            className={s.story}
            draggable={false}
          >
            {/* eslint-disable-next-line @next/next/no-img-element -- generated story poster */}
            <img
              src={st.poster.replace(/^https:\/\/[^/]+/, "")}
              alt=""
              width={320}
              height={427}
              loading="lazy"
              draggable={false}
            />
            <span>
              <b>{st.title}</b>
              <small>{st.description}</small>
            </span>
          </a>
        ))}
      </Stories>
    </main>
  );
}
