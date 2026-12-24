import {
  alpha,
  clear,
  easeIO,
  glass,
  plain,
  ramp,
  SAFE,
  txt,
  wide,
  type Frame,
} from "./pen";

/** The presenter's name across the lower third. `k` runs 0 to 1 as it comes in. */
export function strap(
  f: Frame,
  name: string,
  role: string,
  k: number,
  o: { right?: boolean } = {},
) {
  if (!name || k <= 0.004) return;
  const { g, look, h } = f;
  const big = f.tall ? 64 : 70;
  const w = Math.min(
    f.w - 120,
    Math.max(
      wide(f, name, big, { weight: 800 }),
      wide(f, role.toUpperCase(), 32, { weight: 700 }) * 1.09,
    ) + 96,
  );
  const tall = role ? 146 : 108;
  const x = o.right ? f.w - (f.tall ? 50 : SAFE.x) - w : f.tall ? 50 : SAFE.x;
  const y = h - (f.tall ? 330 : 118) - tall;
  const run = easeIO(Math.min(1, k * 1.25));
  g.save();
  // It opens from its own edge like a door of light.
  g.beginPath();
  g.rect(
    o.right ? x + w * (1 - run) - 60 : x - 60,
    y - 60,
    w * run + 60,
    tall + 120,
  );
  g.clip();
  glass(f, x, y, w, tall, { r: 20, a: 0.82, k: Math.min(1, k * 2) });
  g.fillStyle = look.accent;
  g.fillRect(o.right ? x + w - 10 : x, y + 16, 10, tall - 32);
  const beam = g.createLinearGradient(x, 0, x + w, 0);
  beam.addColorStop(0, alpha(look.accent, 0.9));
  beam.addColorStop(1, alpha(look.second, 0));
  g.fillStyle = beam;
  g.fillRect(x + 24, y + tall - 6, w - 48, 3);
  const rise = (1 - ramp(0.25, 1, k)) * 34;
  g.globalAlpha *= ramp(0.25, 0.8, k);
  clear(f, 8, 0.55);
  txt(f, name, x + 40, y + (role ? 74 : 78) + rise, big, look.ink, {
    weight: 800,
    max: w - 72,
  });
  if (role)
    txt(f, role.toUpperCase(), x + 41, y + 118 + rise * 1.4, 32, look.accent, {
      weight: 700,
      space: 1.8,
      max: w - 72,
    });
  plain(f);
  g.restore();
}
