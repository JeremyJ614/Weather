/**
 * What the Breaking Warning Card (Z2 21) needs from the warnings feed: which warning to show,
 * where it sits on the map, and the words under it.
 */
export type Warn = {
  id: string;
  event: string;
  headline: string;
  area: string;
  states: string[];
  severity: string;
  sent: string;
  expires: string;
  sender: string;
  color: string;
  rank: number;
  tags: string[];
  pds: boolean;
  /** The polygon as an Albers path; empty for a warning given by zones. */
  d: string;
};

const KINDS: Record<string, (w: Warn) => boolean> = {
  tor: (w) => w.event === "Tornado Warning",
  svr: (w) => w.event === "Severe Thunderstorm Warning",
  ff: (w) => w.event === "Flash Flood Warning",
  // Any warning with a drawn polygon (the storm based ones).
  storm: (w) => /warning/i.test(w.event) && !!w.d,
  auto: () => true,
};

/** The most dangerous live warning of a kind: by the feed's own ranking, a drawn polygon and a PDS first, newest first. */
export function pickWarning(
  items: Warn[],
  kind: string,
  /** Only warnings the map can show (the lower 48). */
  placed: (w: Warn) => boolean = () => true,
  now = Date.now(),
) {
  const ok = KINDS[kind] ?? KINDS.auto;
  const live = items.filter((w) => {
    const exp = Date.parse(w.expires);
    return ok(w) && placed(w) && (!Number.isFinite(exp) || exp > now);
  });
  live.sort(
    (a, b) =>
      a.rank - b.rank ||
      Number(!!b.d) - Number(!!a.d) ||
      Number(b.pds) - Number(a.pds) ||
      Date.parse(b.sent) - Date.parse(a.sent),
  );
  return live[0] ?? null;
}

/** Left, top, right and bottom of an Albers path's points. */
export function pathBox(d: string): [number, number, number, number] | null {
  const n = d.match(/-?\d+(?:\.\d+)?/g);
  if (!n || n.length < 4) return null;
  const b: [number, number, number, number] = [
    Infinity,
    Infinity,
    -Infinity,
    -Infinity,
  ];
  for (let i = 0; i + 1 < n.length; i += 2) {
    const x = +n[i];
    const y = +n[i + 1];
    b[0] = Math.min(b[0], x);
    b[1] = Math.min(b[1], y);
    b[2] = Math.max(b[2], x);
    b[3] = Math.max(b[3], y);
  }
  return b;
}

/** The time as the issuing office wrote it ("9:45 PM"), and its zone when the headline names one. */
export function localClock(iso: string, headline: string) {
  const m = /T(\d{2}):(\d{2})/.exec(iso);
  if (!m) return "";
  const h = +m[1];
  const zone =
    /\d{1,2}:\d{2}\s?[AP]M\s([A-Z]{2,4})\b/.exec(headline)?.[1] ?? "";
  const t = `${h % 12 || 12}:${m[2]} ${h < 12 ? "AM" : "PM"}`;
  return zone ? `${t} ${zone}` : t;
}

/** The weekday of the office's own date, for an expiry that falls on another day than the issue. */
export function localDay(iso: string) {
  const m = /^(\d{4})-(\d{2})-(\d{2})/.exec(iso);
  if (!m) return "";
  return ["SUN", "MON", "TUE", "WED", "THU", "FRI", "SAT"][
    new Date(Date.UTC(+m[1], +m[2] - 1, +m[3])).getUTCDay()
  ];
}

/** What to do, in the National Weather Service's own plain words. */
export function advice(event: string): { big: string; small: string } {
  if (event === "Tornado Warning")
    return {
      big: "TAKE COVER NOW",
      small: "Go to the lowest floor, an inside room, away from windows",
    };
  if (event === "Severe Thunderstorm Warning")
    return {
      big: "MOVE INDOORS",
      small: "Damaging wind and large hail. Stay away from windows",
    };
  if (event === "Flash Flood Warning")
    return {
      big: "TURN AROUND, DON'T DROWN",
      small: "Get to higher ground now. Never drive through flood water",
    };
  if (/flood/i.test(event))
    return {
      big: "AVOID FLOODED ROADS",
      small: "Water rising. Move to higher ground if told to",
    };
  if (/winter|blizzard|ice|snow/i.test(event))
    return {
      big: "TRAVEL IS DANGEROUS",
      small: "Delay trips if you can. Carry a winter kit if you must go",
    };
  if (/wind|gale|storm/i.test(event))
    return {
      big: "SECURE LOOSE ITEMS",
      small: "Damaging wind. Stay away from trees and power lines",
    };
  if (/heat/i.test(event))
    return {
      big: "LIMIT TIME OUTSIDE",
      small: "Drink water, rest in the shade and check on neighbors",
    };
  return {
    big: "STAY ALERT",
    small: "Follow your local officials and the National Weather Service",
  };
}
