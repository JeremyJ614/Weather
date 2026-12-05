"use client";

import { useEffect, useState } from "react";
import { Flag, FolderOpen, Plus, Trash2, X } from "lucide-react";
import {
  deleteCampaign,
  listCampaigns,
  type CampaignInfo,
} from "./campaign-actions";
import { useCampaign } from "./Campaign";
import s from "./History.module.css";

/** The founder's campaign controls, above the History tabs. Nobody else sees it. */
export function CampaignBar() {
  const c = useCampaign();
  const [panel, setPanel] = useState<"new" | "list" | null>(null);
  const [name, setName] = useState("");
  const [err, setErr] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [list, setList] = useState<CampaignInfo[] | null>(null);
  const [sure, setSure] = useState(false);
  useEffect(() => {
    if (panel !== "list") return;
    let live = true;
    listCampaigns()
      .then((l) => live && setList(l))
      .catch(() => live && setList([]));
    return () => {
      live = false;
    };
  }, [panel]);
  if (!c.founder) return null;
  const a = c.active;
  const saved = (
    <div className={s.campList}>
      {!list && <p className={s.muted}>Loading your campaigns…</p>}
      {list?.length === 0 && <p className={s.muted}>No saved campaigns yet.</p>}
      {list?.map((x) => (
        <div key={x.id} data-on={a?.id === x.id || undefined}>
          <span>
            <b>{x.name}</b>
            <small>
              {x.n} picked ·{" "}
              {new Date(x.updated_at).toLocaleDateString("en-US", {
                month: "short",
                day: "numeric",
                year: "numeric",
              })}
            </small>
          </span>
          <button
            type="button"
            onClick={async () => {
              await c.open(x.id);
              setPanel(null);
            }}
          >
            Open
          </button>
          <button
            type="button"
            aria-label={`Delete ${x.name}`}
            onClick={async () => {
              if (
                !confirm(
                  `Delete the campaign "${x.name}"? This can't be undone.`,
                )
              )
                return;
              await deleteCampaign(x.id);
              if (a?.id === x.id) c.end();
              setList((l) => l?.filter((y) => y.id !== x.id) ?? null);
            }}
          >
            <Trash2 aria-hidden />
          </button>
        </div>
      ))}
    </div>
  );
  if (!a)
    return (
      <section className={s.camp} aria-label="Campaigns">
        <div className={s.campHead}>
          <Flag aria-hidden />
          <span>
            <b>Campaigns</b>
            <small>
              Only you see this. Pick tracks and warnings across any years and
              they all stay on the maps.
            </small>
          </span>
        </div>
        <div className={s.campActions}>
          <button
            type="button"
            aria-pressed={panel === "new"}
            onClick={() => setPanel(panel === "new" ? null : "new")}
          >
            <Plus aria-hidden /> Start a campaign
          </button>
          <button
            type="button"
            aria-pressed={panel === "list"}
            onClick={() => setPanel(panel === "list" ? null : "list")}
          >
            <FolderOpen aria-hidden /> My campaigns
          </button>
        </div>
        {panel === "new" && (
          <form
            className={s.campForm}
            onSubmit={async (e) => {
              e.preventDefault();
              setBusy(true);
              const e2 = await c.start(name);
              setBusy(false);
              setErr(e2);
              if (!e2) {
                setPanel(null);
                setName("");
              }
            }}
          >
            <input
              value={name}
              onChange={(e) => setName(e.target.value)}
              maxLength={80}
              placeholder="Name it, like Super Outbreaks"
              aria-label="Campaign name"
              required
            />
            <button type="submit" disabled={busy || !name.trim()}>
              {busy ? "Starting…" : "Start"}
            </button>
            {err && <small role="alert">{err}</small>}
          </form>
        )}
        {panel === "list" && saved}
      </section>
    );
  const n = a.tracks.length + a.warnings.length;
  return (
    <section className={s.camp} data-on aria-label="Campaign">
      <div className={s.campHead}>
        <Flag aria-hidden />
        <input
          className={s.campName}
          value={a.name}
          maxLength={80}
          onChange={(e) => c.rename(e.target.value)}
          aria-label="Campaign name"
        />
        <small className={s.campSave} data-s={c.save} role="status">
          {c.save === "saving"
            ? "Saving…"
            : c.save === "error"
              ? "Not saved, retrying on your next pick"
              : "Saved"}
        </small>
      </div>
      <div className={s.campCount}>
        <span>
          <b>{a.tracks.length}</b> {a.tracks.length === 1 ? "track" : "tracks"}
        </span>
        <span>
          <b>{a.warnings.length}</b>{" "}
          {a.warnings.length === 1 ? "warning" : "warnings"}
        </span>
        <small>
          Tap anything on either map to add it or take it off. Change years,
          dates and states freely.
        </small>
      </div>
      <div className={s.campActions}>
        <button
          type="button"
          aria-pressed={panel === "list"}
          onClick={() => setPanel(panel === "list" ? null : "list")}
        >
          <FolderOpen aria-hidden /> My campaigns
        </button>
        {n > 0 &&
          (sure ? (
            <button
              type="button"
              data-warn
              onClick={() => {
                c.clearAll();
                setSure(false);
              }}
            >
              Yes, clear all {n}
            </button>
          ) : (
            <button type="button" onClick={() => setSure(true)}>
              Clear all
            </button>
          ))}
        <button
          type="button"
          onClick={() => {
            c.end();
            setPanel(null);
          }}
        >
          <X aria-hidden /> Close campaign
        </button>
      </div>
      {panel === "list" && saved}
    </section>
  );
}
