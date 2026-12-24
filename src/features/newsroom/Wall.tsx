"use client";

import { Plus } from "lucide-react";
import { useState } from "react";
import { item } from "@/lib/newsroom/show";
import { BOARDS, GROUPS, type Board } from "./boards";
import type { Engine } from "./engine";
import type { Look } from "./Monitor";
import { Still } from "./Still";
import { change, useMade } from "./store";
import s from "./Newsroom.module.css";

/** Every board there is, live. Tap one to see it move; plus puts it on the show. */
export function Wall({
  engine,
  look,
  onLook,
}: {
  engine: Engine;
  look: Look;
  onLook: (l: Look) => void;
}) {
  return (
    <div className={s.wall}>
      {GROUPS.map((g) => (
        <section key={g.id} aria-label={g.name}>
          <h2>{g.name}</h2>
          <div className={s.monitors}>
            {BOARDS.filter((b) => b.group === g.id).map((b) => (
              <Tile
                key={b.id}
                b={b}
                engine={engine}
                on={look?.board === b.id}
                onLook={onLook}
              />
            ))}
          </div>
        </section>
      ))}
    </div>
  );
}

const NONE = {};
function Tile({
  b,
  engine,
  on,
  onLook,
}: {
  b: Board;
  engine: Engine;
  on: boolean;
  onLook: (l: Look) => void;
}) {
  const m = useMade(engine, b.id, NONE);
  const [added, setAdded] = useState(0);
  return (
    <div className={s.tile} data-on={on || undefined}>
      <button
        type="button"
        className={s.tileface}
        onClick={() => {
          void engine.make(b.id, NONE, m.state === "down");
          onLook({ board: b.id, opt: NONE, secs: b.secs });
        }}
      >
        <span className={s.face}>
          <Still engine={engine} board={b.id} opt={NONE} wide={400} />
        </span>
        <b>{b.name}</b>
        <span data-down={m.state === "down" || undefined}>
          {m.state === "ready"
            ? m.fact || b.about
            : m.state === "down"
              ? `${m.why} Tap to try again.`
              : m.state === "loading"
                ? "Getting the newest data…"
                : `${b.about}. Tap to load it.`}
        </span>
      </button>
      <button
        type="button"
        className={s.add}
        aria-label={`Put ${b.name} on the show`}
        onClick={() => {
          change((x) => {
            // Everything goes on before the closing board.
            const end =
              x.items.at(-1)?.board === "close" && b.id !== "close"
                ? -1
                : x.items.length;
            const items = x.items.slice();
            items.splice(end, 0, item(b.id));
            return { items };
          });
          setAdded((n) => n + 1);
        }}
      >
        <Plus aria-hidden key={added} data-pop={added ? "" : undefined} />
      </button>
      <i role="status" className="sr-only">
        {added ? `${b.name} is on the show` : ""}
      </i>
    </div>
  );
}
