"use client";

import { useMemo, useRef } from "react";
import {
  BellRing,
  Droplet,
  Glasses,
  Leaf,
  type LucideIcon,
  MoonStar,
  Shirt,
  ShieldAlert,
  Snowflake,
  Sunrise,
  TriangleAlert,
  Umbrella,
  Wind,
} from "lucide-react";
import { aqiBand } from "@/lib/air/scales";
import { type Brief, timeIn } from "@/lib/brief/compose";
import { CAT_CODES, CAT_NAMES } from "@/lib/chase/score";
import { moonPosition, sunPosition } from "@/lib/sky/astro";
import { tvc } from "@/lib/tv/colors";
import { useColors, useFeed } from "../../core";
import { Empty, type Pl, useDone } from "../PlaceKit";
import { alpha, zonedMidnight } from "../video/clip";
import { drawSky, skyOf } from "../video/icons";
import { Layers, glow, sky, stars } from "./art";
import { view } from "./scenery";
import { Box, Stage, longDay, tone, useNow, useTitle } from "./Stage";
import s from "./Stage.module.css";
import d from "./FourWindows.module.css";

const HOUR = 3_600_000;
/** The hour each part of the day is seen at. */
const AT: Record<string, number> = {
  Morning: 8.6,
  Afternoon: 14.5,
  Evening: 18.6,
  Overnight: 26,
};

/** What today asks you to bring, the things that matter most first. */
function bring(b: Brief): { icon: LucideIcon; text: string; c: string }[] {
  const x = b.extra;
  const hi = b.today?.high ?? null;
  const lo = b.today?.low ?? null;
  const all = [b.today?.short, ...(x?.parts ?? []).map((p) => p.short)].join(
    " ",
  );
  const out: { icon: LucideIcon; text: string; c: string }[] = [];
  const severe = CAT_CODES.indexOf(b.spc ?? "") >= 2;
  if (b.alerts.length || severe || /thunder/i.test(all))
    out.push({ icon: BellRing, text: "Warnings turned on", c: "red" });
  if (/snow|sleet|ice|freezing/i.test(all))
    out.push({ icon: Snowflake, text: "Boots and a scraper", c: "ice" });
  else if (b.rain.peakPop >= 35)
    out.push({ icon: Umbrella, text: "Umbrella", c: "rain" });
  if (lo != null && lo <= 34)
    out.push({ icon: Shirt, text: "Warm coat", c: "ice" });
  else if (hi != null && lo != null && (lo <= 50 || hi - lo >= 24))
    out.push({ icon: Shirt, text: "Jacket for later", c: "ice" });
  if (hi != null && hi >= 88)
    out.push({ icon: Droplet, text: "Extra water", c: "rain" });
  if (b.aqi != null && b.aqi > 100)
    out.push({ icon: Leaf, text: "Easy on outdoor work", c: "air" });
  if (x && x.gust >= 25)
    out.push({ icon: Wind, text: "Tie down loose things", c: "wind" });
  if (/sunny|clear/i.test(b.today?.short ?? "") && b.rain.peakPop < 50)
    out.push({ icon: Glasses, text: "Sunglasses", c: "sun" });
  return out.slice(0, 4);
}

/**
 * Daily Brief, second design: the day through four windows. Morning, afternoon, evening and
 * overnight each look out on the same kind of town under the sky the forecast gives them, lit by
 * the real sun or moon of that hour. Over them the day in one number, under them what matters and
 * what to take along.
 */
export default function FourWindows({ pl }: { pl: Pl }) {
  const colors = useColors();
  const { data, failed } = useFeed<Brief>(
    `/api/brief?lat=${pl.lat}&lon=${pl.lon}`,
    600_000,
  );
  const now = useNow();
  const layers = useRef<Layers>(null);
  const parts = useMemo(() => {
    if (!data?.extra) return [];
    const t0 = zonedMidnight(data.date, data.timeZone) ?? 0;
    return data.extra.parts.slice(0, 4).map((q, i) => {
      const at = t0 + (AT[q.name] ?? (q.isDay ? 13 : 23)) * HOUR;
      const when = new Date(at);
      return {
        ...q,
        at,
        kind: skyOf(q.short, q.isDay),
        alt: sunPosition(when, pl.lat, pl.lon).altitude,
        moonAlt: moonPosition(when, pl.lat, pl.lon).altitude,
        seed: 3 + i * 4,
      };
    });
  }, [data, pl]);

  useDone(!!data || failed);
  useTitle(
    null,
    data && now
      ? `${data.place || pl.label} · ${longDay(now, data.timeZone)}`
      : null,
  );
  if (!data)
    return failed ? (
      <Empty
        title="The brief is unavailable"
        text="The forecast could not be read for this place just now."
      />
    ) : null;

  const tz = data.timeZone;
  const x = data.extra;
  const t = data.today;
  const c = {
    rain: tvc(colors, "tv:brief:rain"),
    hot: tvc(colors, "tv:brief:hot"),
    cold: tvc(colors, "tv:brief:cold"),
    wind: tvc(colors, "tv:brief:wind"),
    red: tvc(colors, "tv:soc:red"),
    sun: tvc(colors, "tv:astro:sun"),
    moon: tvc(colors, "tv:astro:moon"),
    alert: tvc(colors, "tv:alert"),
  };
  const aqi = data.aqi != null ? aqiBand(data.aqi) : null;
  const cat = Math.max(0, CAT_CODES.indexOf(data.spc ?? ""));
  const pack = bring(data);
  const packColor: Record<string, string> = {
    red: c.red,
    ice: c.cold,
    rain: c.rain,
    wind: c.wind,
    sun: c.sun,
    air: aqi?.color ?? c.wind,
  };
  const facts: [LucideIcon, string, string, string, string][] = [
    [
      Umbrella,
      "Rain",
      data.rain.startsAt
        ? timeIn(data.rain.startsAt, tz).replace(":00", "")
        : data.rain.peakPop >= 15
          ? `${data.rain.peakPop}%`
          : "Dry",
      data.rain.startsAt
        ? `Likely from then, ${data.rain.peakPop}% at most`
        : data.rain.peakPop >= 15
          ? "A low chance, next 24 hours"
          : "Nothing for 24 hours",
      c.rain,
    ],
    [
      ShieldAlert,
      "Severe risk",
      CAT_NAMES[cat],
      cat >= 2
        ? "Of 5 levels, level " + (cat - 1)
        : cat
          ? "Storms, none severe"
          : "Nothing from the SPC",
      c.red,
    ],
    ...(x
      ? ([
          [
            Wind,
            "Top wind",
            `${Math.round(x.gust)} mph`,
            x.gust >= 25 ? "Windy at times" : "Next 24 hours",
            c.wind,
          ],
        ] as [LucideIcon, string, string, string, string][])
      : []),
    ...(aqi
      ? ([[Leaf, "Air quality", String(data.aqi), aqi.label, aqi.color]] as [
          LucideIcon,
          string,
          string,
          string,
          string,
        ][])
      : []),
    ...(x
      ? ([
          [
            Sunrise,
            "Sun",
            x.sunrise ? timeIn(x.sunrise, tz) : "None",
            `Sets ${x.sunset ? timeIn(x.sunset, tz) : "not today"}`,
            c.sun,
          ],
          [MoonStar, "Moon", `${x.moon.pct}%`, x.moon.name, c.moon],
        ] as [LucideIcon, string, string, string, string][])
      : []),
  ];

  const draw: Parameters<typeof Stage>[0]["draw"] = (h, box) => {
    const L = (layers.current ??= new Layers());
    const { g, w, h: H, u, sec } = h;
    // Behind it all, the sky as it is this minute, dimmed.
    const alt = sunPosition(new Date(now ?? 0), pl.lat, pl.lon).altitude;
    const back = L.full(h, "back", String(Math.round(alt)), (q) => {
      sky(q, { x: 0, y: 0, w, h: H }, alt);
      const v = q.createLinearGradient(0, 0, 0, H);
      v.addColorStop(0, "rgba(4,7,16,0.42)");
      v.addColorStop(0.55, "rgba(4,7,16,0.66)");
      v.addColorStop(1, "rgba(3,5,12,0.94)");
      q.fillStyle = v;
      q.fillRect(0, 0, w, H);
    });
    g.drawImage(back, 0, 0, w, H);
    stars(h, { x: 0, y: 0, w, h: H }, alt < -4 ? 0.8 : 0, { n: 160, seed: 21 });
    parts.forEach((q, i) => {
      const b = box(`w${i}`);
      if (!b.w) return;
      const r = 24 * u;
      const lit = q.alt > 0 ? c.sun : c.moon;
      glow(g, b.x + b.w / 2, b.y + b.h / 2, b.w * 0.85, lit, 0.16, b.h / b.w);
      g.save();
      g.beginPath();
      g.roundRect(b.x, b.y, b.w, b.h, r);
      g.clip();
      view(h, L, `w${i}`, b, {
        kind: q.kind,
        alt: q.alt,
        moonAlt: q.moonAlt,
        at: q.at,
        pop: q.pop / 100,
        seed: q.seed,
        sun: c.sun,
        moon: c.moon,
        foot: 0.33,
        x: q.alt > 0 ? 0.62 + 0.06 * i : 0.32,
      });
      // Shade for the words, and light sliding over the glass.
      const v = g.createLinearGradient(0, b.y + b.h * 0.5, 0, b.y + b.h);
      v.addColorStop(0, "rgba(3,5,12,0)");
      v.addColorStop(1, "rgba(3,5,12,0.86)");
      g.fillStyle = v;
      g.fillRect(b.x, b.y + b.h * 0.5, b.w, b.h * 0.5);
      const top = g.createLinearGradient(0, b.y, 0, b.y + 84 * u);
      top.addColorStop(0, "rgba(3,5,12,0.55)");
      top.addColorStop(1, "rgba(3,5,12,0)");
      g.fillStyle = top;
      g.fillRect(b.x, b.y, b.w, 84 * u);
      const k = ((sec * 0.11 + i * 0.06) % 1) * (b.w * 2.4) - b.w * 0.7;
      const sh = g.createLinearGradient(
        b.x + k,
        0,
        b.x + k + b.w * 0.5,
        b.h * 0.3,
      );
      sh.addColorStop(0, "rgba(255,255,255,0)");
      sh.addColorStop(0.5, "rgba(255,255,255,0.1)");
      sh.addColorStop(1, "rgba(255,255,255,0)");
      g.fillStyle = sh;
      g.fillRect(b.x, b.y, b.w, b.h);
      g.restore();
      g.beginPath();
      g.roundRect(b.x, b.y, b.w, b.h, r);
      g.lineWidth = 2 * u;
      g.strokeStyle = alpha(lit, 0.55);
      g.stroke();
      // The moving symbol of the hour, beside its name.
      drawSky(g, q.kind, b.x + b.w - 44 * u, b.y + 42 * u, 62 * u, sec, {
        ink: "#ffffff",
        accent: c.sun,
        rain: c.rain,
        snow: "#ffffff",
        bolt: c.sun,
      });
    });
  };

  return (
    <Stage draw={draw} className={d.root}>
      <div className={d.hero} style={tone(c.hot)}>
        <span className={s.big}>
          {t?.high ?? t?.low ?? "–"}°
          {t?.high != null && t.low != null && (
            <em style={tone(c.cold)}>{t.low}°</em>
          )}
        </span>
        {t && <span className={`${s.line} ${d.sum}`}>{t.short}</span>}
        {data.alerts.length > 0 && (
          <span className={s.pill} style={tone(c.alert)}>
            <TriangleAlert aria-hidden /> {data.alerts[0].event}
            {data.alerts.length > 1 && ` +${data.alerts.length - 1}`}
          </span>
        )}
        {x && x.pops.length > 1 && (
          <div className={`${s.glass} ${d.hours}`} style={tone(c.rain)}>
            <div className={s.head}>Chance of rain</div>
            <div className={d.bars}>
              {x.pops.map((v, i) => (
                <i key={i} style={{ ["--h" as string]: `${v}%` }} />
              ))}
            </div>
            <div className={d.ticks}>
              {[0, 8, 16, 24].map((k) => (
                <span key={k}>
                  {k
                    ? new Date((now ?? 0) + k * HOUR).toLocaleTimeString(
                        "en-US",
                        { hour: "numeric", timeZone: tz },
                      )
                    : "Now"}
                </span>
              ))}
            </div>
          </div>
        )}
      </div>
      {pack.length > 0 && (
        <div className={d.pack}>
          <span className={s.kick}>Take with you</span>
          <div>
            {pack.map((q) => (
              <span
                key={q.text}
                className={s.pill}
                style={tone(packColor[q.c])}
              >
                <q.icon aria-hidden /> {q.text}
              </span>
            ))}
          </div>
        </div>
      )}
      <div className={d.wins}>
        {parts.map((q, i) => (
          <Box key={q.name} name={`w${i}`} className={d.win}>
            <b>{q.name}</b>
            <div>
              <strong>
                {q.hi}°<i>{q.lo}°</i>
              </strong>
              <span>{q.short}</span>
              <small style={tone(c.rain)}>
                <Droplet aria-hidden /> {q.pop}%
              </small>
            </div>
          </Box>
        ))}
      </div>
      <div className={d.facts}>
        {facts.map(([Icon, k, v, sub, col], i) => (
          <div
            key={k}
            className={`${s.glass} ${s.cell}`}
            style={tone(col, { animationDelay: `${0.2 + i * 0.07}s` })}
          >
            <small>
              <Icon aria-hidden /> {k}
            </small>
            <b>{v}</b>
            <em>{sub}</em>
          </div>
        ))}
      </div>
      {data.tomorrow && (
        <p className={`${s.note} ${d.next}`}>
          <b>Tomorrow</b> {data.tomorrow.short}, {data.tomorrow.high ?? "–"}°
          and {data.tomorrow.low ?? "–"}°
        </p>
      )}
    </Stage>
  );
}
