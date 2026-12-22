"use client";

import { useEffect, useMemo, useState } from "react";
import { MoonSphere } from "@/components/sky/MoonSphere";
import { useWeather } from "@/features/weather/useWeather";
import { lastMonth } from "@/lib/air/acis";
import type { AirReport } from "@/lib/air/air";
import {
  mosquitoBand,
  mosquitoHours,
  mosquitoSeason,
  type MosquitoDay,
} from "@/lib/air/mosquito";
import { AQI_BANDS, DISPERSAL_BANDS, aqiBand } from "@/lib/air/scales";
import type { Brief } from "@/lib/brief/compose";
import { timeIn } from "@/lib/brief/compose";
import {
  moonIllumination,
  moonPhases,
  moonPosition,
  nextMoonEvent,
  nightWindow,
  seasonEvents,
  sunTimes,
} from "@/lib/sky/astro";
import { planetsTonight } from "@/lib/sky/planets";
import { nextShowers } from "@/lib/sky/showers";
import { tvc } from "@/lib/tv/colors";
import { useColors, useFeed, useScene } from "../core";
import b from "./Boards.module.css";
import FourWindows from "./looks/FourWindows";
import {
  Bars,
  Board,
  Chart,
  Empty,
  Mini,
  Panel,
  Ring,
  Where,
  css,
  usePlace,
  useDone,
  type Pl,
} from "./PlaceKit";
import p from "./Place.module.css";

/**
 * The place screens of Jay's Social Corner, one component, four modes (`opt.mode`): the daily
 * brief, air and pollen, the mosquito index and astronomy. The place is `o.lat`, `o.lon` and
 * `o.name` from the Social Corner, else the place saved on this device, else Kansas City. Two
 * designs each (`opt.look`).
 */
type Mode = "brief" | "air" | "mosquito" | "astro";

/* ------------------------------ Daily brief ------------------------------ */
function BriefScreen(o: { pl: Pl; look: string }) {
  return o.look === "windows" ? <FourWindows pl={o.pl} /> : <Cards {...o} />;
}

function Cards({ pl, look }: { pl: Pl; look: string }) {
  const colors = useColors();
  const { data, failed } = useFeed<Brief>(
    `/api/brief?lat=${pl.lat}&lon=${pl.lon}`,
    600_000,
  );
  useDone(!!data || failed);
  if (!data)
    return failed ? (
      <Empty
        title="The brief is unavailable"
        text="The forecast could not be read for this place just now."
      />
    ) : null;
  const rain = tvc(colors, "tv:brief:rain");
  const hot = tvc(colors, "tv:brief:hot");
  const cold = tvc(colors, "tv:brief:cold");
  const wind = tvc(colors, "tv:brief:wind");
  const t = data.today;
  const x = data.extra;
  const alert = data.alerts[0];
  const aqi = data.aqi != null ? aqiBand(data.aqi) : null;
  const rainText = data.rain.startsAt
    ? `From about ${timeIn(data.rain.startsAt, data.timeZone)}`
    : data.rain.peakPop
      ? "Low chances"
      : "None expected";
  const items = [
    {
      k: "Rain, next 24 h",
      v: `${data.rain.peakPop}%`,
      sub: rainText,
      c: rain,
    },
    {
      k: "Severe risk",
      v: data.spc ?? "None",
      sub: "SPC outlook today",
      c: tvc(colors, "tv:soc:red"),
    },
    ...(aqi
      ? [
          {
            k: "Air quality",
            v: String(data.aqi),
            sub: aqi.label,
            c: aqi.color,
          },
        ]
      : []),
    ...(x
      ? [
          {
            k: "Sunrise / sunset",
            v: `${x.sunrise ? timeIn(x.sunrise, data.timeZone) : "–"}`,
            sub: `Sunset ${x.sunset ? timeIn(x.sunset, data.timeZone) : "–"}`,
            c: tvc(colors, "tv:astro:sun"),
          },
          {
            k: "Top wind",
            v: `${Math.round(x.gust)} mph`,
            sub: "Next 24 hours",
            c: wind,
          },
          {
            k: "Moon",
            v: `${x.moon.pct}%`,
            sub: x.moon.name,
            c: tvc(colors, "tv:astro:moon"),
          },
        ]
      : []),
  ];
  const pops = x?.pops ?? [];
  const dry = pops.length > 0 && Math.max(...pops) < 5;
  const rainChart = pops.length > 0 && (
    <Panel head="Chance of rain, hour by hour">
      {dry ? (
        <p className={p.note}>No rain expected in the next 24 hours.</p>
      ) : (
        <Chart
          cols={pops.map((v, i) => ({
            h: v / 100,
            color: rain,
            label: i % 4 === 0 ? String(i === 0 ? "now" : `+${i}`) : "",
          }))}
        />
      )}
    </Panel>
  );
  const parts = x?.parts.length ? (
    <div className={p.parts}>
      {x.parts.map((q, i) => (
        <div key={q.name} style={{ animationDelay: `${0.1 + i * 0.08}s` }}>
          <small>{q.name}</small>
          <b>
            {q.hi}°<i> /{q.lo}°</i>
          </b>
          <span>{q.short}</span>
          <div
            className={p.pop}
            style={css(rain, { ["--w" as string]: `${q.pop}%` })}
          >
            <i />
          </div>
        </div>
      ))}
    </div>
  ) : null;
  const alertBar = alert && (
    <div className={p.alert} style={css(tvc(colors, "tv:alert"))}>
      <b>Active</b>
      {data.alerts.map((a) => a.event).join(" · ")}
    </div>
  );
  const hero = t && (
    <div className={p.hero} style={css(hot)}>
      <small>
        {t.name} · {data.date}
      </small>
      <strong>
        {t.high ?? t.low ?? "–"}°
        {t.high != null && t.low != null && (
          <i style={{ color: cold }}> / {t.low}°</i>
        )}
      </strong>
      <span>{t.short}</span>
      <p>{t.detail}</p>
    </div>
  );
  if (look === "story")
    return (
      <Board>
        <Where label={data.place} />
        {alertBar}
        {hero}
        <Panel head="Your day, in a line each">
          <div className={b.rows}>
            {(
              [
                ["Rain", rainText, `${data.rain.peakPop}%`, rain],
                [
                  "Severe weather",
                  data.spc ? `SPC risk ${data.spc}` : "No risk from SPC today",
                  data.spc ?? "None",
                  tvc(colors, "tv:soc:red"),
                ],
                ...(aqi
                  ? [["Air", aqi.label, String(data.aqi), aqi.color]]
                  : []),
                ...(data.tomorrow
                  ? [
                      [
                        "Tomorrow",
                        data.tomorrow.short,
                        `${data.tomorrow.high ?? "–"}° / ${data.tomorrow.low ?? "–"}°`,
                        hot,
                      ],
                    ]
                  : []),
              ] as [string, string, string, string][]
            ).map(([k, v, n, c], i) => (
              <div
                key={k}
                className={b.row}
                style={css(c, { animationDelay: `${0.2 + i * 0.1}s` })}
              >
                <i>{String(i + 1).padStart(2, "0")}</i>
                <div>
                  <b>{k}</b>
                  <small>{v}</small>
                </div>
                <em>{n}</em>
              </div>
            ))}
          </div>
        </Panel>
        {rainChart}
      </Board>
    );
  return (
    <Board>
      <Where label={data.place} />
      {alertBar}
      <div className={p.cols}>
        <div className={p.stack}>
          {hero}
          {rainChart}
        </div>
        <div className={p.stack}>
          {parts}
          <Mini items={items} />
        </div>
      </div>
    </Board>
  );
}

/* ----------------------------- Air and pollen ----------------------------- */
const POLLEN_WORDS = [
  "None",
  "Very low",
  "Low",
  "Moderate",
  "High",
  "Very high",
];

function AirScreen({ pl, look }: { pl: Pl; look: string }) {
  const colors = useColors();
  const { data, failed } = useFeed<AirReport>(
    `/api/air?lat=${pl.lat}&lon=${pl.lon}`,
    1_200_000,
  );
  useDone(!!data || failed);
  if (!data)
    return failed ? (
      <Empty
        title="Air quality is unavailable"
        text="The air and pollen reports could not be read for this place just now."
      />
    ) : null;
  const pc = (i: number) =>
    tvc(colors, `tv:pollen:${Math.max(0, Math.min(5, i))}`);
  const aqi = data.aqi;
  const band = aqi?.now != null ? aqiBand(aqi.now) : null;
  const dayName = (d: string) =>
    new Date(`${d}T12:00:00`).toLocaleDateString("en-US", { weekday: "short" });

  if (look === "pollen") {
    const pol = data.pollen;
    if (!pol)
      return (
        <Empty
          title="No pollen report here"
          text="Pollen counts are not published for this place."
        />
      );
    if (pol.kind === "dispersal") {
      const top = pol.peak;
      const hours = pol.hours.slice(0, 36);
      return (
        <Board>
          <Where label={pl.label} />
          <div className={p.cols}>
            <div className={p.stack}>
              {top && (
                <Ring
                  pct={top.score / 100}
                  color={pc(Math.round(top.score / 20))}
                  big={top.score}
                  small={`${top.band} dispersal`}
                  sub="Peak, next 36 hours"
                />
              )}
            </div>
            <div className={p.stack}>
              <Panel head="Pollen on the wind, hour by hour">
                <Chart
                  tall
                  cols={hours.map((h, i) => ({
                    h: h.score / 100,
                    color: pc(
                      DISPERSAL_BANDS.findIndex((x) => x.label === h.band) + 1,
                    ),
                    label:
                      i % 6 === 0
                        ? new Date(h.at).toLocaleTimeString("en-US", {
                            hour: "numeric",
                            timeZone: pol.timeZone,
                          })
                        : "",
                  }))}
                />
              </Panel>
              <p className={p.note}>
                Wind and weather decide how far pollen travels; this is a
                dispersal score, not a count.
              </p>
            </div>
          </div>
        </Board>
      );
    }
    const today = pol.days[0];
    const types = today?.types ?? [];
    const top = types.reduce<(typeof types)[number] | null>(
      (a, t) => (!a || t.index > a.index ? t : a),
      null,
    );
    return (
      <Board>
        <Where label={pl.label} />
        <div className={p.cols}>
          <div className={p.stack}>
            {top && (
              <Ring
                pct={top.index / 5}
                color={pc(top.index)}
                big={top.index}
                small={`${top.label} · ${POLLEN_WORDS[top.index] ?? top.category}`}
                sub="Highest pollen today, 0 to 5"
              />
            )}
            <Mini
              items={types.map((t) => ({
                k: t.label,
                v: String(t.index),
                sub: POLLEN_WORDS[t.index] ?? t.category,
                c: pc(t.index),
              }))}
            />
          </div>
          <div className={p.stack}>
            <Panel head="The next days, by type">
              <div className={b.rows}>
                {types.map((t, ti) => (
                  <div
                    key={t.code}
                    className={p.bar}
                    style={{
                      gridTemplateColumns: `calc(var(--u) * 150) minmax(0, 1fr)`,
                    }}
                  >
                    <span>{t.label}</span>
                    <Chart
                      cols={pol.days.slice(0, 5).map((d) => {
                        const v = d.types[ti]?.index ?? 0;
                        return {
                          h: v / 5,
                          color: pc(v),
                          label: dayName(d.date),
                        };
                      })}
                    />
                  </div>
                ))}
              </div>
            </Panel>
            {pol.plants.filter((x) => (x.index ?? 0) > 0).length > 0 && (
              <Panel head="Plants in bloom">
                <Bars
                  rows={pol.plants
                    .filter((x) => (x.index ?? 0) > 0)
                    .sort((a, c) => (c.index ?? 0) - (a.index ?? 0))
                    .slice(0, 4)
                    .map((x) => ({
                      label: x.label,
                      pct: (x.index ?? 0) / 5,
                      value: String(x.index),
                      color: pc(x.index ?? 0),
                    }))}
                />
              </Panel>
            )}
          </div>
        </div>
      </Board>
    );
  }

  if (!aqi || !band)
    return (
      <Empty
        title="No air quality reading"
        text="No monitor or model reading is available for this place."
      />
    );
  const pollutants = aqi.pollutants.filter((x) => x.value != null).slice(0, 6);
  return (
    <Board>
      <Where label={pl.label} />
      <div className={p.cols}>
        <div className={p.stack}>
          <Ring
            pct={Math.min(300, aqi.now ?? 0) / 300}
            color={band.color}
            big={aqi.now ?? "–"}
            small={band.label}
            sub="Air Quality Index"
          />
          <p className={p.note} style={{ textAlign: "center" }}>
            {band.advice} Source: {aqi.source}.
          </p>
        </div>
        <div className={p.stack}>
          <Panel head="What is in the air">
            <Bars
              rows={pollutants.map((x) => ({
                label: x.label,
                pct: Math.min(1, (x.aqi ?? 0) / 150),
                value: `${Math.round((x.value ?? 0) * 10) / 10}`,
                color: x.aqi != null ? aqiBand(x.aqi).color : band.color,
              }))}
            />
          </Panel>
          <Panel head="The days ahead">
            <Chart
              cols={aqi.days.slice(0, 6).map((d) => ({
                h: Math.min(300, d.aqi) / 150,
                color: aqiBand(d.aqi).color,
                label: dayName(d.date),
              }))}
            />
          </Panel>
          <div className={p.mini}>
            {AQI_BANDS.slice(0, 5).map((x) => (
              <div key={x.label} style={css(x.color)}>
                <small>{x.max === Infinity ? "301+" : `≤ ${x.max}`}</small>
                <em>{x.label}</em>
              </div>
            ))}
          </div>
        </div>
      </div>
    </Board>
  );
}

/* -------------------------------- Mosquito -------------------------------- */
function MosquitoScreen({ pl, look }: { pl: Pl; look: string }) {
  const place = useMemo(() => ({ lat: pl.lat, lon: pl.lon }), [pl.lat, pl.lon]);
  const w = useWeather(place);
  const [hist, setHist] = useState<{ key: string; days: MosquitoDay[] } | null>(
    null,
  );
  const key = `${pl.lat},${pl.lon}`;
  useEffect(() => {
    let live = true;
    lastMonth(pl.lat, pl.lon)
      .catch(() => [] as MosquitoDay[])
      .then((days) => live && setHist({ key, days }));
    return () => {
      live = false;
    };
  }, [pl.lat, pl.lon, key]);
  const ok = !!w.data && hist?.key === key;
  useDone(ok || !!w.error);
  const calc = useMemo(() => {
    if (!w.data || hist?.key !== key || !w.data.hourly[0]) return null;
    const season = mosquitoSeason(
      hist.days,
      pl.lat,
      new Date(w.data.hourly[0].start),
      w.data.hourly,
    );
    return {
      season,
      hours: mosquitoHours(
        w.data.hourly.slice(0, 48),
        w.data.place.timeZone,
        season.factor,
      ),
      tz: w.data.place.timeZone,
      pop: w.data.hourly[0].pop ?? 0,
    };
  }, [w.data, hist, key, pl.lat]);
  if (!calc)
    return w.error ? (
      <Empty
        title="The mosquito index is unavailable"
        text="The forecast could not be read for this place just now."
      />
    ) : null;
  const { season, hours, tz } = calc;
  const now = hours[0];
  const band = mosquitoBand(now.score);
  const drivers = [
    { label: "Warmth", v: now.parts.temp, max: 40, read: `${now.tempF}°F` },
    { label: "Humidity", v: now.parts.humidity, max: 30, read: `${now.rh}%` },
    {
      label: "Rain & water",
      v: now.parts.water,
      max: 20,
      read: `${calc.pop}%`,
    },
    {
      label: "Calm air",
      v: Math.max(0, now.parts.wind),
      max: 10,
      read: `${now.wind} mph`,
    },
  ];
  const hr = (h: number) =>
    h === 0 ? "12a" : h === 12 ? "12p" : h > 12 ? `${h - 12}p` : `${h}a`;
  const ring = (
    <Ring
      pct={now.score / 100}
      color={band.color}
      big={now.score}
      small={band.label}
      sub="Index, 0 to 100"
    />
  );
  const tag = (
    <p className={p.note} style={{ textAlign: "center" }}>
      {band.advice} {season.label}
      {season.factor < 1 && now.raw > now.score
        ? ` · ${now.raw} from the weather alone`
        : ""}
    </p>
  );
  if (look === "hours") {
    const all = hours.slice(0, 48);
    const best = all.reduce((a, c) => (c.score < a.score ? c : a));
    const worst = all.reduce((a, c) => (c.score > a.score ? c : a));
    const at = (iso: string) =>
      new Date(iso).toLocaleTimeString("en-US", {
        hour: "numeric",
        timeZone: tz,
      });
    return (
      <Board>
        <Where label={pl.label} />
        <div className={p.cols}>
          <div className={p.stack}>
            {ring}
            {tag}
          </div>
          <div className={p.stack}>
            <Panel head="Next 48 hours">
              <Chart
                tall
                cols={all.map((h, i) => ({
                  h: h.score / 100,
                  color: mosquitoBand(h.score).color,
                  label: i % 6 === 0 ? hr(h.hour) : "",
                }))}
              />
            </Panel>
            <Mini
              items={[
                {
                  k: "Worst",
                  v: at(worst.at),
                  sub: `Index ${worst.score}`,
                  c: mosquitoBand(worst.score).color,
                },
                {
                  k: "Best",
                  v: at(best.at),
                  sub: `Index ${best.score}`,
                  c: mosquitoBand(best.score).color,
                },
                {
                  k: "Right now",
                  v: `${now.tempF}°F`,
                  sub: `${now.rh}% humidity`,
                  c: band.color,
                },
              ]}
            />
          </div>
        </div>
      </Board>
    );
  }
  const spokes = hours.slice(0, 24);
  const peak = spokes.reduce((a, c) => (c.score > a.score ? c : a));
  return (
    <Board>
      <Where label={pl.label} />
      <div className={p.cols}>
        <div className={p.stack}>
          {ring}
          {tag}
        </div>
        <div className={p.stack}>
          <Panel head="What drives it">
            <Bars
              rows={drivers.map((d) => ({
                label: d.label,
                pct: d.v / d.max,
                value: d.read,
                color: band.color,
              }))}
            />
          </Panel>
          <Panel head={`When they bite · peak ${hr(peak.hour)}`}>
            <svg
              viewBox="0 0 240 240"
              className={p.dial}
              role="img"
              aria-label="Mosquito activity by hour"
            >
              {spokes.map((h, i) => {
                const len = 8 + (h.score / 100) * 62;
                return (
                  <g key={h.at} transform={`rotate(${h.hour * 15} 120 120)`}>
                    <rect
                      x="116"
                      y={120 - 42 - len}
                      width="8"
                      height={len}
                      rx="4"
                      fill={mosquitoBand(h.score).color}
                      opacity={i === 0 ? 1 : 0.9}
                    />
                  </g>
                );
              })}
              {[0, 6, 12, 18].map((h) => {
                const a = (h * 15 - 90) * (Math.PI / 180);
                return (
                  <text
                    key={h}
                    x={120 + Math.cos(a) * 112}
                    y={124 + Math.sin(a) * 112}
                    textAnchor="middle"
                    fill="currentColor"
                    opacity="0.6"
                    fontSize="11"
                  >
                    {hr(h)}
                  </text>
                );
              })}
            </svg>
          </Panel>
        </div>
      </div>
    </Board>
  );
}

/* -------------------------------- Astronomy -------------------------------- */
function AstroScreen({ pl, look }: { pl: Pl; look: string }) {
  const colors = useColors();
  const place = useMemo(() => ({ lat: pl.lat, lon: pl.lon }), [pl.lat, pl.lon]);
  const w = useWeather(place);
  const tz = w.data?.place.timeZone;
  const [now, setNow] = useState<Date | null>(null);
  useEffect(() => {
    const tick = () => setNow(new Date());
    tick();
    const i = setInterval(tick, 60_000);
    return () => clearInterval(i);
  }, []);
  const [drawn, setDrawn] = useState(false);
  useDone(!!now && drawn && (!!tz || !!w.error));
  const tm = (d: Date | null | undefined) =>
    d
      ? d.toLocaleTimeString("en-US", {
          hour: "numeric",
          minute: "2-digit",
          timeZone: tz,
        })
      : "–";
  const dt = (d: Date) =>
    d.toLocaleDateString("en-US", {
      weekday: "short",
      month: "short",
      day: "numeric",
      timeZone: tz,
    });
  const sky = useMemo(() => {
    if (!now) return null;
    const ill = moonIllumination(now);
    const pos = moonPosition(now, pl.lat, pl.lon);
    const night = nightWindow(pl.lat, pl.lon, now);
    return {
      ill,
      pos,
      rise: nextMoonEvent("rise", pl.lat, pl.lon, now),
      set: nextMoonEvent("set", pl.lat, pl.lon, now),
      night,
      planets: planetsTonight(pl.lat, pl.lon, night.start, night.end, now),
      sun: sunTimes(now, pl.lat, pl.lon),
      phases: moonPhases(now, 4),
      showers: nextShowers(now, 3),
      season: [
        ...seasonEvents(now.getFullYear()),
        ...seasonEvents(now.getFullYear() + 1),
      ]
        .filter((e) => e.at.getTime() > now.getTime())
        .slice(0, 2),
    };
  }, [now, pl.lat, pl.lon]);
  if (!sky) return null;
  const moonC = tvc(colors, "tv:astro:moon");
  const sunC = tvc(colors, "tv:astro:sun");
  const darkC = tvc(colors, "tv:astro:dark");
  const meteor = tvc(colors, "tv:w:meteor");
  const seasonC = tvc(colors, "tv:w:season");
  const { ill, pos } = sky;
  const moon = (
    <div className={p.moon} style={css(moonC)}>
      <div className={p.globe}>
        <MoonSphere
          hd
          at={now!}
          illum={ill.fraction}
          waxing={ill.waxing}
          size={360}
          label={`${ill.name}, ${Math.round(ill.fraction * 100)}% lit`}
          onDrawn={() => setDrawn(true)}
        />
      </div>
      <div className={p.facts}>
        <small>The moon now</small>
        <h3>{ill.name}</h3>
        <p>
          {Math.round(ill.fraction * 100)}% lit · day {Math.floor(ill.age)} of
          29.5
        </p>
        <p>
          {pos.altitude > 0
            ? `Up now, ${Math.round(pos.altitude)}° high`
            : "Below the horizon"}
          {" · "}rises {tm(sky.rise)}, sets {tm(sky.set)}
        </p>
      </div>
    </div>
  );
  if (look === "calendar")
    return (
      <Board>
        <Where label={pl.label} />
        <div className={p.cols}>
          <div className={p.stack}>
            <Panel head="Moon phases">
              <div className={b.rows}>
                {sky.phases.map((e, i) => (
                  <div
                    key={e.name}
                    className={b.row}
                    style={css(moonC, { animationDelay: `${0.2 + i * 0.1}s` })}
                  >
                    <i>{String(i + 1).padStart(2, "0")}</i>
                    <div>
                      <b>{e.name}</b>
                      <small>{dt(e.at)}</small>
                    </div>
                    <em>{tm(e.at)}</em>
                  </div>
                ))}
              </div>
            </Panel>
            <Panel head="Seasons">
              <div className={b.rows}>
                {sky.season.map((e) => (
                  <div
                    key={e.name + e.at.toISOString()}
                    className={b.row}
                    style={css(seasonC)}
                  >
                    <i>◐</i>
                    <div>
                      <b>{e.name}</b>
                      <small>{dt(e.at)}</small>
                    </div>
                    <em>{tm(e.at)}</em>
                  </div>
                ))}
              </div>
            </Panel>
          </div>
          <div className={p.stack}>
            <Panel head="Meteor showers">
              <div className={b.rows}>
                {sky.showers.map((s, i) => (
                  <div
                    key={s.name}
                    className={b.row}
                    style={css(meteor, { animationDelay: `${0.2 + i * 0.1}s` })}
                  >
                    <i>✦</i>
                    <div>
                      <b>{s.name}</b>
                      <small>
                        Around {dt(s.at)} · from {s.radiant}
                      </small>
                    </div>
                    <em>{s.zhr}/h</em>
                  </div>
                ))}
              </div>
            </Panel>
            {moon}
          </div>
        </div>
      </Board>
    );
  return (
    <Board>
      <Where label={pl.label} />
      <div className={p.cols}>
        <div className={p.stack}>
          {moon}
          <Mini
            items={[
              { k: "Sunrise", v: tm(sky.sun.sunrise), c: sunC },
              { k: "Sunset", v: tm(sky.sun.sunset), c: sunC },
              {
                k: "Dark sky",
                v: tm(sky.night.darkStart),
                sub: sky.night.darkEnd
                  ? `until ${tm(sky.night.darkEnd)}`
                  : "No full darkness",
                c: darkC,
              },
            ]}
          />
        </div>
        <div className={p.stack}>
          <Panel head="Planets tonight">
            <div className={b.rows}>
              {sky.planets.slice(0, 5).map((q, i) => (
                <div
                  key={q.name}
                  className={b.row}
                  style={{
                    ...css(q.color),
                    gridTemplateColumns:
                      "calc(var(--u) * 54) minmax(0, 1fr) auto",
                    animationDelay: `${0.2 + i * 0.1}s`,
                  }}
                >
                  <span className={p.sym}>{q.symbol}</span>
                  <div>
                    <b>{q.name}</b>
                    <small>
                      {q.upTonight
                        ? `Best at ${tm(q.peakAt)} · ${q.peakCompass}`
                        : "Not up tonight"}
                    </small>
                  </div>
                  <em>
                    {q.upTonight ? `${Math.round(q.peakAltitude)}°` : "–"}
                  </em>
                </div>
              ))}
            </div>
          </Panel>
          <p className={p.note}>
            Computed for {pl.label}: sun and moon from USNO algorithms, planets
            from JPL elements.
          </p>
        </div>
      </div>
    </Board>
  );
}

export default function Place() {
  const ctx = useScene();
  const pl = usePlace();
  const mode = String(ctx.opt.mode ?? "brief") as Mode;
  const look = String(ctx.opt.look ?? "");
  if (mode === "air") return <AirScreen pl={pl} look={look || "air"} />;
  if (mode === "mosquito")
    return <MosquitoScreen pl={pl} look={look || "dial"} />;
  if (mode === "astro") return <AstroScreen pl={pl} look={look || "tonight"} />;
  return <BriefScreen pl={pl} look={look || "cards"} />;
}
