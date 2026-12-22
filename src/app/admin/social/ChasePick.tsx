"use client";

import { useEffect, useState } from "react";
import s from "./ChasePick.module.css";

type Row = {
  day: string;
  title: string;
  miles: number;
  tornadoes: number;
  strongest: string | null;
};

const nice = (day: string) =>
  new Date(`${day}T12:00:00Z`).toLocaleDateString("en-US", {
    weekday: "short",
    month: "short",
    day: "numeric",
    year: "numeric",
    timeZone: "UTC",
  });

/** The chase films' day picker (W15): every chase in the owner's Chase Log, newest first. */
export default function ChasePick({
  list,
  value,
  pick,
}: {
  list: string;
  value: string;
  pick: (day: string) => void;
}) {
  const [rows, setRows] = useState<Row[] | null | "error">(null);
  useEffect(() => {
    let live = true;
    fetch(list)
      .then((r) =>
        r.ok ? r.json() : Promise.reject(new Error(String(r.status))),
      )
      .then((d: { chases?: Row[] }) => live && setRows(d.chases ?? []))
      .catch(() => live && setRows("error"));
    return () => {
      live = false;
    };
  }, [list]);

  if (rows === "error")
    return (
      <p className={s.note}>The Chase Log isn&apos;t answering right now.</p>
    );
  if (!rows?.length)
    return (
      <p className={s.note}>
        {rows
          ? "No chases saved yet. They come from the Chase Log on Jay's Dashboard."
          : "Loading the chases…"}
      </p>
    );
  const day = rows.some((r) => r.day === value) ? value : rows[0].day;
  return (
    <div className={s.row} role="group" aria-label="Chase">
      {rows.map((r, i) => (
        <button
          key={r.day}
          type="button"
          aria-pressed={r.day === day}
          // The newest is the default, so tomorrow's chase takes its place by itself.
          onClick={() => pick(i === 0 ? "" : r.day)}
        >
          <small>
            {nice(r.day)}
            {i === 0 && " · latest"}
          </small>
          <b>{r.title}</b>
          <span>
            {r.miles.toLocaleString("en-US")} mi · {r.tornadoes}{" "}
            {r.tornadoes === 1 ? "tornado" : "tornadoes"}
            {r.strongest ? ` · ${r.strongest}` : ""}
          </span>
        </button>
      ))}
    </div>
  );
}
