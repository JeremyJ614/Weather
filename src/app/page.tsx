import { SswxNetwork } from "@/components/SswxNetwork";
import { HomeTop } from "@/features/answer/HomeTop";
import { WeatherClock } from "@/features/home/WeatherClock";
import { Panorama } from "@/features/map/Panorama";
import { TvPlayer } from "@/features/tv/TvPlayer";
import { HOME_WORDS } from "@/lib/tv/settings";
import { getTvSettings } from "@/lib/tv/settings-server";
import { ModuleOff } from "@/components/ops/ModuleOff";
import { getSiteDefaults } from "@/lib/settings";
import { WeatherNews } from "@/features/news/WeatherNews";
import { HomeTabs } from "@/features/news/HomeTabs";
import { SswxNews } from "@/features/news/SswxNews";
import { AppUpdates } from "@/features/news/AppUpdates";
import { coverUrl, excerpt, getPublishedPosts } from "@/lib/news/posts";
import { pageMeta, SITE } from "@/lib/seo/site";

export const metadata = {
  ...pageMeta("/", SITE.name, SITE.description),
  title: {
    absolute: `${SITE.name}: live radar, SPC outlooks and storm chasing`,
  },
};

export default async function Home() {
  const [{ disabled }, posts, tv] = await Promise.all([
    getSiteDefaults(),
    getPublishedPosts(),
    getTvSettings(),
  ]);
  const cards = posts.map((p) => ({
    id: p.id,
    title: p.title,
    cover: coverUrl(p.cover_path),
    publish_at: p.publish_at,
    excerpt: excerpt(p.body, 140, Boolean(p.rich)),
  }));
  return (
    <main className="mx-auto grid max-w-5xl gap-5 px-4 pt-2 pb-28">
      <h1 className="sr-only">
        {SITE.name}: live radar, SPC outlooks, warnings and storm chasing
      </h1>
      {!disabled.includes("weather") && (
        <>
          <HomeTop words={tv.homeWords ?? HOME_WORDS.normal} />
          <WeatherClock />
        </>
      )}
      <div className="mx-auto grid w-full max-w-xl gap-5">
        {tv.homeTv === false ? (
          tv.homePano !== false && <Panorama />
        ) : tv.homePano === false ? (
          <TvPlayer settings={tv} mode="embed" />
        ) : (
          <HomeTabs
            label="Weather Center"
            tabs={[
              {
                id: "tv",
                label: "Weather Center TV",
                panel: <TvPlayer settings={tv} mode="embed" />,
              },
              { id: "panorama", label: "Panorama", panel: <Panorama /> },
            ]}
          />
        )}
        <HomeTabs
          label="News"
          tabs={[
            {
              id: "weather-news",
              label: "Weather News",
              panel: disabled.includes("weather-news") ? (
                <ModuleOff label="Weather News" />
              ) : (
                <WeatherNews />
              ),
            },
            {
              id: "sswx-news",
              label: "SSWX News",
              panel: disabled.includes("news") ? (
                <ModuleOff label="SSWX News" />
              ) : (
                <SswxNews posts={cards} />
              ),
            },
            {
              id: "app-updates",
              label: "App Updates",
              panel: <AppUpdates />,
            },
          ]}
        />
      </div>
      <SswxNetwork />
    </main>
  );
}
