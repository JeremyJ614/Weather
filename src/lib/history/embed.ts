import "server-only";
import { EF_COLORS } from "@/lib/colors/ef";
import { pick, type Colors } from "@/lib/colors/pick";
import { EF_ORDER, type Track } from "@/lib/history/data";
import { stateBox, stateName, stateOutlines } from "@/lib/history/states";
import { esc } from "@/lib/embed/page";

/** The canvas the projected tracks and outlines are drawn on (see lib/map/geo). */
const W = 975;
const H = 610;

/** The years the embed and the open data offer: the same window the archive serves. */
export function yearsOffered(now = new Date()) {
  const y = now.getUTCFullYear();
  return { first: y - 15, last: y };
}

/** The year a reader most likely wants: this one once spring starts, else the last full one. */
export function defaultYear(now = new Date()) {
  return now.getUTCMonth() >= 2
    ? now.getUTCFullYear()
    : now.getUTCFullYear() - 1;
}

/** Reads ?year= and ?state= safely. */
export function readQuery(q: URLSearchParams, now = new Date()) {
  const { first, last } = yearsOffered(now);
  const y = Number(q.get("year"));
  const year =
    Number.isInteger(y) && y >= first && y <= last ? y : defaultYear(now);
  const st = (q.get("state") ?? "").toUpperCase();
  const state = /^[A-Z]{2}$/.test(st) && stateBox(st) ? st : "";
  return { year, state };
}

const rank = (ef: string) => EF_ORDER.indexOf(ef);

/** The headline numbers for a set of tracks. */
export function summarize(tracks: Track[]) {
  let strongest = "";
  let sig = 0;
  let longest = 0;
  let deaths = 0;
  for (const t of tracks) {
    if (rank(t.ef) > rank(strongest)) strongest = t.ef;
    if (rank(t.ef) >= rank("EF2")) sig++;
    longest = Math.max(longest, t.miles);
    deaths += t.deaths;
  }
  return { count: tracks.length, strongest, sig, longest, deaths };
}

/**
 * The tornado map as one inline SVG: the states, then every track colored by its rating,
 * weakest first so the violent ones sit on top. A state view zooms the canvas to that state.
 */
export function historySvg(tracks: Track[], state: string, colors: Colors) {
  let view = `0 0 ${W} ${H}`;
  if (state) {
    const [x0, y0, x1, y1] = stateBox(state)!;
    const pad = Math.max(x1 - x0, y1 - y0) * 0.08;
    view = [x0 - pad, y0 - pad, x1 - x0 + pad * 2, y1 - y0 + pad * 2]
      .map((n) => n.toFixed(1))
      .join(" ");
  }
  // Whole units are plenty for the national view; a state view keeps the finer detail.
  const trim = (d: string) =>
    state ? d : d.replace(/-?\d+\.\d+/g, (m) => (+m).toFixed(1));
  const byEf = new Map<string, string[]>();
  for (const t of tracks) {
    const list = byEf.get(t.ef) ?? [];
    list.push(trim(t.d));
    byEf.set(t.ef, list);
  }
  const paths = EF_ORDER.filter((ef) => byEf.has(ef))
    .map((ef) => {
      const width =
        rank(ef) >= rank("EF3") ? 2.4 : rank(ef) === rank("EF2") ? 1.7 : 1.2;
      return `<path d="${byEf.get(ef)!.join("")}" stroke="${pick(colors, `ef:${ef}`, EF_COLORS[ef])}" stroke-width="${width}"/>`;
    })
    .join("");
  const label = state
    ? `${stateName(state)} tornado tracks`
    : "U.S. tornado tracks";
  return `<svg class="map" viewBox="${view}" role="img" aria-label="${esc(label)}"><path class="land" d="${stateOutlines()}"/><g class="trk">${paths}</g></svg>`;
}

/** The legend row: one dot per rating that appears, in order. */
export function legend(tracks: Track[], colors: Colors) {
  const have = new Set(tracks.map((t) => t.ef));
  return EF_ORDER.filter((ef) => have.has(ef))
    .map(
      (ef) =>
        `<span class="lg"><i style="background:${pick(colors, `ef:${ef}`, EF_COLORS[ef])}"></i>${ef === "EFU" ? "Unrated" : ef}</span>`,
    )
    .join("");
}

/** CSS the history widget adds to the shared embed shell. The map panel stays dark in both themes so pale ratings stay readable. */
export const HISTORY_CSS = `.map{display:block;width:100%;height:auto;max-height:260px;border-radius:10px;background:#0b0f17}
.land{fill:#121826;stroke:#2a3550;stroke-width:.8;vector-effect:non-scaling-stroke}
.trk path{fill:none;stroke-linecap:round;stroke-linejoin:round;vector-effect:non-scaling-stroke}
.stats{display:grid;grid-template-columns:repeat(4,1fr);gap:6px}.stats span{display:grid;gap:1px;padding:6px 8px;border:1px solid var(--line);border-radius:10px}
.stats b{font-size:16px;font-variant-numeric:tabular-nums}.stats small{color:var(--muted);font-size:10px;text-transform:uppercase;letter-spacing:.06em}
.lgs{display:flex;flex-wrap:wrap;gap:4px 10px}.lg{display:inline-flex;align-items:center;gap:4px;font-size:11px;color:var(--muted)}.lg i{width:9px;height:9px;border-radius:50%;box-shadow:0 0 0 1px var(--line)}`;
