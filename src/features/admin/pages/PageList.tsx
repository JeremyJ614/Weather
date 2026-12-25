"use client";

import { useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { Link2, Plus, Trash2 } from "lucide-react";
import { removePage } from "@/app/admin/pages/actions";
import { NavIcon } from "@/components/NavIcon";
import { STARTS } from "@/lib/pages/blocks";
import { Sheet } from "../Sheet";
import { Swipe } from "../Swipe";
import { useUndo } from "../Undo";
import { Label, Line } from "./Fields";
import { Sketch } from "./Sketch";
import s from "./Builder.module.css";

type Row = {
  id: string;
  slug: string;
  title: string;
  live: boolean;
  menu: boolean;
  icon: string;
  updated_at: string;
};
const day = (iso: string) =>
  new Date(iso).toLocaleDateString("en-US", {
    timeZone: "America/New_York",
    month: "short",
    day: "numeric",
    year: "numeric",
  });

/** Every page that was built, newest change first, and the way to begin another. */
export function PageList({ pages }: { pages: Row[] }) {
  const router = useRouter();
  const [gone, setGone] = useState<string[]>([]);
  const [note, setNote] = useState("");
  const [starting, setStarting] = useState(false);
  const [name, setName] = useState("");
  const [start, setStart] = useState("news");
  const { later, bar } = useUndo();
  const shown = pages.filter((p) => !gone.includes(p.id));

  const remove = (p: Row) => {
    setGone((g) => [...g, p.id]);
    const back = () => setGone((g) => g.filter((x) => x !== p.id));
    later(
      `${p.title} deleted`,
      () =>
        void removePage(p.id)
          .then((r) => {
            if (!r.error) return router.refresh();
            back();
            setNote(r.error);
          })
          .catch(() => {
            back();
            setNote("It couldn't be deleted. Try again.");
          }),
      back,
    );
  };
  const copy = async (p: Row) => {
    const url = `${location.origin}/p/${p.slug}`;
    try {
      await navigator.clipboard.writeText(url);
      setNote("Link copied.");
    } catch {
      setNote(url);
    }
  };
  return (
    <>
      <button type="button" className={s.new} onClick={() => setStarting(true)}>
        <Plus aria-hidden /> New page
      </button>
      {note && (
        <p role="status" className={s.note}>
          {note}
        </p>
      )}
      {shown.length === 0 ? (
        <p className={s.none}>
          No pages yet. An event, an announcement, a how-to: pick a layout and
          fill it in.
        </p>
      ) : (
        <ul className={s.list}>
          {shown.map((p) => (
            <li key={p.id}>
              <Swipe
                acts={[
                  ...(p.live
                    ? [
                        {
                          id: "copy",
                          label: "Copy link",
                          icon: <Link2 aria-hidden />,
                          run: () => void copy(p),
                        },
                      ]
                    : []),
                  {
                    id: "delete",
                    label: "Delete",
                    icon: <Trash2 aria-hidden />,
                    tone: "bad" as const,
                    run: () => remove(p),
                  },
                ]}
              >
                <Link href={`/admin/pages/${p.id}`} className={s.item}>
                  <NavIcon name={p.icon} />
                  <span>
                    <b>{p.title}</b>
                    <small>
                      /p/{p.slug} · {day(p.updated_at)}
                    </small>
                  </span>
                  <em data-live={p.live || undefined}>
                    {p.live ? (p.menu ? "Live, in the menu" : "Live") : "Draft"}
                  </em>
                </Link>
              </Swipe>
            </li>
          ))}
        </ul>
      )}
      {bar}
      {starting && (
        <Sheet title="New page" onClose={() => setStarting(false)}>
          <div className={s.start}>
            <Label name="Its name" htmlFor="page-name">
              <Line
                id="page-name"
                value={name}
                max={80}
                on={setName}
                placeholder="Storm school"
              />
            </Label>
            <div role="group" aria-label="Layout">
              {STARTS.map((x) => (
                <button
                  key={x.id}
                  type="button"
                  aria-pressed={x.id === start}
                  onClick={() => setStart(x.id)}
                >
                  <span>
                    <b>{x.name}</b>
                    <small>{x.say}</small>
                  </span>
                  <span>
                    {x.of.map((t, i) => (
                      <Sketch key={i} t={t} />
                    ))}
                  </span>
                </button>
              ))}
            </div>
            <button
              type="button"
              className={s.new}
              disabled={!name.trim()}
              onClick={() =>
                router.push(
                  `/admin/pages/${crypto.randomUUID()}?start=${start}&name=${encodeURIComponent(name.trim())}`,
                )
              }
            >
              Start building
            </button>
          </div>
        </Sheet>
      )}
    </>
  );
}
