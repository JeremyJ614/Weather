"use client";

import { useState } from "react";
import { Film, Mic as MicIcon, MonitorPlay, Trash2, Video } from "lucide-react";
import { Button } from "@/components/ui/Button";
import { Chip } from "@/components/ui/Chip";
import { mmss, type Show, type Wants } from "@/lib/newsroom/show";
import type { Engine, Scene } from "../engine";
import { change } from "../store";
import s from "../Newsroom.module.css";
import { Bench, type Gear } from "./Bench";
import { RATES, type Done } from "./film";
import { Files } from "./Files";
import { Making } from "./Making";
import { Review } from "./Review";
import { longOf, silent, type Clip, type Take } from "./take";

const WAYS = [
  {
    id: "camera",
    name: "On camera",
    note: "You and the graphics together, with a green screen or without one.",
    Icon: Video,
  },
  {
    id: "voice",
    name: "My voice",
    note: "Read the teleprompter over the graphics. The boards follow you.",
    Icon: MicIcon,
  },
  {
    id: "silent",
    name: "Graphics only",
    note: "The show as it is timed, for an anchor to read over.",
    Icon: MonitorPlay,
  },
] as const;

/** From a show to finished files a newsroom can air. */
export function Record({
  engine,
  show,
  scenes,
  ready,
  place,
  take,
  onStudio,
  onEdit,
  onDrop,
}: {
  engine: Engine;
  show: Show;
  scenes: (Scene & { words: string })[];
  /** Every board has its data. */
  ready: boolean;
  place: string;
  take: Take | null;
  onStudio: (g: Gear) => void;
  onEdit: (clips: Clip[]) => void;
  onDrop: () => void;
}) {
  const [job, setJob] = useState<{ take: Take; stem: string } | null>(null);
  const [made, setMade] = useState<{ files: Done[]; stem: string } | null>(
    null,
  );
  /** Somebody is recorded: their voice, or all of them. */
  const voice = show.way !== "silent";
  const wants = show.wants;
  const set = (patch: Partial<Wants>) =>
    change({ wants: { ...wants, ...patch } });
  const make = () => {
    const t = voice && take ? take : silent(place, scenes);
    const town = t.place
      .split(",")[0]
      .toLowerCase()
      .replace(/[^a-z0-9]+/g, "-");
    const day = new Date(t.made).toLocaleDateString("en-CA", {
      timeZone: engine.tz,
    });
    setJob({ take: t, stem: `${town}-forecast-${day}` });
  };
  return (
    <div className={s.record}>
      <div className={s.ways} role="radiogroup" aria-label="How to make it">
        {WAYS.map(({ id, name, note, Icon }) => (
          <button
            key={id}
            type="button"
            role="radio"
            aria-checked={show.way === id}
            onClick={() => change({ way: id })}
          >
            <Icon aria-hidden />
            <b>{name}</b>
            <span>{note}</span>
          </button>
        ))}
      </div>
      {voice && (
        <Bench
          key={show.way}
          engine={engine}
          show={show}
          scenes={scenes}
          ready={ready}
          retake={!!take}
          onStudio={onStudio}
        />
      )}
      {voice && take && (
        <section>
          <h2>Your last take</h2>
          <Review
            key={take.made}
            engine={engine}
            take={take}
            show={show}
            onEdit={onEdit}
          />
          <p className={s.note}>
            {mmss(longOf(take))}, {take.clips.length} boards, {take.place},{" "}
            {new Date(take.made).toLocaleString("en-US", {
              dateStyle: "medium",
              timeStyle: "short",
            })}
          </p>
          <button type="button" className={s.small} onClick={onDrop}>
            <Trash2 aria-hidden /> Delete this take
          </button>
        </section>
      )}
      <section>
        <h2>The files</h2>
        <div className={s.formats} role="radiogroup" aria-label="Video format">
          {(Object.keys(RATES) as Wants["rate"][]).map((id) => (
            <button
              key={id}
              type="button"
              role="radio"
              aria-checked={wants.rate === id}
              onClick={() => set({ rate: id })}
            >
              <b>{RATES[id].name}</b>
              <span>{RATES[id].note}</span>
            </button>
          ))}
        </div>
        <Pick
          label="Size"
          note={
            wants.mbps > 10
              ? "About 120 MB a minute"
              : "About 50 MB a minute, for a weak connection"
          }
          value={wants.mbps}
          all={[
            [16, "Air quality"],
            [6.5, "Smaller"],
          ]}
          onPick={(mbps) => set({ mbps })}
        />
        <Pick
          label="Hold the last board"
          note="Extra time at the end, so a director can get out late"
          value={wants.hold}
          all={[
            [0, "No"],
            [3, "3 s"],
            [5, "5 s"],
            [10, "10 s"],
          ]}
          onPick={(hold) => set({ hold })}
        />
        {voice && (
          <Pick
            label="Loudness"
            note={
              wants.lkfs === -24
                ? "−24 LKFS, the level U.S. stations must air"
                : "−14 LKFS, the level social apps play at"
            }
            value={wants.lkfs}
            all={[
              [-24, "Television"],
              [-14, "Social"],
            ]}
            onPick={(lkfs) => set({ lkfs })}
          />
        )}
        <div className={s.chips}>
          {voice && (
            <Chip
              type="button"
              pressed={wants.polish}
              onClick={() => set({ polish: !wants.polish })}
            >
              Even out my voice
            </Chip>
          )}
          <Chip
            type="button"
            pressed={wants.clean}
            onClick={() => set({ clean: !wants.clean })}
          >
            Also a copy without titles
          </Chip>
        </div>
        <Button
          variant="primary"
          live
          className="w-full"
          disabled={!ready || !scenes.length || (voice && !take)}
          onClick={make}
        >
          <Film className="size-4" aria-hidden /> Make the files
        </Button>
        <p className={s.note} role="status">
          {!scenes.length
            ? "Add boards on the Show tab first."
            : !ready
              ? "Waiting for the last boards to get their data."
              : voice && !take
                ? "Record a take first. The files are made from it."
                : "Every picture is drawn again at full size on this device. Nothing is uploaded."}
        </p>
      </section>
      {made && <Files files={made.files} stem={made.stem} />}
      {job && (
        <Making
          engine={engine}
          take={job.take}
          wants={wants}
          cam={show.cam}
          stem={job.stem}
          onDone={(files) => {
            if (files) setMade({ files, stem: job.stem });
            setJob(null);
          }}
        />
      )}
    </div>
  );
}

function Pick({
  label,
  note,
  value,
  all,
  onPick,
}: {
  label: string;
  note: string;
  value: number;
  all: [number, string][];
  onPick: (v: number) => void;
}) {
  return (
    <div className={s.pick} role="group" aria-label={label}>
      <span>
        <b>{label}</b>
        {note}
      </span>
      <div className={s.chips}>
        {all.map(([v, name]) => (
          <Chip
            key={v}
            type="button"
            pressed={v === value}
            onClick={() => onPick(v)}
          >
            {name}
          </Chip>
        ))}
      </div>
    </div>
  );
}
