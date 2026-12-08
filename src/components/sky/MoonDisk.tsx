import { useId } from "react";

/** The moon at its real phase: the terminator is a half-ellipse (ported from VIP). */
export function MoonDisk({
  illum,
  waxing,
  size = 132,
}: {
  illum: number;
  waxing: boolean;
  size?: number;
}) {
  const id = useId().replace(/:/g, "");
  const R = size / 2 - 6;
  const cx = size / 2;
  const pts: string[] = [];
  const N = 48;
  for (let i = 0; i <= N; i++) {
    const y = -R + (2 * R * i) / N;
    const w = Math.sqrt(Math.max(0, R * R - y * y));
    pts.push(`${(cx + (waxing ? -w : w)).toFixed(1)},${(cx + y).toFixed(1)}`);
  }
  for (let i = N; i >= 0; i--) {
    const y = -R + (2 * R * i) / N;
    const w = Math.sqrt(Math.max(0, R * R - y * y));
    pts.push(
      `${(cx + (1 - 2 * illum) * w * (waxing ? 1 : -1)).toFixed(1)},${(cx + y).toFixed(1)}`,
    );
  }
  const maria = [
    [-0.3, -0.34, 0.24, 0.2],
    [0.06, -0.3, 0.16, 0.18],
    [0.2, -0.06, 0.19, 0.19],
    [0.46, 0.06, 0.13, 0.17],
    [-0.12, 0.24, 0.21, 0.15],
    [-0.42, 0.2, 0.11, 0.14],
    [0, 0.46, 0.07, 0.24],
  ];
  return (
    <svg
      width={size}
      height={size}
      viewBox={`0 0 ${size} ${size}`}
      className="flex-none"
      role="img"
      aria-label={`Moon, ${Math.round(illum * 100)}% lit`}
    >
      <defs>
        <radialGradient id={`moon-face-${id}`} cx="40%" cy="36%" r="68%">
          <stop offset="0%" stopColor="#fdfdf6" />
          <stop offset="60%" stopColor="#dcdbd1" />
          <stop offset="100%" stopColor="#a4a399" />
        </radialGradient>
        <radialGradient id={`moon-glow-${id}`} cx="50%" cy="50%" r="50%">
          <stop
            offset="60%"
            stopColor="#cdd6ff"
            stopOpacity={0.35 * illum + 0.05}
          />
          <stop offset="100%" stopColor="#cdd6ff" stopOpacity="0" />
        </radialGradient>
        <clipPath id={`moon-clip-${id}`}>
          <circle cx={cx} cy={cx} r={R} />
        </clipPath>
      </defs>
      <circle cx={cx} cy={cx} r={R * 1.12} fill={`url(#moon-glow-${id})`} />
      <g clipPath={`url(#moon-clip-${id})`}>
        <circle cx={cx} cy={cx} r={R} fill={`url(#moon-face-${id})`} />
        {maria.map(([x, y, r, o], i) => (
          <circle
            key={i}
            cx={cx + x * R}
            cy={cx + y * R}
            r={r * R}
            fill="#6b6a60"
            opacity={o}
          />
        ))}
        <path d={`M${pts.join("L")}Z`} fill="#05060f" fillOpacity={0.93} />
      </g>
      <circle
        cx={cx}
        cy={cx}
        r={R}
        fill="none"
        stroke="#fff"
        strokeOpacity={0.14}
      />
    </svg>
  );
}
