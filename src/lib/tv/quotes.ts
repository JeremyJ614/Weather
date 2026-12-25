/**
 * The sentences of a forecaster's text worth putting on a poster, best first (Storm Quote Card,
 * upgrade 12.2). Pure, so it is tested. A good line is a whole thought in plain words: jargon,
 * clock codes and half sentences lose, strong plain weather words win.
 */
const JARGON =
  /\b(\d+\s?MB|mb\b|CAPE|MLCAPE|MUCAPE|SBCAPE|SRH|PWAT|PoPs?|QPF|NBM|HREF|HRRR|GFS|NAM|ECMWF|ensembles?|shortwave|short-wave|vorticity|isentropic|upper[- ]level|mid-level|midlevel|low-level|trough|ridg(?:e|ing)|advection|subsidence|inversion|boundary layer|lapse rates?|hodographs?|guidance|deterministic|synoptic|anticyclone|z\b|UTC|kts?|knots?|MVFR|VFR|IFR|dewpoints?|convective|mesoscale|frontogenesis|percentiles?|D\d|Day \d)\b/gi;
const STRONG =
  /\b(historic|record|dangerous|life-threatening|deadly|severe|tornado(?:es)?|blizzard|heavy|significant|major|powerful|strong|potent|damaging|extreme|bitter|brutal|rare|unseasonabl[ey]|anomalous(?:ly)?|flash flood(?:ing)?|hurricane|ice|snow|thunderstorms?|wildfires?|heat|cold|gusty|howling|christmas|holiday|weekend|warm(?:th)?|frost|freeze|sweep(?:ing)?|plung(?:e|ing)|roar(?:ing)?)\b/gi;

export function quotes(raw: string): string[] {
  const text = raw
    .replace(/\r/g, "")
    // A word split over two lines keeps its hyphen, not the break; list numbers go.
    .replace(/([a-z])- ?\n(?=[a-z])/g, "$1-")
    .replace(/(^|\s)\d\.\s+(?=[A-Z])/g, "$1\n\n")
    .replace(/\n\$\$[\s\S]*$/, "")
    // A local office's parts for pilots, boats and record keepers are not for a poster.
    .split(/\n&&/)
    .filter(
      (x) =>
        !/^\s*\.(AVIATION|MARINE|BEACH|CLIMATE|HYDRO|FIRE|TIDE|COASTAL|EQUIPMENT|[A-Z]{3} WATCHES|WHAT HAS CHANGED)/m.test(
          x,
        ),
    )
    .join("\n\n")
    .replace(/^\.[A-Z][^\n]*?\.\.\./gm, "\n\n")
    .replace(/https?:\S+/g, "");
  const seen = new Set<string>();
  const all: { s: string; score: number; i: number }[] = [];
  const add = (one: string, bonus: number) => {
    const s = one.replace(/\s+/g, " ").trim();
    const key = s.toLowerCase();
    if (s.length < 46 || s.length > 230 || seen.has(key)) return;
    if (
      !/^[A-Z]/.test(s) ||
      !/[.!?]$/.test(s) ||
      /[:/[\]*=]|\.\.\.|\(\w+\)/.test(s)
    )
      return;
    if (s === s.toUpperCase()) return;
    seen.add(key);
    const bad = (s.match(JARGON) ?? []).length;
    const good = new Set((s.match(STRONG) ?? []).map((x) => x.toLowerCase()))
      .size;
    const length =
      s.length < 80
        ? (s.length - 46) / 34
        : s.length > 165
          ? (230 - s.length) / 65
          : 1;
    const back =
      /^(This|These|That|Those|It|They|Such|Some areas|However|Elsewhere|As this|In fact)\b/.test(
        s,
      )
        ? 1.6
        : 0;
    all.push({
      s,
      score:
        good * 1.1 +
        length * 1.8 +
        bonus -
        bad * 2.6 -
        back -
        (/\d/.test(s) ? 0.3 : 0),
      i: all.length,
    });
  };
  // Headlines the desk sets between dots: "...Heavy snow for the Cascades...".
  for (const m of text.matchAll(/^\.\.\.([\s\S]+?)\.\.\.\s*$/gm)) {
    const s = m[1].replace(/\s+/g, " ").trim();
    if (s.split(" ").length > 6 && s !== s.toUpperCase()) add(`${s}.`, 0.5);
  }
  const body = text.replace(/^\.\.\.([\s\S]+?)\.\.\.\s*$/gm, "\n\n");
  for (const para of body.split(/\n\s*\n/)) {
    const p = para.replace(/\s+/g, " ").trim();
    if (/^(Valid|NWS|FXUS|ACUS|\.\.)/.test(p)) continue;
    // "U.S." and "6 a.m." do not end a sentence.
    const safe = p
      .replace(/\b([A-Za-z])\.([A-Za-z])\.(?=\s+[a-z(])/g, "$1\u0001$2\u0001")
      .replace(/\b(St|Mt|Ft|Dr)\.\s/g, "$1\u0001 ");
    safe
      .replace(/([.!?])\s+(?=[A-Z\d])/g, "$1\n")
      .split("\n")
      .forEach((x, i) => add(x.replace(/\u0001/g, "."), i ? 0 : 0.6));
  }
  return all.sort((a, b) => b.score - a.score || a.i - b.i).map((x) => x.s);
}
