import type { Report } from "@/lib/warnings/reports";
import type { ChaseDay } from "./engine";
import { paidOff, payoffs } from "./grading";
import { pathsOf, scansOf } from "./scans";
import { nearTarget, type VerifyDay, type VLeg, type VLook } from "./verify";

/**
 * The outlook's log as the "How Close Was It?" videos read it (ZW5): every look at the day, what
 * came near each spot while it was the target, and for each retarget whether going there paid.
 */
export function looksOf(
  cd: Pick<ChaseDay, "generated" | "targets" | "earlier" | "scans">,
  d: Pick<VerifyDay, "reports" | "warnings" | "tracks">,
  raw: Report[],
): { looks: VLook[]; paths: VLeg[][] } {
  const log = scansOf(cd).map((s) => ({ ...s, picks: s.picks.slice(0, 2) }));
  const paid = payoffs(log, raw);
  const at = log.map((s) => Date.parse(s.at));
  const near = (p: { lat: number; lon: number }, from: number, to: number) =>
    nearTarget((ms) => (ms >= from && ms < to ? p : null), d);
  const ms = (x: number) => (Number.isFinite(x) ? x : null);
  return {
    looks: log.map((s, i) => ({
      t: at[i],
      spots: s.picks.map((p) => ({
        place: p.place,
        lat: p.lat,
        lon: p.lon,
        peak: p.peak,
        score: p.score,
        cat: p.cat,
        torn: p.torn,
        cape: p.cape,
        srh: p.srh,
        shear: p.shear,
        storms: p.storms,
        dew: p.dew,
        stp: p.stp,
        bust: p.bust,
        mode: p.mode,
        near: near(p, i ? at[i] : -Infinity, at[i + 1] ?? Infinity),
      })),
      moves: s.moves.slice(0, 2).map(({ from, mi, dir, moved, why }, k) => {
        const got = paid.find((x) => x.look === i)?.picks[k];
        const old = log[i - 1]?.picks[from];
        return {
          from,
          mi,
          dir,
          moved,
          why,
          ...(moved && got && old
            ? {
                after: {
                  was: near(old, at[i], got.until),
                  now: near(s.picks[k], at[i], got.until),
                  paid: paidOff(got.was, got.now),
                },
              }
            : {}),
        };
      }),
    })),
    paths: pathsOf(log).map((path) =>
      path.map(({ place, lat, lon, from, to }) => ({
        place,
        lat,
        lon,
        from: ms(from),
        to: ms(to),
      })),
    ),
  };
}
