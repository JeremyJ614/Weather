"use client";

import { RefreshCw } from "lucide-react";
import { Chip } from "@/components/ui/Chip";
import { PlaceSearch } from "@/features/location/PlaceSearch";
import { usePlaces } from "@/features/location/usePlaces";
import type { Colors } from "@/lib/colors/pick";
import { lookOf, LOOKS } from "@/lib/newsroom/looks";
import { SHAPES, type Shape, type Show } from "@/lib/newsroom/show";
import type { Engine } from "./engine";
import { change } from "./store";
import s from "./Newsroom.module.css";

/** Who, where, and how it looks. */
export function Setup({
  show,
  engine,
  colors,
}: {
  show: Show;
  engine: Engine | null;
  colors: Colors | undefined;
}) {
  const { places, active } = usePlaces();
  return (
    <div className={s.setup}>
      <section>
        <h2>Where the forecast is for</h2>
        <div className={s.chips}>
          {active && (
            <Chip
              type="button"
              pressed={!show.place}
              onClick={() => change({ place: null })}
            >
              My place now ({active.label.split(",")[0]})
            </Chip>
          )}
          {places.list
            .filter((p) => p.id !== active?.id)
            .map((p) => (
              <Chip
                key={p.id}
                type="button"
                pressed={show.place?.lat === p.lat && show.place.lon === p.lon}
                onClick={() =>
                  change({ place: { label: p.label, lat: p.lat, lon: p.lon } })
                }
              >
                {p.label}
              </Chip>
            ))}
          {show.place &&
            !places.list.some(
              (p) => p.lat === show.place!.lat && p.lon === show.place!.lon,
            ) && (
              <Chip type="button" pressed>
                {show.place.label}
              </Chip>
            )}
        </div>
        <PlaceSearch
          placeholder="Any city, state or ZIP"
          onPick={(p) =>
            change({ place: { label: p.label, lat: p.lat, lon: p.lon } })
          }
        />
      </section>
      <section>
        <h2>On the graphics</h2>
        {(
          [
            ["who", "Your name", "Said in the opening, and shown on it", 40],
            [
              "role",
              "Under your name",
              "Meteorologist, storm chaser… Shown when you're on camera",
              40,
            ],
            [
              "name",
              "Name of the show",
              "Shown on the opening. Empty uses the town",
              40,
            ],
            ["site", "Web address", "Shown on the closing board", 60],
          ] as const
        ).map(([id, label, hint, most]) => (
          <label key={id} className={s.field}>
            <span>{label}</span>
            <input
              className={s.input}
              value={show[id]}
              maxLength={most}
              placeholder={hint}
              onChange={(e) => change({ [id]: e.target.value })}
            />
          </label>
        ))}
      </section>
      <section>
        <h2>Look</h2>
        <div className={s.looks} role="radiogroup" aria-label="Look">
          {LOOKS.map((l) => {
            const c = lookOf(l.id, colors);
            return (
              <button
                key={l.id}
                type="button"
                role="radio"
                aria-checked={show.look === l.id}
                onClick={() => change({ look: l.id })}
              >
                <i
                  aria-hidden
                  style={{
                    background: `linear-gradient(120deg, ${c.land[0]}, ${c.land[2]} 38%, ${c.land[3]} 62%, ${c.land[5]})`,
                    color: c.ink,
                  }}
                >
                  <b>72°</b>
                  <u style={{ background: c.accent }} />
                </i>
                <b>{l.name}</b>
                <span>{l.note}</span>
              </button>
            );
          })}
        </div>
      </section>
      <section>
        <h2>Shape</h2>
        <div className={s.shapes} role="radiogroup" aria-label="Shape">
          {(Object.keys(SHAPES) as Shape[]).map((id) => (
            <button
              key={id}
              type="button"
              role="radio"
              aria-checked={show.shape === id}
              onClick={() => change({ shape: id })}
            >
              <i
                aria-hidden
                style={{ aspectRatio: `${SHAPES[id].w} / ${SHAPES[id].h}` }}
              />
              <b>{SHAPES[id].name}</b>
              <span>{SHAPES[id].note}</span>
            </button>
          ))}
        </div>
      </section>
      <section>
        <h2>Data</h2>
        <button
          type="button"
          className={s.small}
          disabled={!engine}
          onClick={() => engine?.renew()}
        >
          <RefreshCw aria-hidden /> Get the newest data for every board
        </button>
      </section>
      <section className={s.about}>
        <h2>How it works</h2>
        <p>
          Every number is live public data: the National Weather Service
          forecast for your town, NOAA&apos;s radar mosaic, the HRRR and
          National Blend models, GOES satellite, the Storm Prediction Center and
          the official climate records. Each board names its source.
        </p>
        <p>
          The map is this app&apos;s own, drawn from public elevation, coastline
          and road data. There are no tiles from a map company, so a station has
          nothing to clear before airing it.
        </p>
        <p>
          The script is written from the same numbers the boards show. Read it
          before you say it: change any line and your words stay. Your shows are
          kept on this device only.
        </p>
      </section>
    </div>
  );
}
