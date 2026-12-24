"use client";

import { useEffect, useRef, useState } from "react";
import { Film, Mic as MicIcon, MonitorPlay, Trash2, Video } from "lucide-react";
import { Button } from "@/components/ui/Button";
import { Chip } from "@/components/ui/Chip";
import { mmss, type Show, type Wants } from "@/lib/newsroom/show";
import type { Engine, Scene } from "../engine";
import { change } from "../store";
import s from "../Newsroom.module.css";
import { RATES, type Done } from "./film";
import { Files } from "./Files";
import { Making } from "./Making";
import { Meter } from "./Meter";
import { Mic, microphones } from "./mic";
import { Review } from "./Review";
import { longOf, silent, type Take } from "./take";

const WAYS = [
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
  onDrop,
}: {
  engine: Engine;
  show: Show;
  scenes: (Scene & { words: string })[];
  /** Every board has its data. */
  ready: boolean;
  place: string;
  take: Take | null;
  onStudio: (mic: Mic) => void;
  onDrop: () => void;
}) {
  const [job, setJob] = useState<{ take: Take; stem: string } | null>(null);
  const [made, setMade] = useState<{ files: Done[]; stem: string } | null>(
    null,
  );
  const voice = show.way === "voice";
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
        <MicBench
          show={show}
          ready={ready}
          retake={!!take}
          onStudio={onStudio}
        />
      )}
      {voice && take && (
        <section>
          <h2>Your last take</h2>
          <Review key={take.made} engine={engine} take={take} />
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

/** Choosing and trying a microphone before the red light goes on. */
function MicBench({
  show,
  ready,
  retake,
  onStudio,
}: {
  show: Show;
  ready: boolean;
  retake: boolean;
  onStudio: (mic: Mic) => void;
}) {
  const [mic, setMic] = useState<Mic | null>(null);
  const [list, setList] = useState<MediaDeviceInfo[]>([]);
  const [err, setErr] = useState("");
  const held = useRef<Mic | null>(null);
  const open = async (o: { device?: string; clean?: boolean } = {}) => {
    setErr("");
    held.current?.close();
    held.current = null;
    setMic(null);
    const want = { device: o.device ?? show.mic, clean: o.clean ?? show.hush };
    try {
      // A microphone that has been unplugged since falls back to the phone's own.
      const m = await Mic.open(want).catch(() =>
        Mic.open({ clean: want.clean }),
      );
      held.current = m;
      setMic(m);
      setList(await microphones());
      return m;
    } catch (e) {
      setErr(
        (e as Error).name === "NotAllowedError"
          ? "The microphone is off for this site. Allow it in your browser's site settings, then try again."
          : "No microphone was found on this device.",
      );
      return null;
    }
  };
  useEffect(() => () => held.current?.close(), []);
  const studio = async () => {
    const m = held.current ?? (await open());
    if (!m) return;
    // The studio looks after it from here.
    held.current = null;
    setMic(null);
    onStudio(m);
  };
  return (
    <section>
      <h2>Microphone</h2>
      {mic ? (
        <Meter mic={mic} say />
      ) : (
        <button type="button" className={s.small} onClick={() => void open()}>
          <MicIcon aria-hidden /> Try the microphone
        </button>
      )}
      {mic && list.length > 1 && (
        <select
          className={s.input}
          aria-label="Microphone"
          value={show.mic || mic.device}
          onChange={(e) => {
            change({ mic: e.target.value });
            void open({ device: e.target.value });
          }}
        >
          {list.map((d, i) => (
            <option key={d.deviceId} value={d.deviceId}>
              {d.label || `Microphone ${i + 1}`}
            </option>
          ))}
        </select>
      )}
      <div className={s.chips}>
        <Chip
          type="button"
          pressed={show.hush}
          onClick={() => {
            change({ hush: !show.hush });
            if (mic) void open({ clean: !show.hush });
          }}
        >
          Hush the room behind me
        </Chip>
      </div>
      {err && (
        <p className={s.err} role="alert">
          {err}
        </p>
      )}
      <Button
        variant="primary"
        live
        className="w-full"
        disabled={!ready}
        onClick={() => void studio()}
      >
        <Video className="size-4" aria-hidden />{" "}
        {retake ? "Record it again" : "Open the recording studio"}
      </Button>
    </section>
  );
}
