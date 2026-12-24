"use client";

import { useEffect, useState } from "react";
import { Download, FolderArchive, Share2 } from "lucide-react";
import { zip } from "@/lib/media/pack";
import { shareFile } from "@/features/share/only";
import s from "../Newsroom.module.css";
import type { Done } from "./film";

const size = (n: number) =>
  n > 1e6
    ? `${(n / 1e6).toFixed(n > 1e7 ? 0 : 1)} MB`
    : `${Math.max(1, Math.round(n / 1000))} KB`;

/** What was made, ready to watch, save and send. */
export function Files({ files, stem }: { files: Done[]; stem: string }) {
  const [note, setNote] = useState("");
  const [links, setLinks] = useState<string[]>([]);
  useEffect(() => {
    const mine = files.map((f) => URL.createObjectURL(f.file));
    queueMicrotask(() => setLinks(mine));
    return () => mine.forEach((u) => URL.revokeObjectURL(u));
  }, [files]);
  const all = async () => {
    setNote("Packing everything into one file…");
    try {
      const b = await zip(files.map((f) => f.file));
      const a = document.createElement("a");
      a.href = URL.createObjectURL(b);
      a.download = `${stem}.zip`;
      a.click();
      setTimeout(() => URL.revokeObjectURL(a.href), 300_000);
      setNote(`Saved ${stem}.zip, ${size(b.size)}.`);
    } catch {
      setNote("There wasn't room to pack them all. Save them one at a time.");
    }
  };
  return (
    <section className={s.files}>
      <h2>Ready to send</h2>
      <video src={links[0]} controls playsInline preload="metadata" />
      <ul>
        {files.map((f, i) => (
          <li key={f.file.name}>
            <span>
              <b>{f.name}</b>
              {f.note}, {size(f.file.size)}
            </span>
            <a
              href={links[i]}
              download={f.file.name}
              aria-label={`Save ${f.name}`}
            >
              <Download aria-hidden />
            </a>
            <button
              type="button"
              aria-label={`Share ${f.name}`}
              onClick={() => void shareFile(f.file).then(setNote)}
            >
              <Share2 aria-hidden />
            </button>
          </li>
        ))}
      </ul>
      <button type="button" className={s.small} onClick={() => void all()}>
        <FolderArchive aria-hidden /> Save everything in one .zip
      </button>
      <p className={s.note} role="status">
        {note}
      </p>
    </section>
  );
}
