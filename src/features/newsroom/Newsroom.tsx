"use client";

import dynamic from "next/dynamic";
import { useEffect, useRef, useState } from "react";
import {
  Clapperboard,
  Gauge,
  Images,
  LayoutGrid,
  ListVideo,
  Scissors,
  ScrollText,
  SlidersHorizontal,
  Sparkles,
  Trash2,
  Video,
} from "lucide-react";
import { Button } from "@/components/ui/Button";
import { Chip } from "@/components/ui/Chip";
import { Wait } from "@/components/ui/Wait";
import { PlaceSearch } from "@/features/location/PlaceSearch";
import { usePlaces } from "@/features/location/usePlaces";
import { saveFile } from "@/features/share/only";
import { useOwnColors } from "@/lib/colors/useOwnColors";
import {
  faster,
  fitted,
  fromLines,
  lengthOf,
  mmss,
  planFor,
  PRESETS,
  SHAPES,
  trim,
  type Item,
} from "@/lib/newsroom/show";
import { factsOf, kindOf } from "@/lib/newsroom/story";
import { BOARDS, boardOf } from "./boards";
import { alertsAt, forecast, spcAt, type Spot } from "./data/feeds";
import { Engine } from "./engine";
import { Monitor, type Look } from "./Monitor";
import type { Said } from "./Prompter";
import { Rundown, Words } from "./Rundown";
import { Setup } from "./Setup";
import { Booth } from "./studio/booth";
import {
  dropTake,
  keepClips,
  keepTake,
  lastTake,
  type Take,
} from "./studio/take";
import {
  change,
  forget,
  keep,
  useFacts,
  useKept,
  useMade,
  useShow,
} from "./store";
import { Tape } from "./tape";
import { Wall } from "./Wall";
import s from "./Newsroom.module.css";

// The studio is big, and only a recording needs it.
const Record = dynamic(() => import("./studio/Record").then((m) => m.Record), {
  ssr: false,
  loading: () => <Wait as="list" h={320} say="Opening the studio" />,
});
const Prompter = dynamic(() => import("./Prompter").then((m) => m.Prompter), {
  ssr: false,
});

const TABS = [
  { id: "show", name: "Show", Icon: ListVideo },
  { id: "boards", name: "Boards", Icon: LayoutGrid },
  { id: "script", name: "Script", Icon: ScrollText },
  { id: "record", name: "Record", Icon: Video },
  { id: "setup", name: "Setup", Icon: SlidersHorizontal },
] as const;
type Tab = (typeof TABS)[number]["id"];
const TARGETS = [30, 60, 90, 120, 0];

/** The show with its words and lengths, as the boards' data stands. */
function sceneList(
  engine: Engine | null,
  items: Item[],
  pace: number,
  facts: number,
) {
  let ready = 0;
  const list: Said[] = items.map((x) => {
    const m = engine?.get(x.board, x.opt);
    if (m && (m.state === "ready" || m.state === "down")) ready++;
    const words = x.script ?? m?.words ?? "";
    return {
      key: x.key,
      board: x.board,
      opt: x.opt,
      words,
      marks: x.marks,
      cam: x.cam,
      secs: lengthOf(x, words, boardOf(x.board)?.secs ?? 8, pace),
    };
  });
  return { list, ready, facts, total: list.reduce((a, x) => a + x.secs, 0) };
}
/** Today's show, from what the forecast says matters. */
async function todays(p: Spot, target: number) {
  const [wx, alerts, spc] = await Promise.all([
    forecast(p),
    alertsAt(p).catch(() => []),
    spcAt(p).catch(() => []),
  ]);
  const h = wx.hourly.slice(0, 36);
  const t = h.map((x) => x.temp);
  const plan = fromLines(
    planFor({
      facts: factsOf({ wx, alerts, spc }),
      alerts: alerts.length,
      risk: (spc[0]?.step ?? 0) - 1,
      low: Math.min(...t),
      high: Math.max(...t),
      snow: h.some((x) => (x.pop ?? 0) >= 40 && kindOf(x.short) === "snow"),
    }),
  );
  return fitted(plan, target);
}

export function Newsroom() {
  const show = useShow();
  const { active } = usePlaces();
  const colors = useOwnColors();
  const room = useRef<HTMLDivElement>(null);
  const live = useRef<Engine | null>(null);
  const [engine, setEngine] = useState<Engine | null>(null);
  const [tape] = useState(() => new Tape());
  const [tab, setTab] = useState<Tab>("show");
  const [look, setLook] = useState<Look>(null);
  const [prompt, setPrompt] = useState(false);
  const [booth, setBooth] = useState<Booth | null>(null);
  const [take, setTake] = useState<Take | null>(null);
  const [all, setAll] = useState(false);
  const [err, setErr] = useState("");

  const place = show.place ?? active;
  const { lat, lon, label } = place ?? { lat: 0, lon: 0, label: "" };
  const facts = useFacts(engine);
  const { list, ready, total } = sceneList(
    engine,
    show.items,
    show.pace,
    facts,
  );

  // One control room for as long as the page is open; it follows the place.
  const first = useRef(show);
  useEffect(() => {
    first.current = show;
  });
  useEffect(() => {
    if (!label) return;
    let on = true;
    const spot = { label, lat, lon };
    void (async () => {
      const wx = await forecast(spot).catch(() => null);
      if (!on || !room.current) return;
      const tz =
        wx?.place.timeZone ?? Intl.DateTimeFormat().resolvedOptions().timeZone;
      if (live.current) return live.current.setPlace(spot, tz);
      const { look: start, shape, who, role, name, site } = first.current;
      const tier = document.documentElement.dataset.tier;
      try {
        const e = new Engine(
          spot,
          tz,
          shape,
          start,
          undefined,
          { who, role, show: name, site },
          tier === "low" ? 1024 : tier === "mid" ? 1536 : 2048,
        );
        live.current = e;
        await e.ready(room.current);
        if (live.current !== e) return;
        setEngine(e);
        if (!first.current.items.length) {
          const { target } = first.current;
          change({ items: await todays(spot, target) });
        }
      } catch {
        if (on)
          setErr(
            "The Newsroom needs WebGL to draw its maps, and this browser has it turned off.",
          );
      }
    })();
    return () => {
      on = false;
    };
  }, [label, lat, lon]);
  useEffect(
    () => () => {
      tape.pause();
      live.current?.close();
      live.current = null;
    },
    [tape],
  );
  useEffect(() => {
    if (engine && colors) engine.setColors(colors);
  }, [engine, colors]);
  useEffect(() => engine?.setLook(show.look), [engine, show.look]);
  useEffect(() => engine?.setShape(show.shape), [engine, show.shape]);
  const { who, role, name, site } = show;
  useEffect(() => {
    if (!engine) return;
    const t = setTimeout(
      () => engine.setCrew({ who, role, show: name, site }),
      500,
    );
    return () => clearTimeout(t);
  }, [engine, who, role, name, site]);
  useEffect(() => tape.fit(total), [tape, total]);

  // The last take is still here after a closed tab.
  useEffect(() => {
    let on = true;
    void lastTake()
      .then((t) => on && t && setTake(t))
      .catch(() => {});
    return () => {
      on = false;
    };
  }, []);
  const leave = () => {
    booth?.close();
    setBooth(null);
    setPrompt(false);
  };
  const done = async () => {
    const t = await booth?.end(label);
    leave();
    if (!t) return;
    setTake(t);
    void keepTake(t).catch(() => {});
  };

  // The show's boards are made first, in order. With data saver on, the big maps wait for Play.
  useEffect(() => tape.listen(() => tape.playing && setAll(true)), [tape]);
  useEffect(() => {
    if (!engine) return;
    const thrift =
      !all &&
      !!(navigator as { connection?: { saveData?: boolean } }).connection
        ?.saveData;
    engine.want([
      ...show.items
        .filter((x) => !thrift || !boardOf(x.board)?.heavy)
        .map((x) => ({ board: x.board, opt: x.opt })),
      ...(tab === "boards"
        ? BOARDS.filter((b) => !b.heavy).map((b) => ({ board: b.id, opt: {} }))
        : []),
    ]);
  }, [engine, show.items, tab, all, facts]);

  if (!place)
    return (
      <div className={s.start}>
        <Clapperboard aria-hidden />
        <h2>Where is your forecast for?</h2>
        <p>
          Every board is made for one town, from live data. You can change it
          any time.
        </p>
        <PlaceSearch
          autoFocus
          onPick={(p) =>
            change({ place: { label: p.label, lat: p.lat, lon: p.lon } })
          }
        />
      </div>
    );
  return (
    <div ref={room} className={s.room} data-shape={show.shape}>
      {err ? (
        <p className={s.start} role="alert">
          {err}
        </p>
      ) : engine ? (
        <Monitor
          engine={engine}
          tape={tape}
          scenes={list}
          look={look}
          onLook={setLook}
          ready={ready}
        />
      ) : (
        <Wait as="map" h={230} say="Warming up the studio" />
      )}
      <div className={s.desk}>
        <div className={s.tabs} role="tablist" aria-label="Newsroom">
          {TABS.map(({ id, name: n, Icon }) => (
            <button
              key={id}
              type="button"
              role="tab"
              aria-selected={tab === id}
              onClick={() => setTab(id)}
            >
              <Icon aria-hidden /> {n}
            </button>
          ))}
        </div>
        {tab === "setup" ? (
          <Setup show={show} engine={engine} colors={colors} />
        ) : !engine ? (
          <Wait as="list" h={320} say="Getting the boards" />
        ) : tab === "boards" ? (
          <Wall engine={engine} look={look} onLook={setLook} />
        ) : tab === "script" ? (
          <ScriptDesk
            engine={engine}
            items={show.items}
            pace={show.pace}
            total={total}
            onPrompt={() => setPrompt(true)}
          />
        ) : tab === "record" ? (
          <Record
            engine={engine}
            show={show}
            scenes={list}
            ready={ready === list.length}
            place={label}
            take={take}
            onStudio={({ mic, cam, presenter }) => {
              setLook(null);
              setBooth(new Booth(tape, mic, cam, presenter));
              setPrompt(true);
            }}
            onEdit={(clips) => {
              if (!take) return;
              const next = { ...take, clips };
              setTake(next);
              void keepClips(next).catch(() => {});
            }}
            onDrop={() => {
              setTake(null);
              void dropTake().catch(() => {});
            }}
          />
        ) : (
          <ShowDesk
            engine={engine}
            tape={tape}
            scenes={list}
            total={total}
            spot={place}
            onLook={setLook}
          />
        )}
      </div>
      {prompt && engine && (
        <Prompter
          engine={engine}
          tape={tape}
          scenes={list}
          pace={show.pace}
          booth={booth ?? undefined}
          onTake={() => void done()}
          onClose={leave}
        />
      )}
    </div>
  );
}

const names = (l: string[]) =>
  l.length < 2 ? l.join("") : `${l.slice(0, -1).join(", ")} and ${l.at(-1)}`;

function ShowDesk({
  engine,
  tape,
  scenes,
  total,
  spot,
  onLook,
}: {
  engine: Engine;
  tape: Tape;
  scenes: Said[];
  total: number;
  spot: Spot;
  onLook: (l: Look) => void;
}) {
  const show = useShow();
  const kept = useKept();
  const [busy, setBusy] = useState(false);
  const [note, setNote] = useState("");
  const [name, setName] = useState("");
  const put = (items: Item[], target = show.target) => {
    onLook(null);
    tape.pause();
    tape.seek(0);
    change({ items, target });
  };
  const build = async () => {
    setBusy(true);
    setNote("");
    try {
      put(await todays(spot, show.target));
    } catch {
      setNote("The forecast isn't answering right now. Try again in a minute.");
    }
    setBusy(false);
  };
  const over = show.target ? total - show.target : 0;
  const quick = faster(total, show.target, show.pace);
  const off = over > 2 ? trim(scenes, show.target) : [];
  const pictures = async () => {
    setBusy(true);
    const { w, h } = SHAPES[show.shape];
    let n = 0;
    try {
      for (const x of scenes) {
        if (engine.get(x.board, x.opt).state !== "ready") continue;
        setNote(`Saving ${boardOf(x.board)?.name}…`);
        const b = await engine.picture([x], x.secs - 0.2);
        saveFile(
          new File(
            [b],
            `newsroom-${String(++n).padStart(2, "0")}-${x.board}-${w}x${h}.png`,
            { type: "image/png" },
          ),
        );
        // Browsers drop downloads that come too close together.
        await new Promise((k) => setTimeout(k, 450));
      }
      setNote(
        n ? `${n} pictures saved at ${w} × ${h}.` : "No boards are ready yet.",
      );
    } catch {
      setNote("Some pictures couldn't be saved. Try again.");
    }
    setBusy(false);
  };
  return (
    <div className={s.showdesk}>
      <Button
        variant="primary"
        live
        className="w-full"
        disabled={busy}
        onClick={() => void build()}
      >
        <Sparkles className="size-4" aria-hidden /> Build today&apos;s show
      </Button>
      <div className={s.presets} role="group" aria-label="Ready-made shows">
        {PRESETS.map((p) => (
          <button
            key={p.id}
            type="button"
            onClick={() => put(fromLines(p.lines), p.target)}
          >
            <b>{p.name}</b>
            <span>{p.about}</span>
          </button>
        ))}
        {kept.map((k) => (
          <span key={k.name} className={s.kept}>
            <button type="button" onClick={() => put(k.items, k.target)}>
              <b>{k.name}</b>
              <span>Kept, {k.items.length} boards</span>
            </button>
            <button
              type="button"
              aria-label={`Delete ${k.name}`}
              onClick={() => forget(k.name)}
            >
              <Trash2 aria-hidden />
            </button>
          </span>
        ))}
      </div>
      <div className={s.time}>
        <span>
          <b>{mmss(total)}</b>
          {show.target
            ? over > 2
              ? ` · ${Math.round(over)} seconds over`
              : over < -4
                ? ` · ${Math.round(-over)} seconds to fill`
                : " · right on time"
            : ""}
        </span>
        <div className={s.chips} role="group" aria-label="Time you were given">
          {TARGETS.map((t) => (
            <Chip
              key={t}
              type="button"
              pressed={show.target === t}
              onClick={() => change({ target: t })}
            >
              {t ? mmss(t) : "Any"}
            </Chip>
          ))}
        </div>
        {!!show.target && (
          <i aria-hidden data-over={over > 2 || undefined}>
            <u
              style={{
                transform: `scaleX(${Math.min(1, total / show.target)})`,
              }}
            />
          </i>
        )}
        {!!quick && (
          <button
            type="button"
            className={s.small}
            onClick={() => change({ pace: quick })}
          >
            <Gauge aria-hidden /> Read a little faster: {quick} words a minute
          </button>
        )}
        {!!off.length && (
          <button
            type="button"
            className={s.small}
            onClick={() =>
              change({
                items: show.items.filter(
                  (i) => !off.some((x) => x.key === i.key),
                ),
              })
            }
          >
            <Scissors aria-hidden /> Trim to {mmss(show.target)}: takes off{" "}
            {names(off.map((x) => boardOf(x.board)?.name ?? ""))}
          </button>
        )}
      </div>
      <Rundown engine={engine} tape={tape} scenes={scenes} items={show.items} />
      {!show.items.length && (
        <p className={s.empty}>
          Nothing on the show yet. Build it above, or add boards from the wall.
        </p>
      )}
      <div className={s.keep}>
        <input
          className={s.input}
          value={name}
          maxLength={32}
          placeholder="Name this show to keep it"
          aria-label="Name for this show"
          onChange={(e) => setName(e.target.value)}
        />
        <button
          type="button"
          className={s.small}
          disabled={!name.trim() || !show.items.length}
          onClick={() => {
            keep(name.trim());
            setNote(`${name.trim()} is kept on this phone.`);
            setName("");
          }}
        >
          Keep
        </button>
      </div>
      <button
        type="button"
        className={s.small}
        disabled={busy}
        onClick={() => void pictures()}
      >
        <Images aria-hidden /> Save every board as a picture
      </button>
      <p className={s.note} role="status">
        {note}
      </p>
    </div>
  );
}

function ScriptDesk({
  engine,
  items,
  pace,
  total,
  onPrompt,
}: {
  engine: Engine;
  items: Item[];
  pace: number;
  total: number;
  onPrompt: () => void;
}) {
  const [note, setNote] = useState("");
  const copy = async () => {
    const text = items
      .map(
        (x) =>
          `${boardOf(x.board)?.name.toUpperCase()}\n${x.script ?? engine.get(x.board, x.opt).words}`,
      )
      .join("\n\n");
    try {
      await navigator.clipboard.writeText(text);
      setNote("The script is copied.");
    } catch {
      setNote("This browser didn't allow copying.");
    }
  };
  return (
    <div className={s.script}>
      <Button
        variant="primary"
        live
        className="w-full"
        disabled={!items.length}
        onClick={onPrompt}
      >
        <ScrollText className="size-4" aria-hidden /> Open the teleprompter
      </Button>
      <label className={s.pace}>
        <span>
          Your speed: <b>{pace} words a minute</b>, {mmss(total)} in all
        </span>
        <input
          type="range"
          min={90}
          max={220}
          step={5}
          value={pace}
          onChange={(e) => change({ pace: +e.target.value })}
        />
      </label>
      {items.map((x) => (
        <Part key={x.key} engine={engine} x={x} />
      ))}
      <button
        type="button"
        className={s.small}
        disabled={!items.length}
        onClick={() => void copy()}
      >
        Copy the whole script
      </button>
      <p className={s.note} role="status">
        {note}
      </p>
    </div>
  );
}
const Part = ({ engine, x }: { engine: Engine; x: Item }) => (
  <Words x={x} written={useMade(engine, x.board, x.opt).words} big />
);
