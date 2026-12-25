import type { ReactNode } from "react";
import type { Kind } from "@/lib/pages/blocks";

const L = (y: number, w: number, x = 10, h = 3) => (
  <rect key={`${x},${y}`} x={x} y={y} width={w} height={h} rx={h / 2} />
);
const Box = (x: number, y: number, w: number, h: number, r = 4) => (
  <rect
    key={`b${x},${y}`}
    x={x}
    y={y}
    width={w}
    height={h}
    rx={r}
    data-soft=""
  />
);
const DRAW: Record<Kind, ReactNode> = {
  hero: [
    Box(3, 3, 74, 48, 6),
    L(20, 42, 10, 7),
    L(31, 28, 10, 7),
    <rect key="p" x="10" y="42" width="18" height="5" rx="2.5" data-lit="" />,
  ],
  text: [L(8, 34, 10, 5), L(19, 60), L(26, 56), L(33, 60), L(40, 38)],
  cards: [3, 29, 55].flatMap((x) => [
    Box(x, 8, 22, 38),
    <circle key={`c${x}`} cx={x + 7} cy="17" r="3" data-lit="" />,
    L(26, 14, x + 4),
    L(32, 10, x + 4, 2),
  ]),
  pic: [
    Box(6, 6, 68, 42, 6),
    <circle key="s" cx="58" cy="17" r="4.5" data-lit="" />,
    <path key="m" d="M8 45 28 22l13 14 9-9 22 18Z" />,
  ],
  gallery: [
    Box(5, 6, 34, 42),
    Box(42, 6, 16, 20),
    Box(60, 6, 16, 20),
    Box(42, 28, 16, 20),
    Box(60, 28, 16, 20),
    <path key="m" d="M7 46 19 28l8 9 5-5 5 14Z" />,
  ],
  steps: [
    <rect key="v" x="14" y="10" width="1.6" height="34" data-lit="" />,
    ...[11, 27, 43].flatMap((y, i) => [
      <circle key={`c${y}`} cx="15" cy={y} r="5" data-ring="" />,
      L(y - 3, 40 - i * 7, 28),
      L(y + 2, 28, 28, 2),
    ]),
  ],
  numbers: [6, 43].flatMap((x, i) => [
    Box(x, 8, 32, 38),
    <text key={`t${x}`} x={x + 16} y="29" textAnchor="middle" data-lit="">
      {["98°", "12"][i]}
    </text>,
    L(36, 16, x + 8, 2.4),
  ]),
  faq: [9, 23, 37].flatMap((y, i) => [
    L(y, 44 - i * 8, 10, 4),
    <path key={`a${y}`} d={`m62 ${y}  4 4 4-4`} data-line="" />,
    <rect key={`l${y}`} x="10" y={y + 8} width="60" height="1" data-soft="" />,
  ]),
  quote: [
    <text key="q" x="14" y="37" data-lit="" data-big="">
      “
    </text>,
    L(20, 40, 28, 5),
    L(30, 32, 28, 5),
    L(41, 16, 28, 2.4),
  ],
  callout: [
    Box(5, 11, 70, 32, 6),
    <rect key="b" x="5" y="11" width="4" height="32" rx="2" data-lit="" />,
    L(20, 48, 17),
    L(27, 50, 17),
    L(34, 26, 17),
  ],
  buttons: [
    <rect key="a" x="6" y="18" width="33" height="17" rx="7" data-ring="" />,
    L(25, 17, 14),
    Box(43, 18, 31, 17, 7),
    L(25, 15, 51),
  ],
  video: [
    Box(6, 6, 68, 42, 6),
    <circle key="c" cx="40" cy="27" r="11" data-ring="" />,
    <path key="p" d="m37 21.5 9 5.5-9 5.5Z" data-lit="" />,
  ],
  line: [
    <rect key="l" x="6" y="26.5" width="26" height="1.4" />,
    <rect key="r" x="48" y="26.5" width="26" height="1.4" />,
    <path key="b" d="m42 17-8 11h5l-1 9 8-12h-5Z" data-lit="" />,
  ],
};

/** A small drawing of what a block looks like. */
export const Sketch = ({ t }: { t: Kind }) => (
  <svg viewBox="0 0 80 54" aria-hidden>
    {DRAW[t]}
  </svg>
);
