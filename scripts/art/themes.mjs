/**
 * Draws the page art of two themes (upgrade 10.2) into public/themes: the engraved star chart of
 * Midnight Almanac, from real star positions, and the frost of Deep Freeze, grown branch by branch.
 * Run it only to change the art: node scripts/art/themes.mjs
 */
import { writeFileSync } from "node:fs";
import sharp from "sharp";

/* ---------- Midnight Almanac: the northern sky, pole in the middle */
// Name: right ascension (hours), declination (degrees), size.
const S = {
  dubhe: [11.06, 61.75, 3],
  merak: [11.03, 56.38, 2.4],
  phecda: [11.9, 53.69, 2.4],
  megrez: [12.26, 57.03, 1.8],
  alioth: [12.9, 55.96, 3],
  mizar: [13.4, 54.93, 2.5],
  alkaid: [13.79, 49.31, 2.9],
  polaris: [2.53, 89.26, 2.8],
  yildun: [17.54, 86.59, 1.4],
  epsUmi: [16.77, 82.04, 1.4],
  zetUmi: [15.73, 77.79, 1.4],
  kochab: [14.85, 74.16, 2.6],
  pherkad: [15.35, 71.83, 1.9],
  etaUmi: [16.29, 75.76, 1.2],
  caph: [0.15, 59.15, 2.4],
  schedar: [0.675, 56.54, 2.5],
  gamCas: [0.945, 60.72, 2.5],
  ruchbah: [1.43, 60.24, 2.1],
  segin: [1.907, 63.67, 1.6],
  deneb: [20.69, 45.28, 3.4],
  sadr: [20.37, 40.26, 2.4],
  gienah: [20.77, 33.97, 2.2],
  delCyg: [19.75, 45.13, 2],
  albireo: [19.51, 27.96, 1.9],
  vega: [18.615, 38.78, 4.2],
  sheliak: [18.83, 33.36, 1.7],
  sulafat: [18.98, 32.69, 1.8],
  altair: [19.846, 8.87, 3.6],
  tarazed: [19.77, 10.61, 2],
  alshain: [19.92, 6.41, 1.6],
  betelgeuse: [5.919, 7.41, 3.9],
  rigel: [5.242, -8.2, 4.1],
  bellatrix: [5.418, 6.35, 2.7],
  mintaka: [5.533, -0.3, 2.3],
  alnilam: [5.604, -1.2, 2.6],
  alnitak: [5.679, -1.94, 2.5],
  saiph: [5.796, -9.67, 2.4],
  aldebaran: [4.599, 16.51, 3.5],
  elnath: [5.438, 28.61, 2.7],
  zetTau: [5.627, 21.14, 1.8],
  alcyone: [3.79, 24.1, 2.2],
  gamTau: [4.33, 15.63, 1.6],
  capella: [5.278, 46, 4],
  menkalinan: [5.992, 44.95, 2.5],
  theAur: [5.995, 37.21, 2],
  iotAur: [4.95, 33.17, 2],
  castor: [7.577, 31.89, 3],
  pollux: [7.755, 28.03, 3.4],
  alhena: [6.63, 16.4, 2.5],
  mebsuta: [6.73, 25.13, 1.8],
  tejat: [6.38, 22.51, 1.9],
  wasat: [7.335, 21.98, 1.6],
  procyon: [7.655, 5.22, 3.8],
  gomeisa: [7.45, 8.29, 1.9],
  sirius: [6.752, -16.72, 5],
  regulus: [10.14, 11.97, 3.2],
  etaLeo: [10.12, 16.76, 1.6],
  algieba: [10.33, 19.84, 2.5],
  zetLeo: [10.28, 23.42, 1.6],
  muLeo: [9.88, 26, 1.5],
  epsLeo: [9.76, 23.77, 1.9],
  zosma: [11.235, 20.52, 2.1],
  chertan: [11.237, 15.43, 1.8],
  denebola: [11.82, 14.57, 2.5],
  arcturus: [14.261, 19.18, 4.3],
  izar: [14.75, 27.07, 2.3],
  delBoo: [15.258, 33.31, 1.6],
  nekkar: [15.03, 40.39, 1.6],
  seginus: [14.535, 38.31, 1.8],
  muphrid: [13.911, 18.4, 2],
  alphecca: [15.578, 26.71, 2.4],
  betCrb: [15.46, 29.1, 1.4],
  gamCrb: [15.71, 26.3, 1.4],
  etaHer: [16.715, 38.92, 1.6],
  zetHer: [16.688, 31.6, 2],
  epsHer: [17.005, 30.93, 1.5],
  piHer: [17.25, 36.81, 1.7],
  alpheratz: [0.14, 29.09, 2.7],
  mirach: [1.162, 35.62, 2.6],
  almach: [2.065, 42.33, 2.5],
  scheat: [23.063, 28.08, 2.4],
  markab: [23.079, 15.21, 2.4],
  algenib: [0.2206, 15.18, 2.1],
  enif: [21.736, 9.88, 2.3],
  mirfak: [3.405, 49.86, 2.7],
  algol: [3.136, 40.96, 2.4],
  gamPer: [3.08, 53.5, 1.7],
  delPer: [3.715, 47.79, 1.7],
  epsPer: [3.964, 40.01, 1.7],
  zetPer: [3.902, 31.88, 1.8],
  alderamin: [21.31, 62.59, 2.3],
  alfirk: [21.478, 70.56, 1.7],
  errai: [23.656, 77.63, 1.7],
  iotCep: [22.828, 66.2, 1.5],
  zetCep: [22.18, 58.2, 1.6],
  eltanin: [17.943, 51.49, 2.4],
  rastaban: [17.507, 52.3, 2],
  xiDra: [17.892, 56.87, 1.3],
  delDra: [19.209, 67.66, 1.8],
  zetDra: [17.146, 65.71, 1.7],
  etaDra: [16.4, 61.51, 1.9],
  iotDra: [15.415, 58.97, 1.7],
  thuban: [14.073, 64.38, 1.5],
};
const FIGURES = [
  "dubhe merak phecda megrez dubhe",
  "megrez alioth mizar alkaid",
  "polaris yildun epsUmi zetUmi kochab pherkad etaUmi zetUmi",
  "caph schedar gamCas ruchbah segin",
  "deneb sadr albireo",
  "gienah sadr delCyg",
  "vega sheliak sulafat vega",
  "tarazed altair alshain",
  "betelgeuse alnitak saiph rigel mintaka bellatrix betelgeuse",
  "alnitak alnilam mintaka",
  "elnath aldebaran gamTau",
  "aldebaran zetTau",
  "gamTau alcyone",
  "capella menkalinan theAur elnath iotAur capella",
  "castor mebsuta tejat",
  "pollux wasat alhena",
  "castor pollux",
  "procyon gomeisa",
  "regulus etaLeo algieba zetLeo muLeo epsLeo",
  "algieba zosma denebola chertan regulus",
  "zosma chertan",
  "muphrid arcturus izar delBoo nekkar seginus arcturus",
  "betCrb alphecca gamCrb",
  "etaHer zetHer epsHer piHer etaHer",
  "alpheratz scheat markab algenib alpheratz mirach almach",
  "markab enif",
  "gamPer mirfak delPer epsPer zetPer",
  "mirfak algol",
  "alderamin alfirk errai iotCep zetCep alderamin",
  "eltanin rastaban xiDra eltanin",
  "xiDra delDra zetDra etaDra iotDra thuban",
];
const R = 392;
const at = (ra, dec) => {
  const r = ((90 - dec) / 112) * R;
  const a = (ra / 24) * Math.PI * 2 - Math.PI / 2;
  return [500 - r * Math.cos(a), 500 + r * Math.sin(a)].map(
    (v) => +v.toFixed(1),
  );
};
const ring = (r, w, o, more = "") =>
  `<circle cx="500" cy="500" r="${r}" stroke-width="${w}" opacity="${o}" ${more}/>`;
const dash = (n, on) => `pathLength="${n}" stroke-dasharray="${on} ${1 - on}"`;
const ecliptic = Array.from({ length: 73 }, (_, i) => {
  const l = (i * 5 * Math.PI) / 180;
  const e = (23.44 * Math.PI) / 180;
  const ra =
    (Math.atan2(Math.cos(e) * Math.sin(l), Math.cos(l)) * 12) / Math.PI;
  return at(
    (ra + 24) % 24,
    (Math.asin(Math.sin(e) * Math.sin(l)) * 180) / Math.PI,
  ).join(" ");
}).join("L");
const hours = Array.from({ length: 12 }, (_, i) => {
  const [a, b] = [at(i * 2, 78), at(i * 2, -22)];
  return `M${a.join(" ")}L${b.join(" ")}`;
}).join("");
const months =
  "JANUARY FEBRUARY MARCH APRIL MAY JUNE JULY AUGUST SEPTEMBER OCTOBER NOVEMBER DECEMBER".split(
    " ",
  );
// Each month sits by the stars that stand due south at midnight in the middle of it, as on a planisphere.
const START = -9.8;
const MID = [16, 45, 75, 105, 136, 166, 197, 228, 258, 289, 319, 350];
const label = months
  .map((m, i) => {
    const deg = (-(MID[i] - 80) / 365.25) * 360;
    const share = ((((deg - START) % 360) + 360) % 360) / 3.6;
    return `<text><textPath href="#m" startOffset="${share.toFixed(2)}%">${m}</textPath></text>`;
  })
  .join("");
const foot = (r, d) =>
  [
    500 - r * Math.sin((d * Math.PI) / 180),
    500 + r * Math.cos((d * Math.PI) / 180),
  ]
    .map((v) => v.toFixed(1))
    .join(" ");
const lines = FIGURES.map(
  (f) =>
    "M" +
    f
      .split(" ")
      .map((k) => at(S[k][0], S[k][1]).join(" "))
      .join("L"),
).join("");
const star = ([ra, dec, s]) => {
  const [x, y] = at(ra, dec);
  if (s < 3.3)
    return `<circle cx="${x}" cy="${y}" r="${(s * 0.72).toFixed(2)}"/>`;
  // The brightest get the engraver's eight points.
  const p = Array.from({ length: 16 }, (_, i) => {
    const r = i % 2 ? s * 0.62 : i % 4 ? s * 1.5 : s * 2.5;
    const a = (i / 16) * Math.PI * 2;
    return `${(x + r * Math.sin(a)).toFixed(1)} ${(y - r * Math.cos(a)).toFixed(1)}`;
  });
  return `<path d="M${p.join("L")}Z"/>`;
};
writeFileSync(
  "public/themes/almanac.svg",
  `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 1000 1000" fill="none" stroke="#d2a45a"><defs><path id="m" d="M${foot(426, START)}A426 426 0 0 1 ${foot(426, START + 180)}A426 426 0 0 1 ${foot(426, START)}"/></defs>
${ring(492, 2.2, 0.42)}${ring(485, 0.8, 0.36)}${ring(478, 9, 0.3, dash(360, 0.16))}${ring(474, 17, 0.36, dash(36, 0.018))}${ring(446, 0.8, 0.34)}${ring(414, 1.6, 0.4)}${ring(408, 0.7, 0.32)}${ring(400, 11, 0.32, dash(144, 0.07))}${ring(392, 0.8, 0.34)}
${[60, 30, 0].map((d) => ring((((90 - d) / 112) * R).toFixed(1), d ? 0.7 : 1.1, d ? 0.2 : 0.3, d ? 'stroke-dasharray="3 5"' : "")).join("")}
<path d="${hours}" stroke-width="0.6" opacity="0.16"/><path d="M${ecliptic}" stroke-width="1.1" stroke-dasharray="9 4 1.5 4" opacity="0.34"/>
<path d="${lines}" stroke-width="1.05" opacity="0.4" stroke-linejoin="round"/>
<g fill="#ecd9a8" stroke="none" opacity="0.62">${Object.values(S).map(star).join("")}</g>
<g fill="#d2a45a" stroke="none" opacity="0.5" font-family="Georgia,'Times New Roman',serif" font-size="17" letter-spacing="5" text-anchor="middle">${label}</g></svg>
`,
);

/* ---------- Deep Freeze: feathers of frost from the corners */
let seed = 1;
const rnd = () => (seed = (seed * 16807) % 2147483647) / 2147483647;
const near = (a, b) => a + (b - a) * rnd();
/** One feather: a bending stem with barbs on both sides, and smaller barbs on those. */
function feather(out, x, y, dir, len, deep) {
  const n = Math.max(3, Math.round(len / [13, 10, 7][deep]));
  const bend = near(-0.03, 0.03) * [1, 1.5, 1][deep];
  const pts = [[x, y]];
  const lean = near(0.72, 1);
  for (let i = 1; i <= n; i++) {
    dir += bend + near(-0.02, 0.02);
    x += Math.cos(dir) * (len / n);
    y += Math.sin(dir) * (len / n);
    pts.push([x, y]);
    const k = i / n;
    if (deep >= 2 || i < 2) continue;
    const reach =
      len *
      (deep ? 0.34 : 0.4) *
      Math.sin(Math.PI * Math.min(1, k * 0.92 + 0.1)) ** 0.7 *
      (1 - k * 0.45);
    for (const side of [-1, 1])
      if (rnd() < (deep ? 0.8 : 0.86) && reach > 5)
        feather(
          out,
          x,
          y,
          dir + side * lean * near(0.86, 1.1),
          reach * near(0.35, 1.15),
          deep + 1,
        );
  }
  out[deep].push(
    "M" + pts.map((p) => p.map((v) => v.toFixed(1)).join(" ")).join("L"),
  );
}
async function frost(file, s, w, h, stems) {
  seed = s;
  const out = [[], [], []];
  for (const [x, y, d, l] of stems) feather(out, x, y, d, l, 0);
  const draw = (o, more = "") =>
    `<g fill="none" stroke-linecap="round" ${more}>${out
      .map(
        (p, i) =>
          `<path d="${p.join("")}" stroke="${["#eafaff", "#bfefff", "#8fdcff"][i]}" stroke-width="${[2.1, 1.15, 0.7][i]}" opacity="${o[i]}"/>`,
      )
      .join("")}</g>`;
  // Where the ice catches light.
  const sparks = out[1]
    .concat(out[0])
    .filter(() => rnd() < 0.09)
    .map((p) => p.split("L").pop().split(" "));
  const shine = sparks
    .map(
      ([x, y]) =>
        `<circle cx="${x}" cy="${y}" r="${near(0.6, 1.7).toFixed(1)}"/>`,
    )
    .join("");
  // Ice is thickest where it grew from and thins toward its tips.
  const [cx, cy] = [stems[0][0] / w, stems[0][1] / h];
  const svg = `<svg xmlns="http://www.w3.org/2000/svg" width="${w}" height="${h}"><defs><radialGradient id="f" cx="${cx}" cy="${cy}" r="1.02"><stop offset="0" stop-color="#fff"/><stop offset="0.45" stop-color="#fff" stop-opacity="0.66"/><stop offset="1" stop-color="#fff" stop-opacity="0"/></radialGradient><mask id="k"><rect width="100%" height="100%" fill="url(#f)"/></mask><radialGradient id="h" cx="${cx}" cy="${cy}" r="0.6"><stop offset="0" stop-color="#9fe6ff" stop-opacity="0.2"/><stop offset="1" stop-color="#9fe6ff" stop-opacity="0"/></radialGradient><filter id="b"><feGaussianBlur stdDeviation="5"/></filter></defs><rect width="100%" height="100%" fill="url(#h)"/><g mask="url(#k)">${draw([0.5, 0.34, 0.2], 'filter="url(#b)"')}${draw([0.6, 0.46, 0.34])}<g fill="#fff" opacity="0.8">${shine}</g></g></svg>`;
  const info = await sharp(Buffer.from(svg))
    .webp({ quality: 30, alphaQuality: 50, effort: 6 })
    .toFile(`public/themes/${file}`);
  console.log(file, info.size);
}
const { PI } = Math;
await frost("frost-left.webp", 90, 560, 700, [
  [0, 700, -PI * 0.3, 560],
  [0, 660, -PI * 0.47, 520],
  [40, 700, -PI * 0.16, 460],
  [0, 700, -PI * 0.38, 400],
  [0, 700, -PI * 0.06, 360],
  [0, 470, -PI * 0.33, 260],
  [0, 300, -PI * 0.4, 210],
  [250, 700, -PI * 0.36, 230],
  [390, 700, -PI * 0.42, 150],
]);
await frost("frost-right.webp", 512, 560, 700, [
  [560, 700, -PI * 0.69, 560],
  [560, 650, -PI * 0.54, 520],
  [510, 700, -PI * 0.85, 450],
  [560, 700, -PI * 0.61, 420],
  [560, 700, -PI * 0.95, 340],
  [560, 450, -PI * 0.68, 260],
  [560, 270, -PI * 0.6, 200],
  [310, 700, -PI * 0.63, 230],
  [170, 700, -PI * 0.57, 150],
]);
