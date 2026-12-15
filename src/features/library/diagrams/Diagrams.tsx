"use client";

/**
 * Small looping diagrams for the most searched glossary terms (W5-16). Plain
 * SVG with CSS keyframes: no library, paused off screen and for reduced
 * motion. Reusable anywhere a term is explained (Academy too).
 */
import { useEffect, useRef, type ReactNode } from "react";
import s from "./Diagrams.module.css";

/** Animation helper: classes plus the attribute the stylesheet keys on. */
const a = (...n: string[]) => ({
  className: n.map((x) => s[x] ?? x).join(" "),
  "data-a": "",
});
const Ground = () => <path d="M8 80H152" className={s.ink} />;
const Cloud = ({ x, y, k = 1 }: { x: number; y: number; k?: number }) => (
  <path
    transform={`translate(${x} ${y}) scale(${k})`}
    d="M-16 6a8 8 0 0 1 4-12a9 9 0 0 1 15-4a8 8 0 0 1 13 6a6 6 0 0 1 0 10z"
    className={s.cloud}
  />
);
const Up = ({ x, y, h = 14 }: { x: number; y: number; h?: number }) => (
  <path d={`M${x} ${y}v-${h}m-4 5l4-5l4 5`} className={s.lit} />
);
const Down = ({ x, y, h = 14 }: { x: number; y: number; h?: number }) => (
  <path d={`M${x} ${y}v${h}m-4 -5l4 5l4 -5`} className={s.coldS} />
);
const Right = ({
  x,
  y,
  w = 18,
  c = "lit",
}: {
  x: number;
  y: number;
  w?: number;
  c?: string;
}) => <path d={`M${x} ${y}h${w}m-5 -4l5 4l-5 4`} className={s[c]} />;
/** Labels right of center hug the right edge so they never run off the figure. */
const Label = ({
  x,
  y,
  children,
}: {
  x: number;
  y: number;
  children: ReactNode;
}) =>
  x > 90 ? (
    <text x={155} y={y} textAnchor="end">
      {children}
    </text>
  ) : (
    <text x={x} y={y}>
      {children}
    </text>
  );
const Tower = ({ x = 80, top = 18 }: { x?: number; top?: number }) => (
  <path
    d={`M${x - 18} 62c-4-10 2-18 8-20c0-12 6-${40 - top} 10-${42 - top}c4 2 10 ${22 - top} 10 ${42 - top}c6 2 12 10 8 20z`}
    className={s.cloud}
  />
);
const Anvil = ({ x = 80, y = 18 }: { x?: number; y?: number }) => (
  <path
    d={`M${x - 34} ${y}q34-10 70 0q-6 6-24 6h-22q-18 0-24-6z`}
    className={s.cloud}
  />
);
const Rain = ({ x, n = 4, y = 64 }: { x: number; n?: number; y?: number }) => (
  <g>
    {Array.from({ length: n }, (_, i) => (
      <path
        key={i}
        d={`M${x + i * 6} ${y}l-2 7`}
        {...a("a-fall", `a-d${(i % 3) + 1}`)}
        stroke="var(--rain)"
        strokeWidth={1.2}
        strokeLinecap="round"
      />
    ))}
  </g>
);

const D: Record<string, () => ReactNode> = {
  CAPE: () => (
    <>
      <path d="M40 82L70 10" className={s.ink} />
      <path d="M40 82Q66 46 96 12" className={s.lit} />
      <path
        d="M52 56Q66 46 96 12L70 10L52 56z"
        opacity={0.18}
        {...a("litF", "a-pulse")}
      />
      <circle cx={60} cy={60} r={3} {...a("litF", "a-rise")} />
      <Label x={100} y={20}>
        PARCEL
      </Label>
      <Label x={20} y={20}>
        AIR AROUND
      </Label>
    </>
  ),
  CIN: () => (
    <>
      <Ground />
      <path d="M20 46H140" {...a("warmS", "a-pulse")} />
      <Label x={110} y={42}>
        THE CAP
      </Label>
      <clipPath id="cin-clip">
        <rect x={0} y={47} width={160} height={40} />
      </clipPath>
      <g clipPath="url(#cin-clip)">
        <circle cx={60} cy={76} r={4} {...a("litF", "a-rise")} />
        <circle cx={90} cy={76} r={4} {...a("litF", "a-rise", "a-d2")} />
      </g>
      <Cloud x={80} y={30} k={0.7} />
    </>
  ),
  "Lapse Rate": () => (
    <>
      <path d="M24 82V10" className={s.ink} />
      <path d="M40 78L120 16" {...a("lit", "a-draw")} />
      {[0, 1, 2].map((i) => (
        <g key={i} transform={`translate(${130 - i * 30} ${20 + i * 26})`}>
          <rect
            x={-3}
            y={-10}
            width={6}
            height={20}
            rx={3}
            className={s.soft}
          />
          <rect
            x={-1.5}
            y={10 - (16 - i * 5)}
            width={3}
            height={16 - i * 5}
            className={s.litF}
          />
        </g>
      ))}
      <Label x={28} y={14}>
        HIGHER, COLDER
      </Label>
    </>
  ),
  LCL: () => (
    <>
      <Ground />
      <path d="M10 40H150" className={s.soft} />
      <Label x={118} y={36}>
        CLOUD BASE
      </Label>
      <circle cx={70} cy={76} r={3.5} {...a("litF", "a-rise")} />
      <g {...a("a-pulse")}>
        <Cloud x={76} y={30} />
      </g>
    </>
  ),
  LFC: () => (
    <>
      <Ground />
      <path d="M10 50H150" className={s.soft} />
      <Label x={124} y={46}>
        LFC
      </Label>
      <Up x={60} y={78} h={10} />
      <path d="M60 48V14m-5 7l5-7l5 7" {...a("lit", "a-pulse")} />
      <Label x={70} y={70}>
        PUSHED UP
      </Label>
      <Label x={70} y={30}>
        RISES ON ITS OWN
      </Label>
    </>
  ),
  EL: () => (
    <>
      <Ground />
      <path d="M10 16H150" className={s.soft} />
      <Label x={130} y={12}>
        EL
      </Label>
      <g {...a("a-grow")}>
        <Tower top={22} />
      </g>
      <Anvil y={22} />
    </>
  ),
  "0-6km Shear": () => (
    <>
      <Ground />
      <path d="M30 70H60" {...a("lit", "a-flow")} />
      <path d="M30 22H130" {...a("lit", "a-flow")} />
      <path d="M125 18l5 4l-5 4M55 66l5 4l-5 4" className={s.lit} />
      <Label x={10} y={73}>
        LOW
      </Label>
      <Label x={10} y={25}>
        6 KM
      </Label>
      <path d="M30 70L130 22" className={s.soft} />
    </>
  ),
  SRH: () => (
    <>
      <Ground />
      <g transform="translate(60 60)">
        <ellipse rx={30} ry={8} className={s.lit} />
        <g {...a("a-spin")}>
          <path d="M-30 0l-3-5m3 5l4-3" className={s.lit} />
        </g>
      </g>
      <Up x={100} y={78} h={40} />
      <Label x={106} y={40}>
        UPDRAFT TILTS THE SPIN
      </Label>
    </>
  ),
  Hodograph: () => (
    <>
      {[12, 24, 36].map((r) => (
        <circle key={r} cx={80} cy={45} r={r} className={s.soft} />
      ))}
      <path d="M80 45q14 10 26 2t8-24" {...a("lit", "a-draw")} />
      <circle cx={80} cy={45} r={2} className={s.litF} />
      <Label x={118} y={22}>
        6 KM
      </Label>
      <Label x={84} y={56}>
        SURFACE
      </Label>
    </>
  ),
  "Streamwise Vorticity": () => (
    <>
      <Ground />
      <Right x={20} y={50} w={110} />
      <g transform="translate(70 50)">
        <ellipse rx={8} ry={16} className={s.ink} />
        <g {...a("a-spin")}>
          <circle cx={0} cy={-16} r={2} className={s.litF} />
        </g>
      </g>
      <Label x={20} y={40}>
        SPIN ALONG THE FLOW
      </Label>
    </>
  ),
  Dewpoint: () => (
    <>
      <rect x={60} y={20} width={40} height={56} rx={6} className={s.ink} />
      {[0, 1, 2, 3].map((i) => (
        <circle
          key={i}
          cx={64 + i * 10}
          cy={34}
          r={1.8}
          {...a("litF", "a-fall", `a-d${(i % 3) + 1}`)}
        />
      ))}
      <Label x={106} y={40}>
        AIR COOLS TO
      </Label>
      <Label x={106} y={50}>
        ITS DEWPOINT
      </Label>
      <Label x={106} y={60}>
        WATER APPEARS
      </Label>
    </>
  ),
  PWAT: () => (
    <>
      <Ground />
      <path d="M50 80V14M110 80V14" className={s.soft} />
      <rect
        x={64}
        y={44}
        width={32}
        height={36}
        opacity={0.5}
        {...a("litF", "a-grow")}
      />
      <rect x={64} y={30} width={32} height={50} rx={2} className={s.ink} />
      <Label x={116} y={50}>
        ALL THE WATER
      </Label>
      <Label x={116} y={60}>
        IN THE COLUMN
      </Label>
    </>
  ),
  Inversion: () => (
    <>
      <Ground />
      <path d="M40 80L52 60L80 50L62 14" className={s.lit} />
      <path d="M10 52H150" className={s.warmS} opacity={0.6} />
      <rect x={110} y={64} width={6} height={16} className={s.cloud} />
      <path d="M113 64q-2-6 8-8t20-2" {...a("soft", "a-flow")} />
      <Label x={86} y={46}>
        WARM LID
      </Label>
    </>
  ),
  Dryline: () => (
    <>
      <rect x={0} y={0} width={80} height={90} className={s.dryF} />
      <rect x={80} y={0} width={80} height={90} className={s.moistF} />
      <path d="M80 4q-6 14 0 28t0 28t0 26" className={s.warmS} />
      <Label x={20} y={80}>
        DRY
      </Label>
      <Label x={118} y={80}>
        MOIST
      </Label>
      <g {...a("a-pulse")}>
        <Cloud x={84} y={30} k={0.8} />
      </g>
    </>
  ),
  "Outflow Boundary": () => (
    <>
      <Ground />
      <Cloud x={50} y={26} k={1.3} />
      <Rain x={40} n={4} y={40} />
      <g {...a("a-right")}>
        <path d="M60 80q20-14 40 0" className={s.coldS} />
      </g>
      <g {...a("a-right", "a-d2")}>
        <path d="M70 80q22-16 44 0" className={s.coldS} />
      </g>
      <Label x={100} y={60}>
        COOL AIR SPREADS
      </Label>
    </>
  ),
  LLJ: () => (
    <>
      <Ground />
      {[20, 60, 110, 140].map((x) => (
        <circle key={x} cx={x} cy={14} r={1} {...a("litF", "a-blink")} />
      ))}
      <ellipse cx={80} cy={58} rx={56} ry={8} className={s.soft} />
      <path d="M20 58H140" {...a("lit", "a-flow")} />
      <path d="M135 54l5 4l-5 4" className={s.lit} />
      <Label x={20} y={44}>
        FAST WIND AT NIGHT
      </Label>
    </>
  ),
  "Sea Breeze Front": () => (
    <>
      <path d="M0 80H70" stroke="var(--rain)" strokeWidth={3} />
      <path d="M70 80H160" className={s.ink} />
      <g {...a("a-right")}>
        <Right x={30} y={72} w={24} c="coldS" />
      </g>
      <Up x={96} y={70} h={22} />
      <g {...a("a-pulse")}>
        <Cloud x={98} y={32} k={0.8} />
      </g>
      <Label x={10} y={64}>
        SEA
      </Label>
      <Label x={124} y={64}>
        LAND
      </Label>
    </>
  ),
  "Jet Streak": () => (
    <>
      <path d="M8 50q40-30 72-10t72-10" className={s.soft} strokeWidth={8} />
      <g {...a("a-right")}>
        <ellipse cx={80} cy={40} rx={16} ry={4} className={s.litF} />
      </g>
      <Label x={10} y={80}>
        THE FASTEST PART OF THE JET
      </Label>
    </>
  ),
  "Cold Front": () => (
    <>
      <Ground />
      <path d="M10 80Q50 76 70 40L10 40z" className={s.coldF} />
      <g {...a("a-pulse")}>
        <Tower x={92} top={20} />
      </g>
      <path d="M40 74l4-6l3 7M54 64l5-5l2 7" className={s.coldS} />
      <Label x={14} y={34}>
        COLD AIR PUSHES IN
      </Label>
    </>
  ),
  "Warm Front": () => (
    <>
      <Ground />
      <path d="M30 80L150 30L150 80z" className={s.coldF} />
      <path d="M30 80L150 30" className={s.warmS} />
      <path
        d="M40 66H100M60 56H130M90 44H150"
        stroke="var(--text)"
        strokeOpacity={0.7}
        strokeWidth={4}
        strokeLinecap="round"
        {...a("cloud", "a-left")}
      />
      <Label x={8} y={30}>
        WARM AIR GLIDES UP
      </Label>
    </>
  ),
  Trough: () => (
    <>
      <path d="M8 30q36 0 52 30t40 0t52-30" {...a("lit", "a-draw")} />
      <Label x={68} y={76}>
        TROUGH
      </Label>
      <Label x={64} y={86}>
        STORMIER
      </Label>
    </>
  ),
  Ridge: () => (
    <>
      <path d="M8 60q36 0 52-30t40 0t52 30" {...a("lit", "a-draw")} />
      <circle cx={80} cy={58} r={8} {...a("warmS", "a-pulse")} />
      <Label x={70} y={18}>
        RIDGE
      </Label>
    </>
  ),
  Advection: () => (
    <>
      <g {...a("a-right")}>
        <rect x={20} y={20} width={30} height={50} rx={6} className={s.coldF} />
        <rect x={60} y={20} width={30} height={50} rx={6} className={s.warmF} />
      </g>
      <Right x={100} y={45} w={40} />
      <Label x={20} y={84}>
        WIND CARRIES IT IN
      </Label>
    </>
  ),
  Updraft: () => (
    <>
      <Ground />
      <Tower />
      <g {...a("a-rise")}>
        <Up x={74} y={70} h={14} />
      </g>
      <g {...a("a-rise", "a-d2")}>
        <Up x={86} y={70} h={14} />
      </g>
    </>
  ),
  Downdraft: () => (
    <>
      <Ground />
      <Cloud x={80} y={24} k={1.6} />
      <g {...a("a-sink")}>
        <Down x={72} y={34} />
      </g>
      <g {...a("a-sink", "a-d2")}>
        <Down x={88} y={34} />
      </g>
      <Rain x={66} n={6} y={50} />
    </>
  ),
  Convection: () => (
    <>
      <Ground />
      <circle cx={140} cy={14} r={7} {...a("warmS", "a-pulse")} />
      {[50, 72, 94].map((x, i) => (
        <circle
          key={x}
          cx={x}
          cy={74}
          r={3}
          {...a("warmF", "a-rise", `a-d${i + 1}`)}
        />
      ))}
      <g {...a("a-pulse")}>
        <Cloud x={72} y={24} />
      </g>
    </>
  ),
  Supercell: () => (
    <>
      <Ground />
      <Tower />
      <Anvil />
      <g transform="translate(80 48)">
        <ellipse rx={10} ry={4} className={s.lit} />
        <g {...a("a-spin")}>
          <circle cx={10} cy={0} r={1.8} className={s.litF} />
        </g>
      </g>
      <path d="M70 62h20l-4 8h-12z" className={s.cloud} />
    </>
  ),
  Mesocyclone: () => (
    <>
      <Tower />
      {[36, 46, 56].map((y, i) => (
        <g key={y} transform={`translate(80 ${y})`}>
          <ellipse rx={9 + i} ry={3} className={s.lit} />
          <g {...a("a-spin", `a-d${i + 1}`)}>
            <circle cx={9 + i} cy={0} r={1.6} className={s.litF} />
          </g>
        </g>
      ))}
      <Label x={110} y={50}>
        ROTATING UPDRAFT
      </Label>
    </>
  ),
  "Hook Echo": () => (
    <>
      <path
        d="M40 30q30-20 70-4q14 10 6 26q-8 14-22 10q-6-2-4-8q4-6 10-4"
        {...a("lit", "a-draw")}
      />
      <path
        d="M40 30q30-20 70-4q14 10 6 26q-20 4-46 0q-30-4-30-22z"
        className={s.warmF}
      />
      <Label x={94} y={80}>
        THE HOOK
      </Label>
    </>
  ),
  "Velocity Couplet": () => (
    <>
      <circle
        cx={66}
        cy={45}
        r={16}
        fill="color-mix(in srgb, var(--moist) 45%, transparent)"
        {...a("a-pulse")}
      />
      <circle
        cx={94}
        cy={45}
        r={16}
        fill="color-mix(in srgb, var(--warm) 45%, transparent)"
        {...a("a-pulse", "a-d2")}
      />
      <path
        d="M66 58V32m-4 5l4-5l4 5M94 32v26m-4-5l4 5l4-5"
        className={s.ink}
      />
      <Label x={46} y={84}>
        TOWARD
      </Label>
      <Label x={90} y={84}>
        AWAY
      </Label>
    </>
  ),
  BWER: () => (
    <>
      <Ground />
      <path
        d="M40 80V40q0-24 40-26q40 2 40 26v40h-22V46q-18-14-36 0v34z"
        className={s.warmF}
      />
      <path d="M62 80V46q18-14 36 0v34" {...a("lit", "a-pulse")} />
      <Up x={80} y={76} h={22} />
      <Label x={124} y={50}>
        STRONG UPDRAFT
      </Label>
    </>
  ),
  "Bow Echo": () => (
    <>
      <path d="M50 10q50 35 0 70" strokeWidth={5} {...a("lit", "a-draw")} />
      <g {...a("a-right")}>
        <Right x={80} y={45} w={22} c="coldS" />
      </g>
      <Label x={106} y={36}>
        DAMAGING WIND
      </Label>
    </>
  ),
  QLCS: () => (
    <g {...a("a-right")}>
      {[14, 32, 50, 68].map((y, i) => (
        <ellipse
          key={y}
          cx={70 + (i % 2) * 6}
          cy={y}
          rx={8}
          ry={7}
          className={s.warmF}
        />
      ))}
      <path d="M62 6q14 34 0 74" className={s.lit} />
    </g>
  ),
  Derecho: () => (
    <>
      {[0, 1, 2].map((i) => (
        <g key={i} {...a("a-right", `a-d${i + 1}`)}>
          <path
            d={`M${30 + i * 40} 20q22 25 0 50`}
            className={s.lit}
            strokeWidth={3}
          />
        </g>
      ))}
      <Label x={20} y={84}>
        A LONG LINE OF WIND DAMAGE
      </Label>
    </>
  ),
  "Wall Cloud": () => (
    <>
      <Ground />
      <path d="M10 30H150v8H10z" className={s.cloud} />
      <g {...a("a-sway")}>
        <path d="M66 38h28v16q-14 6-28 0z" className={s.cloud} />
      </g>
      <Label x={100} y={56}>
        LOWERED BASE
      </Label>
    </>
  ),
  "Shelf Cloud": () => (
    <>
      <Ground />
      <path d="M150 26H60q-30 6-44 26h40q10-10 94-14z" className={s.cloud} />
      <g {...a("a-left")}>
        <path d="M70 74h-24m5-4l-5 4l5 4" className={s.coldS} />
      </g>
      <Rain x={110} n={5} y={44} />
    </>
  ),
  "Overshooting Top": () => (
    <>
      <Ground />
      <Tower />
      <Anvil />
      <g {...a("a-pulse")}>
        <path d="M70 14q10-14 20 0z" className={s.cloud} />
      </g>
      <Label x={96} y={10}>
        PUNCHES THROUGH
      </Label>
    </>
  ),
  Anvil: () => (
    <>
      <Ground />
      <Tower />
      <g {...a("a-pulse")}>
        <Anvil />
      </g>
      <Right x={118} y={18} w={20} />
    </>
  ),
  "Lake Effect": () => (
    <>
      <path d="M40 80H110" stroke="var(--rain)" strokeWidth={4} />
      <g {...a("a-right")}>
        <Right x={10} y={60} w={20} c="coldS" />
      </g>
      <Cloud x={130} y={30} />
      {[120, 128, 136, 144].map((x, i) => (
        <circle
          key={x}
          cx={x}
          cy={48}
          r={1.4}
          fill="var(--text)"
          {...a("a-fall", `a-d${(i % 3) + 1}`)}
        />
      ))}
      <Label x={52} y={74}>
        WARM LAKE
      </Label>
    </>
  ),
  Training: () => (
    <>
      <Ground />
      <path d="M76 80V70h8v10" className={s.ink} />
      {[0, 1, 2].map((i) => (
        <g key={i} {...a("a-right", `a-d${i + 1}`)}>
          <Cloud x={80} y={30} k={0.8} />
          <Rain x={72} n={3} y={40} />
        </g>
      ))}
      <Label x={10} y={20}>
        STORM AFTER STORM
      </Label>
    </>
  ),
  "Atmospheric River": () => (
    <>
      <path
        d="M150 20q-40 10-60 30"
        stroke="var(--text)"
        strokeWidth={2}
        fill="none"
      />
      <path
        d="M10 82q50-10 84-38"
        stroke="var(--rain)"
        strokeWidth={9}
        strokeOpacity={0.35}
        fill="none"
      />
      <path
        d="M10 82q50-10 84-38"
        {...a("rainS", "a-flow")}
        strokeDasharray="6 6"
        fill="none"
      />
      <Rain x={96} n={4} y={40} />
      <Label x={110} y={74}>
        COAST
      </Label>
    </>
  ),
  "Omega Block": () => (
    <>
      <path
        d="M8 70q30 0 40-24q12-34 32-34t32 34q10 24 40 24"
        {...a("lit", "a-draw")}
      />
      <text x={74} y={46} style={{ fontSize: 14, fill: "var(--warm)" }}>
        H
      </text>
      <text x={24} y={86} style={{ fontSize: 12, fill: "var(--cold)" }}>
        L
      </text>
      <text x={128} y={86} style={{ fontSize: 12, fill: "var(--cold)" }}>
        L
      </text>
    </>
  ),
};

/** Every term drawn here, for the test that keeps `list.ts` in step. */
export const drawnTerms = () => Object.keys(D);

/** One term's diagram; animates only while on screen. */
export function Diagram({ term }: { term: string }) {
  const ref = useRef<SVGSVGElement>(null);
  useEffect(() => {
    const el = ref.current;
    if (!el) return;
    const io = new IntersectionObserver(([e]) => {
      if (e?.isIntersecting) el.setAttribute("data-play", "");
      else el.removeAttribute("data-play");
    });
    io.observe(el);
    return () => io.disconnect();
  }, []);
  const draw = D[term];
  if (!draw) return null;
  return (
    <svg
      ref={ref}
      viewBox="0 0 160 90"
      className={s.fig}
      role="img"
      aria-label={`${term} diagram`}
    >
      {draw()}
    </svg>
  );
}
