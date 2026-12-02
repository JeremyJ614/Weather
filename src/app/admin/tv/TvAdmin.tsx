"use client";

import {
  useActionState,
  useMemo,
  useRef,
  useState,
  type ReactNode,
} from "react";
import { Button } from "@/components/ui/Button";
import { COLOR as WARN_COLOR } from "@/lib/warnings/style";
import {
  TICKER_FONTS,
  TRANSITIONS,
  type SceneSetting,
  type SponsorItem,
  type TickerMessage,
  type TransitionId,
  type TvSettings,
  type WidgetPos,
  type WidgetSetting,
} from "@/lib/tv/settings";
import { SCENES, SCENE_BY_ID } from "@/features/tv/scenes";
import { WIDGETS } from "@/features/tv/widgets";
import { Rich } from "@/features/tv/Ticker";
import { prepareLogo } from "./logo";
import { saveTv, uploadLogo } from "./actions";
import { Switch, input, swap, uid } from "./parts";
import { Screens } from "./Screens";
import { Studio, type StudioMode } from "./Studio";
import s from "./TvAdmin.module.css";

const TABS = [
  ["screens", "Screens"],
  ["studio", "Studio"],
  ["transitions", "Transitions"],
  ["ticker", "Ticker"],
  ["partners", "Partners ticker"],
  ["warnings", "Warning filter"],
] as const;
type Tab = (typeof TABS)[number][0];

/** Wraps the selected words of a textarea in [#hex]…[/] so the ticker colors them. */
function ColorTool({
  area,
  onText,
}: {
  area: React.RefObject<HTMLTextAreaElement | null>;
  onText: (t: string) => void;
}) {
  const [c, setC] = useState("#f5c86b");
  return (
    <div className={s.tool}>
      <input
        type="color"
        value={c}
        onChange={(e) => setC(e.target.value)}
        aria-label="Word color"
      />
      <button
        type="button"
        className={s.mini}
        onClick={() => {
          const el = area.current;
          if (!el) return;
          const { selectionStart: a, selectionEnd: b, value } = el;
          if (a === b) return;
          onText(
            `${value.slice(0, a)}[${c}]${value.slice(a, b)}[/]${value.slice(b)}`,
          );
        }}
      >
        Color the selected words
      </button>
      <button
        type="button"
        className={s.mini}
        onClick={() =>
          area.current &&
          onText(area.current.value.replace(/\[#[0-9a-f]{6}\]|\[\/\]/gi, ""))
        }
      >
        Clear colors
      </button>
    </div>
  );
}

function MessageEditor({
  m,
  set,
  remove,
  move,
}: {
  m: TickerMessage;
  set: (m: TickerMessage) => void;
  remove: () => void;
  move: (d: number) => void;
}) {
  const area = useRef<HTMLTextAreaElement>(null);
  return (
    <div className={s.item}>
      <div className={s.row}>
        <Switch on={m.on} set={(on) => set({ ...m, on })} label="Show" />
        <span className={s.grow} />
        <button
          type="button"
          className={s.mini}
          onClick={() => move(-1)}
          aria-label="Move up"
        >
          ↑
        </button>
        <button
          type="button"
          className={s.mini}
          onClick={() => move(1)}
          aria-label="Move down"
        >
          ↓
        </button>
        <button type="button" className={s.mini} onClick={remove}>
          Remove
        </button>
      </div>
      <textarea
        ref={area}
        className={`${input} min-h-20 py-2`}
        value={m.text}
        maxLength={400}
        onChange={(e) => set({ ...m, text: e.target.value })}
        placeholder="Type a message. Select words and color them below."
      />
      <ColorTool area={area} onText={(text) => set({ ...m, text })} />
      <div className={s.row}>
        <label className="grid flex-1 gap-1 text-xs text-muted">
          Badge (optional)
          <input
            className={input}
            value={m.badge?.label ?? ""}
            maxLength={24}
            placeholder="e.g. NEW, LIVE, TIP"
            onChange={(e) =>
              set({
                ...m,
                badge: e.target.value
                  ? {
                      label: e.target.value,
                      color: m.badge?.color ?? "#f5c86b",
                    }
                  : undefined,
              })
            }
          />
        </label>
        <label className="grid gap-1 text-xs text-muted">
          Badge color
          <input
            type="color"
            value={m.badge?.color ?? "#f5c86b"}
            onChange={(e) =>
              m.badge &&
              set({ ...m, badge: { ...m.badge, color: e.target.value } })
            }
          />
        </label>
      </div>
      <div className={s.preview}>
        {m.badge && (
          <span
            className={s.badge}
            style={{ ["--c" as string]: m.badge.color }}
          >
            {m.badge.label}
          </span>
        )}
        <Rich text={m.text || "Preview"} />
      </div>
    </div>
  );
}

function Partners({
  cfg,
  set,
}: {
  cfg: TvSettings;
  set: (c: TvSettings) => void;
}) {
  const [file, setFile] = useState<File | null>(null);
  const [bg, setBg] = useState(false);
  const [prep, setPrep] = useState<{
    url: string;
    blob: Blob;
    type: string;
  } | null>(null);
  const [busy, setBusy] = useState(false);
  const [msg, setMsg] = useState("");
  const [name, setName] = useState("");
  const [line, setLine] = useState("");
  const fb = useRef<HTMLTextAreaElement>(null);
  const items = cfg.sponsors.items;
  const setItems = (next: SponsorItem[]) =>
    set({ ...cfg, sponsors: { ...cfg.sponsors, items: next } });

  const run = async (f: File, removeBg: boolean) => {
    setBusy(true);
    setMsg("");
    try {
      const out = await prepareLogo(f, removeBg);
      setPrep((old) => {
        if (old) URL.revokeObjectURL(old.url);
        return {
          url: URL.createObjectURL(out.blob),
          blob: out.blob,
          type: out.type,
        };
      });
    } catch {
      setMsg("That image couldn't be read. Try a PNG, JPEG or WebP.");
    } finally {
      setBusy(false);
    }
  };
  const upload = async () => {
    if (!prep) return;
    setBusy(true);
    setMsg("");
    const fd = new FormData();
    fd.set(
      "file",
      prep.blob,
      prep.type === "image/webp" ? "logo.webp" : "logo.png",
    );
    const res = await uploadLogo(fd).catch(() => ({
      error: "Upload failed. Check your connection, then try again.",
      src: undefined,
    }));
    setBusy(false);
    if (!res.src) return setMsg(res.error ?? "Upload failed. Try again.");
    const src = res.src;
    setItems([
      ...items,
      {
        id: uid(),
        kind: "logo",
        src,
        name: name || undefined,
        text: line || undefined,
        on: true,
      },
    ]);
    setPrep(null);
    setFile(null);
    setName("");
    setLine("");
    setMsg("Added. Save to put it on the TV.");
  };

  return (
    <div className="grid gap-4">
      <section className="panel grid gap-3 p-4">
        <h3 className="font-semibold text-accent">Add a logo</h3>
        <input
          type="file"
          accept="image/png,image/jpeg,image/webp,image/svg+xml"
          onChange={(e) => {
            const f = e.target.files?.[0] ?? null;
            setFile(f);
            if (f) void run(f, bg);
          }}
        />
        <Switch
          on={bg}
          set={(v) => {
            setBg(v);
            if (file) void run(file, v);
          }}
          label="Remove the background (for logos on a white or colored card)"
        />
        <p className="text-xs text-muted">
          Every logo is trimmed to its edges and resized to fit the ticker
          exactly, so it lines up with the rest.
        </p>
        {prep && (
          <div className={s.logoBox}>
            {/* eslint-disable-next-line @next/next/no-img-element -- local preview of the processed logo */}
            <img src={prep.url} alt="Processed logo preview" />
          </div>
        )}
        <div className={s.row}>
          <input
            className={input}
            placeholder="Business name (optional)"
            value={name}
            onChange={(e) => setName(e.target.value)}
          />
        </div>
        <input
          className={input}
          placeholder="Words after the logo (optional)"
          value={line}
          onChange={(e) => setLine(e.target.value)}
        />
        <Button
          type="button"
          variant="primary"
          disabled={!prep || busy}
          onClick={upload}
        >
          {busy ? "Working…" : "Add logo to the Partners ticker"}
        </Button>
        {msg && <p className="text-sm text-accent">{msg}</p>}
      </section>

      <section className="panel grid gap-3 p-4">
        <h3 className="font-semibold text-accent">Add a name or message</h3>
        <TextPartner onAdd={(it) => setItems([...items, it])} />
      </section>

      <section className="panel grid gap-3 p-4">
        <h3 className="font-semibold text-accent">
          On the ticker ({items.length})
        </h3>
        {items.length === 0 && (
          <p className="text-sm text-muted">
            Nothing yet: the ticker shows the message below.
          </p>
        )}
        {items.map((it, i) => (
          <div key={it.id} className={s.item}>
            <div className={s.row}>
              <Switch
                on={it.on}
                set={(on) =>
                  setItems(
                    items.map((x) => (x.id === it.id ? { ...x, on } : x)),
                  )
                }
                label="Show"
              />
              <span className={s.grow} />
              <button
                type="button"
                className={s.mini}
                disabled={i === 0}
                onClick={() => setItems(swap(items, i, i - 1))}
              >
                ↑
              </button>
              <button
                type="button"
                className={s.mini}
                disabled={i === items.length - 1}
                onClick={() => setItems(swap(items, i, i + 1))}
              >
                ↓
              </button>
              <button
                type="button"
                className={s.mini}
                onClick={() => setItems(items.filter((x) => x.id !== it.id))}
              >
                Remove
              </button>
            </div>
            <div className={s.preview}>
              {it.kind === "logo" && (
                // eslint-disable-next-line @next/next/no-img-element -- partner logo from Storage
                <img
                  src={it.src}
                  alt={it.name ?? "Logo"}
                  className={s.logoImg}
                />
              )}
              {it.name && <b style={{ color: "#f5c86b" }}>{it.name}</b>}
              {it.text && <Rich text={it.text} />}
            </div>
          </div>
        ))}
      </section>

      <section className="panel grid gap-3 p-4">
        <h3 className="font-semibold text-accent">The advertise line</h3>
        <Switch
          on={!!cfg.sponsors.always}
          set={(always) =>
            set({
              ...cfg,
              sponsors: { ...cfg.sponsors, always: always || undefined },
            })
          }
          label="Always show it, after your partners every loop (otherwise only when there are no partners)"
        />
        <textarea
          ref={fb}
          className={`${input} min-h-20 py-2`}
          value={cfg.sponsors.fallback}
          onChange={(e) =>
            set({
              ...cfg,
              sponsors: { ...cfg.sponsors, fallback: e.target.value },
            })
          }
        />
        <ColorTool
          area={fb}
          onText={(fallback) =>
            set({ ...cfg, sponsors: { ...cfg.sponsors, fallback } })
          }
        />
        <label className="grid gap-1 text-xs text-muted">
          How to reach you (shown after &ldquo;Contact us&rdquo;: phone, email
          or where to tap)
          <input
            className={input}
            value={cfg.sponsors.contact}
            maxLength={120}
            onChange={(e) =>
              set({
                ...cfg,
                sponsors: { ...cfg.sponsors, contact: e.target.value },
              })
            }
          />
        </label>
        <div className={s.preview}>
          <Rich text={cfg.sponsors.fallback} />
          <b style={{ color: "#f5c86b" }}>Contact us</b> {cfg.sponsors.contact}
        </div>
      </section>
    </div>
  );
}

function TextPartner({ onAdd }: { onAdd: (it: SponsorItem) => void }) {
  const [name, setName] = useState("");
  const [text, setText] = useState("");
  const area = useRef<HTMLTextAreaElement>(null);
  return (
    <>
      <input
        className={input}
        placeholder="Business name"
        value={name}
        onChange={(e) => setName(e.target.value)}
      />
      <textarea
        ref={area}
        className={`${input} min-h-16 py-2`}
        placeholder="Message"
        value={text}
        onChange={(e) => setText(e.target.value)}
      />
      <ColorTool area={area} onText={setText} />
      <Button
        type="button"
        disabled={!name && !text}
        onClick={() => {
          onAdd({
            id: uid(),
            kind: "text",
            name: name || undefined,
            text: text || undefined,
            on: true,
          });
          setName("");
          setText("");
        }}
      >
        Add to the Partners ticker
      </Button>
    </>
  );
}

export function TvAdmin({ initial }: { initial: TvSettings }) {
  const [cfg, setCfg] = useState<TvSettings>(initial);
  const [tab, setTab] = useState<Tab>("screens");
  const [studio, setStudio] = useState<{ scene: string; mode: StudioMode }>(
    () => ({
      scene: initial.scenes.find((x) => x.on)?.id ?? "radar",
      mode: "widgets",
    }),
  );
  const [preview, setPreview] = useState<TransitionId | null>(null);
  const [state, action, pending] = useActionState(saveTv, null);
  // The warning archive keeps tornado, severe thunderstorm and flash flood warnings.
  const warnTypes = [
    "Tornado Warning",
    "Severe Thunderstorm Warning",
    "Flash Flood Warning",
  ];

  const msgs = cfg.ticker.messages;
  const setMsgs = (m: TickerMessage[]) =>
    setCfg({ ...cfg, ticker: { ...cfg.ticker, messages: m } });

  return (
    <form action={action} className="grid gap-4">
      <input type="hidden" name="json" value={JSON.stringify(cfg)} />
      <div className={s.tabs} role="tablist">
        {TABS.map(([id, label]) => (
          <button
            key={id}
            type="button"
            role="tab"
            aria-selected={tab === id}
            className={s.tab}
            onClick={() => setTab(id)}
          >
            {label}
          </button>
        ))}
      </div>

      {tab === "screens" && (
        <Screens
          cfg={cfg}
          set={setCfg}
          openStudio={(scene, mode) => {
            setStudio({ scene, mode });
            setTab("studio");
            scrollTo({ top: 0, behavior: "smooth" });
          }}
        />
      )}
      {tab === "studio" && (
        <Studio
          cfg={cfg}
          set={setCfg}
          scene={studio.scene}
          setScene={(scene) => setStudio((x) => ({ ...x, scene }))}
          mode={studio.mode}
          setMode={(mode) => setStudio((x) => ({ ...x, mode }))}
        />
      )}

      {tab === "transitions" && (
        <section className="panel grid gap-3 p-4">
          <p className="text-sm text-muted">
            Pick one transition for every change, or Mix to rotate through the
            ones you tick. Preview plays the real TV with short screens.
          </p>
          <label className={s.radio}>
            <input
              type="radio"
              name="tr"
              checked={cfg.transition === "mix"}
              onChange={() => setCfg({ ...cfg, transition: "mix" })}
            />
            <b>Mix</b> <small>rotate through the ticked transitions</small>
          </label>
          {TRANSITIONS.map((t) => (
            <div key={t.id} className={s.radio}>
              <input
                type="radio"
                name="tr"
                aria-label={`Use ${t.label}`}
                checked={cfg.transition === t.id}
                onChange={() => setCfg({ ...cfg, transition: t.id })}
              />
              <span className={s.grow}>
                <b>{t.label}</b>
                <small>{t.desc}</small>
              </span>
              {cfg.transition === "mix" && (
                <label className="text-xs">
                  <input
                    type="checkbox"
                    checked={cfg.mix.includes(t.id)}
                    onChange={(e) =>
                      setCfg({
                        ...cfg,
                        mix: e.target.checked
                          ? [...cfg.mix, t.id]
                          : cfg.mix.filter((x) => x !== t.id),
                      })
                    }
                  />{" "}
                  In mix
                </label>
              )}
              <button
                type="button"
                className={s.mini}
                onClick={() => setPreview(t.id)}
              >
                Preview
              </button>
            </div>
          ))}
          {preview && (
            <div className={s.stage}>
              <iframe
                key={preview}
                className={s.frame}
                title="Transition preview"
                src={`/tv?scenes=score,radar,warnings&t=${preview}&secs=4&kiosk=1`}
              />
            </div>
          )}
        </section>
      )}

      {tab === "ticker" && (
        <section className="panel grid gap-3 p-4">
          <div className="grid gap-1 text-xs text-muted">
            Typeface for both tickers
            <div className={s.row}>
              {TICKER_FONTS.map((f) => (
                <button
                  key={f.id}
                  type="button"
                  className={s.mini}
                  data-on={
                    (cfg.ticker.font ?? "broadcast") === f.id ? "" : undefined
                  }
                  title={f.desc}
                  style={{
                    fontFamily:
                      f.id === "broadcast"
                        ? "var(--ff-oswald)"
                        : f.id === "bold"
                          ? "var(--ff-russo)"
                          : f.id === "digital"
                            ? "var(--ff-orbitron)"
                            : undefined,
                    textTransform: f.id === "classic" ? undefined : "uppercase",
                  }}
                  onClick={() =>
                    setCfg({ ...cfg, ticker: { ...cfg.ticker, font: f.id } })
                  }
                >
                  {f.label}
                </button>
              ))}
            </div>
          </div>
          <Switch
            on={cfg.ticker.alerts}
            set={(alerts) =>
              setCfg({ ...cfg, ticker: { ...cfg.ticker, alerts } })
            }
            label="Show live NWS warnings on the ticker"
          />
          <label className="grid gap-1 text-xs text-muted">
            Put one of your messages in after every
            <input
              className={input}
              type="number"
              min={1}
              max={20}
              value={cfg.ticker.every}
              onChange={(e) =>
                setCfg({
                  ...cfg,
                  ticker: { ...cfg.ticker, every: Number(e.target.value) || 4 },
                })
              }
            />
            warnings
          </label>
          {msgs.map((m, i) => (
            <MessageEditor
              key={m.id}
              m={m}
              set={(next) =>
                setMsgs(msgs.map((x) => (x.id === m.id ? next : x)))
              }
              remove={() => setMsgs(msgs.filter((x) => x.id !== m.id))}
              move={(d) => setMsgs(swap(msgs, i, i + d))}
            />
          ))}
          <Button
            type="button"
            onClick={() =>
              setMsgs([...msgs, { id: uid(), text: "", on: true }])
            }
          >
            Add a message
          </Button>
        </section>
      )}

      {tab === "partners" && <Partners cfg={cfg} set={setCfg} />}

      {tab === "warnings" && (
        <section className="panel grid gap-3 p-4">
          <p className="text-sm text-muted">
            Which warnings the warning history screens (last 7, 30 and 60 days)
            show. None ticked shows every type.
          </p>
          <div className={s.row}>
            <button
              type="button"
              className={s.mini}
              onClick={() => setCfg({ ...cfg, warnTypes: [] })}
            >
              Show all
            </button>
            <button
              type="button"
              className={s.mini}
              onClick={() =>
                setCfg({
                  ...cfg,
                  warnTypes: [
                    "Tornado Warning",
                    "Severe Thunderstorm Warning",
                    "Flash Flood Warning",
                  ],
                })
              }
            >
              Severe only
            </button>
          </div>
          <div className={s.checks}>
            {warnTypes.map((e) => (
              <label key={e} className={s.check}>
                <input
                  type="checkbox"
                  checked={cfg.warnTypes.includes(e)}
                  onChange={(ev) =>
                    setCfg({
                      ...cfg,
                      warnTypes: ev.target.checked
                        ? [...cfg.warnTypes, e]
                        : cfg.warnTypes.filter((x) => x !== e),
                    })
                  }
                />
                <i style={{ background: WARN_COLOR[e] }} />
                {e}
              </label>
            ))}
          </div>
        </section>
      )}

      <div className={s.save}>
        <Button type="submit" variant="primary" disabled={pending}>
          {pending ? "Saving…" : "Save the TV"}
        </Button>
        {state?.ok && <p className="text-sm text-accent">{state.ok}</p>}
        {state?.error && <p className="text-sm text-red-400">{state.error}</p>}
      </div>
    </form>
  );
}
