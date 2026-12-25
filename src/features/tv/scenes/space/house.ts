import {
  ACESFilmicToneMapping,
  BoxGeometry,
  BufferAttribute,
  CanvasTexture,
  Color,
  CylinderGeometry,
  DirectionalLight,
  DoubleSide,
  Euler,
  ExtrudeGeometry,
  Fog,
  Group,
  HemisphereLight,
  IcosahedronGeometry,
  InstancedMesh,
  type Material,
  Matrix4,
  Mesh,
  MeshBasicMaterial,
  MeshStandardMaterial,
  type Object3D,
  PCFSoftShadowMap,
  PerspectiveCamera,
  PlaneGeometry,
  Quaternion,
  RepeatWrapping,
  Scene,
  Shape,
  SphereGeometry,
  SRGBColorSpace,
  Vector3,
  WebGLRenderer,
} from "three";
import { rnd } from "../poster/kit";

/** The house, in meters: 14 wide, 9 deep, walls 2.7, a gable roof along its length. */
const [W, D, H, RISE, EAVE] = [14, 9, 2.7, 2.7, 0.55];
const PITCH = Math.atan(RISE / (D / 2));
const SLOPE = (D / 2 + EAVE) / Math.cos(PITCH);
const RIDGE = H + RISE + 0.12;
const FLOOR = 0.25;

/** A small picture painted once and laid over a surface. */
function paint(
  w: number,
  h: number,
  draw: (g: CanvasRenderingContext2D, r: () => number) => void,
) {
  const c = document.createElement("canvas");
  c.width = w;
  c.height = h;
  const g = c.getContext("2d");
  if (g) draw(g, rnd(w * 7 + h));
  const t = new CanvasTexture(c);
  t.wrapS = t.wrapT = RepeatWrapping;
  t.colorSpace = SRGBColorSpace;
  t.anisotropy = 4;
  return t;
}
const speck = (
  g: CanvasRenderingContext2D,
  r: () => number,
  w: number,
  h: number,
  n: number,
  tones: string[],
  s = 2,
) => {
  for (let i = 0; i < n; i++) {
    g.fillStyle = tones[Math.floor(r() * tones.length)];
    g.fillRect(r() * w, r() * h, 1 + r() * s, 1 + r() * s);
  }
};

type Act = {
  at: number;
  do: "fly" | "fall" | "cave" | "drop";
  lift?: number;
  push?: number;
};
type Part = {
  o: Object3D;
  p: Vector3;
  q: Quaternion;
  acts: Act[];
  seed: number;
  axis: Vector3;
  spin: number;
};
/** Shingles, planks, leaves and shards: many small pieces drawn at once. */
type Swarm = {
  m: InstancedMesh;
  p: Float32Array;
  q: Float32Array;
  at: Float32Array;
  seed: Float32Array;
  land?: Float32Array;
  sweep?: number;
  soft?: boolean;
};

export function makeHouse(high: boolean, step: number, open: number) {
  const canvas = document.createElement("canvas");
  const gl = new WebGLRenderer({
    canvas,
    antialias: high,
    powerPreference: "high-performance",
    preserveDrawingBuffer: true,
  });
  gl.toneMapping = ACESFilmicToneMapping;
  gl.toneMappingExposure = 1.12;
  gl.shadowMap.enabled = high;
  gl.shadowMap.type = PCFSoftShadowMap;
  const scene = new Scene();
  scene.fog = new Fog("#2f3a3f", 34, 120);
  const cam = new PerspectiveCamera(40, 1, 0.3, 260);
  /** When step `ef` hits, a share `k` of the way through it. */
  const when = (ef: number, k: number) => open + (ef + 0.1 + k * 0.62) * step;
  const r = rnd(4417);

  // ---- light and air
  const sky = new HemisphereLight("#aebfc4", "#2c3226", 1.15);
  const sun = new DirectionalLight("#ffd9a0", 3.1);
  sun.position.set(-22, 17, 17);
  sun.castShadow = high;
  sun.shadow.mapSize.set(2048, 2048);
  Object.assign(sun.shadow.camera, {
    left: -20,
    right: 20,
    top: 16,
    bottom: -14,
    near: 1,
    far: 70,
  });
  sun.shadow.bias = -0.0006;
  sun.shadow.normalBias = 0.03;
  const bolt = new DirectionalLight("#cfe0ff", 0);
  bolt.position.set(20, 24, -30);
  scene.add(sky, sun, bolt);

  const T = {
    siding: paint(128, 128, (g, q) => {
      g.fillStyle = "#e9e4d6";
      g.fillRect(0, 0, 128, 128);
      for (let i = 0; i < 8; i++) {
        const s = g.createLinearGradient(0, i * 16, 0, i * 16 + 16);
        s.addColorStop(0, "#f6f2e6");
        s.addColorStop(0.8, "#ded8c8");
        s.addColorStop(1, "#8d8878");
        g.fillStyle = s;
        g.fillRect(0, i * 16, 128, 16);
      }
      speck(g, q, 128, 128, 160, [
        "rgba(90,80,60,.08)",
        "rgba(255,255,255,.1)",
      ]);
    }),
    grass: paint(256, 256, (g, q) => {
      g.fillStyle = "#4f6135";
      g.fillRect(0, 0, 256, 256);
      speck(
        g,
        q,
        256,
        256,
        9000,
        ["#5d713d", "#43552d", "#6c7c46", "#39492a", "#77824f"],
        2.4,
      );
    }),
    brick: paint(128, 128, (g, q) => {
      g.fillStyle = "#b9aa98";
      g.fillRect(0, 0, 128, 128);
      for (let y = 0; y < 8; y++)
        for (let x = -1; x < 4; x++) {
          g.fillStyle = ["#8f4633", "#a1533d", "#7c3b2c", "#96503c"][
            Math.floor(q() * 4)
          ];
          g.fillRect(x * 32 + (y % 2) * 16 + 1.5, y * 16 + 1.5, 29, 13);
        }
    }),
    wood: paint(64, 128, (g, q) => {
      g.fillStyle = "#c9a26c";
      g.fillRect(0, 0, 64, 128);
      for (let i = 0; i < 46; i++) {
        g.fillStyle = `rgba(110,70,30,${0.05 + q() * 0.13})`;
        g.fillRect(q() * 64, 0, 1 + q() * 2, 128);
      }
    }),
    slab: paint(128, 128, (g, q) => {
      g.fillStyle = "#a9a69d";
      g.fillRect(0, 0, 128, 128);
      speck(
        g,
        q,
        128,
        128,
        2200,
        ["#b7b4ab", "#98958c", "#a29f96", "#8d8a82"],
        1.6,
      );
    }),
    door: paint(64, 64, (g) => {
      g.fillStyle = "#f1efe8";
      g.fillRect(0, 0, 64, 64);
      g.strokeStyle = "#b9b5a8";
      g.lineWidth = 3;
      g.strokeRect(7, 9, 50, 46);
    }),
  };
  T.grass.repeat.set(60, 60);
  const mat = (o: ConstructorParameters<typeof MeshStandardMaterial>[0]) =>
    new MeshStandardMaterial({ roughness: 0.88, metalness: 0, ...o });
  const M = {
    siding: mat({ map: T.siding }),
    dry: mat({ color: "#d8d3c6" }),
    room: mat({ color: "#9fc2c4" }),
    wood: mat({ map: T.wood }),
    trim: mat({ color: "#fbfaf5", roughness: 0.6 }),
    brick: mat({ map: T.brick }),
    slab: mat({ map: T.slab }),
    door: mat({ map: T.door, roughness: 0.55 }),
    red: mat({ color: "#8d2f2a", roughness: 0.5 }),
    glass: mat({
      color: "#7fa3b5",
      roughness: 0.08,
      metalness: 0.55,
      transparent: true,
      opacity: 0.62,
    }),
    warm: new MeshBasicMaterial({ color: "#ffc871" }),
    road: mat({ color: "#6d6b66" }),
    bark: mat({ color: "#5a4632" }),
    car: mat({ color: "#2c5f9e", roughness: 0.28, metalness: 0.55 }),
    black: mat({ color: "#15171a", roughness: 0.6 }),
    white: mat({ color: "#f7f6f1", roughness: 0.3 }),
    cloth: mat({ color: "#7d5a86" }),
    grass: mat({ map: T.grass, roughness: 1 }),
  };

  const box = (w: number, h: number, d: number, m: Material | Material[]) => {
    const g = new BoxGeometry(w, h, d);
    // A picture keeps its own size however long the board is.
    const uv = g.getAttribute("uv") as BufferAttribute;
    const size: [number, number][] = [
      [d, h],
      [d, h],
      [w, d],
      [w, d],
      [w, h],
      [w, h],
    ];
    for (let f = 0; f < 6; f++)
      for (let i = 0; i < 4; i++)
        uv.setXY(
          f * 4 + i,
          (uv.getX(f * 4 + i) * size[f][0]) / 1.4,
          (uv.getY(f * 4 + i) * size[f][1]) / 1.4,
        );
    const o = new Mesh(g, m);
    o.castShadow = o.receiveShadow = high;
    return o;
  };
  const parts: Part[] = [];
  const part = (
    o: Object3D,
    x: number,
    y: number,
    z: number,
    acts: Act[],
    turn = 0,
  ) => {
    o.position.set(x, y, z);
    if (turn) o.rotation.y = turn;
    scene.add(o);
    o.updateMatrix();
    const seed = r();
    parts.push({
      o,
      p: o.position.clone(),
      q: o.quaternion.clone(),
      acts: acts.sort((a, b) => a.at - b.at),
      seed,
      axis: new Vector3(r() - 0.5, r() - 0.5, r() - 0.5).normalize(),
      spin: 1.6 + r() * 3.4,
    });
    return o;
  };
  const fly = (ef: number, k: number, lift = 3.4, push = 1): Act => ({
    at: when(ef, k),
    do: "fly",
    lift,
    push,
  });
  const fall = (ef: number, k: number): Act => ({
    at: when(ef, k),
    do: "fall",
  });

  // ---- the ground
  const ground = new Mesh(new PlaneGeometry(300, 300), M.grass);
  ground.rotation.x = -Math.PI / 2;
  ground.receiveShadow = high;
  const slab = box(W + 0.5, FLOOR, D + 0.5, M.slab);
  slab.position.y = FLOOR / 2 - 0.02;
  const drive = box(4.4, 0.06, 13, M.slab);
  drive.position.set(5, 0.01, D / 2 + 6.7);
  const walk = box(1.3, 0.06, 9, M.slab);
  walk.position.set(-0.4, 0.01, D / 2 + 5);
  const road = box(300, 0.05, 7, M.road);
  road.position.set(0, 0.012, D / 2 + 16.5);
  scene.add(ground, slab, drive, walk, road);
  // Pipes that stay behind on the slab.
  for (const [x, z] of [
    [-0.2, -2.6],
    [0.3, -2.4],
    [1.1, -1.2],
    [-5.2, -3.6],
  ]) {
    const pipe = new Mesh(new CylinderGeometry(0.045, 0.045, 0.7, 8), M.white);
    pipe.position.set(x, FLOOR + 0.3, z);
    pipe.castShadow = high;
    scene.add(pipe);
  }

  // ---- walls, each stretch its own piece standing on its base
  type Hole = {
    x: number;
    y: number;
    w: number;
    h: number;
    what?: "window" | "door" | "garage";
  };
  const shards: { p: Vector3; at: number }[] = [];
  const stretch = (w: number, hole: Hole | null, room = false) => {
    const g = new Group();
    const t = room ? 0.11 : 0.18;
    const skin = room
      ? M.room
      : [M.wood, M.wood, M.wood, M.wood, M.siding, M.dry];
    const put = (x: number, y: number, ww: number, hh: number) => {
      if (ww < 0.03 || hh < 0.03) return;
      const b = box(ww, hh, t, skin);
      b.position.set(x, y, 0);
      g.add(b);
    };
    if (!hole) put(0, H / 2, w, H);
    else {
      const [l, rr] = [hole.x - hole.w / 2, hole.x + hole.w / 2];
      put((-w / 2 + l) / 2, H / 2, l + w / 2, H);
      put((w / 2 + rr) / 2, H / 2, w / 2 - rr, H);
      put(hole.x, (hole.y + hole.h + H) / 2, hole.w, H - hole.y - hole.h);
      put(hole.x, hole.y / 2, hole.w, hole.y);
      if (!room)
        for (const [x, y, a, b] of [
          [hole.x, hole.y + hole.h + 0.05, hole.w + 0.28, 0.13],
          [
            hole.x,
            hole.y - 0.05,
            hole.w + 0.28,
            hole.what === "window" ? 0.13 : 0,
          ],
          [l - 0.06, hole.y + hole.h / 2, 0.13, hole.h],
          [rr + 0.06, hole.y + hole.h / 2, 0.13, hole.h],
        ]) {
          if (!b) continue;
          const f = box(a, b, 0.07, M.trim);
          f.position.set(x, y, t / 2 + 0.03);
          g.add(f);
        }
    }
    return g;
  };
  const pane = (
    x: number,
    y: number,
    z: number,
    w: number,
    h: number,
    turn: number,
    k: number,
  ) => {
    const g = new Group();
    const lit = new Mesh(new PlaneGeometry(w, h), M.warm);
    lit.position.z = -0.05;
    const glass = new Mesh(new PlaneGeometry(w, h), M.glass);
    const v = box(0.05, h, 0.05, M.trim);
    const u = box(w, 0.05, 0.05, M.trim);
    g.add(lit, glass, v, u);
    part(g, x, y, z, [{ at: when(1, k), do: "drop" }], turn);
    for (let i = 0; i < 16; i++)
      shards.push({
        p: new Vector3(
          x + (r() - 0.5) * (turn % Math.PI ? 0.1 : w),
          y + (r() - 0.5) * h,
          z + (r() - 0.5) * (turn % Math.PI ? w : 0.1),
        ),
        at: when(1, k) + r() * 0.12,
      });
  };
  const front: [number, number, Hole | null][] = [
    [-5.5, 3, { x: 0, y: 0.85, w: 1.5, h: 1.25, what: "window" }],
    [-2.75, 2.5, { x: 0, y: 0.85, w: 1.3, h: 1.25, what: "window" }],
    [-0.45, 2.1, { x: 0.05, y: 0, w: 0.98, h: 2.1, what: "door" }],
    [1.8, 2.4, { x: 0, y: 0.85, w: 1.3, h: 1.25, what: "window" }],
    [5, 4, { x: 0, y: 0, w: 3.1, h: 2.2, what: "garage" }],
  ];
  front.forEach(([x, w, hole], i) => {
    part(stretch(w, hole), x, FLOOR, D / 2, [
      { at: when(3, 0.12 + i * 0.16), do: "cave" },
      fly(i % 2 ? 4 : 5, 0.15 + i * 0.12, 1.6, 0.8),
    ]);
    if (hole?.what === "window")
      pane(
        x + hole.x,
        FLOOR + hole.y + hole.h / 2,
        D / 2 + 0.02,
        hole.w,
        hole.h,
        0,
        0.1 + i * 0.13,
      );
  });
  [-5.25, -1.75, 1.75, 5.25].forEach((x, i) => {
    const hole: Hole = { x: 0, y: 0.95, w: 1.2, h: 1.1, what: "window" };
    part(
      stretch(3.5, hole),
      x,
      FLOOR,
      -D / 2,
      [fall(3, 0.3 + i * 0.13), fly(i % 2 ? 5 : 4, 0.2 + i * 0.1, 1.5, 0.9)],
      Math.PI,
    );
    pane(x, FLOOR + 1.5, -D / 2 - 0.02, 1.2, 1.1, Math.PI, 0.2 + i * 0.1);
  });
  for (const s of [-1, 1])
    [-3, 0, 3].forEach((z, i) => {
      const hole: Hole | null =
        i === 1 ? { x: 0, y: 0.95, w: 1.2, h: 1.1, what: "window" } : null;
      part(
        stretch(3, hole),
        (s * W) / 2,
        FLOOR,
        z,
        [
          s < 0
            ? { at: when(3, 0.02 + i * 0.1), do: "cave" }
            : fall(3, 0.5 + i * 0.1),
          fly(i === 1 ? 5 : 4, 0.1 + i * 0.2, 1.6, 0.9),
        ],
        (s * Math.PI) / 2,
      );
      if (hole)
        pane(
          (s * (W + 0.05)) / 2,
          FLOOR + 1.5,
          z,
          1.2,
          1.1,
          (s * Math.PI) / 2,
          s < 0 ? 0.04 : 0.5,
        );
    });
  const door = box(0.94, 2.06, 0.07, M.red);
  door.geometry.translate(0, 1.03, 0);
  part(door, -0.4, FLOOR, D / 2 - 0.02, [
    { at: when(1, 0.55), do: "cave" },
    fly(3, 0.3, 2, 1),
  ]);
  for (let i = 0; i < 4; i++) {
    const leaf = box(3.06, 0.53, 0.06, M.door);
    leaf.geometry.translate(0, 0.27, 0);
    part(leaf, 5, FLOOR + i * 0.55, D / 2 - 0.02, [
      { at: when(1, 0.24 + (3 - i) * 0.035), do: "cave" },
      fly(3, 0.2 + i * 0.1, 1.8, 1),
    ]);
  }
  // Rooms inside: two long walls, then the small one that outlasts the rest.
  for (const x of [2.9, -3.4])
    part(
      stretch(D - 0.4, { x: 1.2, y: 0, w: 0.9, h: 2.05 }, false),
      x,
      FLOOR,
      0,
      [fall(3, 0.46), fly(4, 0.45, 1.5, 0.9)],
      Math.PI / 2,
    );
  const small: [number, number, number, number, Hole | null][] = [
    [0.35, -0.9, 2.7, 0, { x: 0.7, y: 0, w: 0.8, h: 2.05 }],
    [0.35, -3.1, 2.7, Math.PI, null],
    [-1, -2, 2.2, -Math.PI / 2, null],
    [1.7, -2, 2.2, Math.PI / 2, null],
  ];
  small.forEach(([x, z, w, turn, hole], i) =>
    part(
      stretch(w, hole, true),
      x,
      FLOOR,
      z,
      [fall(4, 0.4 + i * 0.09), fly(5, 0.1 + i * 0.06, 1.6, 0.9)],
      turn,
    ),
  );
  const tub = new Group();
  const shell = box(1.6, 0.52, 0.72, M.white);
  shell.position.y = 0.28;
  const hollow = box(1.38, 0.05, 0.52, M.black);
  hollow.position.y = 0.53;
  hollow.material = mat({ color: "#c9d6d8" });
  tub.add(shell, hollow);
  part(tub, 0, FLOOR, -2.65, [fly(5, 0.38, 1.4, 0.8)]);
  const thing = (
    w: number,
    h: number,
    d: number,
    m: Material,
    x: number,
    z: number,
    ef: number,
    k: number,
  ) => {
    const b = box(w, h, d, m);
    b.geometry.translate(0, h / 2, 0);
    part(b, x, FLOOR, z, [fly(ef, k, 2.2, 0.9)]);
  };
  thing(2.1, 0.8, 0.95, M.cloth, -5.3, 1.6, 3, 0.55);
  thing(1.7, 0.55, 2, mat({ color: "#8fa6c4" }), -5.2, -2.6, 4, 0.2);
  thing(0.8, 1.75, 0.75, M.white, 1.9, 2.6, 3, 0.7);
  thing(1.8, 0.9, 0.65, M.wood, 0.3, 1.2, 3, 0.62);

  // ---- porch, chimney, gutters
  const porch = new Group();
  const lid = box(3, 0.14, 1.9, M.trim);
  lid.position.y = 2.5;
  porch.add(lid);
  for (const x of [-1.3, 1.3]) {
    const post = box(0.16, 2.45, 0.16, M.trim);
    post.position.set(x, 1.22, 0.75);
    porch.add(post);
  }
  part(porch, -0.4, FLOOR - 0.12, D / 2 + 1, [fly(1, 0.68, 4.2, 1.1)]);
  for (let i = 0; i < 5; i++) {
    const c = box(0.95, 0.46, 0.75, M.brick);
    part(c, -5.4, H + 1.75 + i * 0.46, -1.7, [
      {
        at: when(i > 2 ? 1 : 2, i > 2 ? 0.75 - i * 0.05 : 0.2),
        do: "fly",
        lift: 0.6,
        push: 0.35,
      },
    ]);
  }
  for (const s of [-1, 1]) {
    const y = H + FLOOR - EAVE * Math.tan(PITCH) + 0.1;
    for (const x of [-3.7, 3.7])
      part(box(7.3, 0.13, 0.15, M.trim), x, y, s * (D / 2 + EAVE + 0.06), [
        fly(0, x < 0 ? 0.3 : 0.62, 2.6, 0.9),
      ]);
  }

  // ---- the roof: frames, decking, shingles
  const top = FLOOR + RIDGE;
  const onRoof = (s: number, d: number, up = 0): [number, number] => [
    top - d * Math.sin(PITCH) + up * Math.cos(PITCH),
    s * (d * Math.cos(PITCH) + up * Math.sin(PITCH)),
  ];
  for (let i = 0; i < 9; i++) {
    const g = new Group();
    for (const s of [-1, 1]) {
      const leg = box(0.07, 0.15, SLOPE, M.wood);
      leg.rotation.x = s * PITCH;
      leg.position.set(
        0,
        -(SLOPE / 2) * Math.sin(PITCH) - 0.12,
        s * (SLOPE / 2) * Math.cos(PITCH),
      );
      const web = box(0.06, 0.1, 2.1, M.wood);
      web.rotation.x = -s * 0.92;
      web.position.set(0, -RISE + 0.8, s * 1.05);
      g.add(leg, web);
    }
    const tie = box(0.07, 0.14, D, M.wood);
    tie.position.y = -RISE - 0.1;
    g.add(tie);
    part(g, -W / 2 + 0.1 + (i * (W - 0.2)) / 8, top, 0, [
      fly(
        i > 6 ? 3 : 2,
        i > 6 ? 0.05 + (i - 6) * 0.05 : 0.28 + i * 0.09,
        4.4,
        1,
      ),
    ]);
  }
  for (const s of [-1, 1]) {
    const tri = new Shape();
    tri.moveTo(-D / 2, 0);
    tri.lineTo(D / 2, 0);
    tri.lineTo(0, RISE);
    tri.closePath();
    const g = new Mesh(
      new ExtrudeGeometry(tri, { depth: 0.12, bevelEnabled: false }),
      M.siding,
    );
    g.castShadow = g.receiveShadow = high;
    part(
      g,
      (s * W) / 2 - 0.06,
      FLOOR + H,
      0,
      [fly(2, s < 0 ? 0.24 : 0.85, 3.6, 1)],
      Math.PI / 2,
    );
  }
  const deckAt: number[][] = [];
  const [PX, PD] = [6, 3];
  for (const s of [-1, 1])
    for (let i = 0; i < PX; i++)
      for (let j = 0; j < PD; j++) {
        const w = (W + 0.8) / PX;
        const d = SLOPE / PD;
        const g = box(w - 0.02, 0.05, d - 0.02, M.wood);
        const [y, z] = onRoof(s, (j + 0.5) * d, 0.03);
        const at =
          i === 0 && j < 2
            ? when(1, 0.5 + j * 0.12)
            : i > 4 && j === 2
              ? when(3, 0.05)
              : when(2, 0.16 + i * 0.1 + r() * 0.1);
        g.rotation.x = s * PITCH;
        deckAt[(s > 0 ? 100 : 0) + i * 10 + j] = [at];
        part(g, -W / 2 - 0.4 + (i + 0.5) * w, y, z, [
          { at, do: "fly", lift: 5, push: 1.15 },
        ]);
      }

  const swarms: Swarm[] = [];
  const swarm = (
    geo: BoxGeometry | PlaneGeometry,
    m: Material,
    list: {
      p: Vector3;
      q?: Quaternion;
      at: number;
      c?: string;
      land?: Vector3;
    }[],
    o: { sweep?: number; soft?: boolean; shadow?: boolean } = {},
  ) => {
    const im = new InstancedMesh(geo, m, list.length);
    im.frustumCulled = false;
    im.castShadow = high && (o.shadow ?? true);
    im.receiveShadow = high;
    const n = list.length;
    const s: Swarm = {
      m: im,
      p: new Float32Array(n * 3),
      q: new Float32Array(n * 4),
      at: new Float32Array(n),
      seed: new Float32Array(n),
      sweep: o.sweep,
      soft: o.soft,
    };
    if (list[0]?.land) s.land = new Float32Array(n * 3);
    const c = new Color();
    list.forEach((x, i) => {
      x.p.toArray(s.p, i * 3);
      (x.q ?? new Quaternion()).toArray(s.q, i * 4);
      s.at[i] = x.at;
      s.seed[i] = r();
      x.land?.toArray(s.land!, i * 3);
      if (x.c) im.setColorAt(i, c.set(x.c));
    });
    scene.add(im);
    swarms.push(s);
  };
  const [SX, SR] = high ? [38, 13] : [26, 9];
  const tiles: Parameters<typeof swarm>[2] = [];
  const tones = ["#3f4448", "#4b5156", "#565c60", "#383c41", "#50504e"];
  for (const s of [-1, 1])
    for (let j = 0; j < SR; j++)
      for (let i = 0; i < SX; i++) {
        const w = (W + 0.86) / SX;
        const d = (SLOPE + 0.05) / SR;
        const x = -W / 2 - 0.43 + (i + 0.5) * w;
        const [y, z] = onRoof(s, (j + 0.5) * d, 0.085);
        const q = new Quaternion().setFromEuler(
          new Euler(s * PITCH + s * 0.05, 0, 0),
        );
        // The windward end, the ridge and the eaves peel first.
        const edge = Math.max(
          1 - i / (SX * 0.3),
          j < 2 ? 0.6 : 0,
          j > SR - 3 ? 0.45 : 0,
        );
        const luck = r();
        const deck =
          deckAt[
            (s > 0 ? 100 : 0) +
              Math.min(PX - 1, Math.floor((i / SX) * PX)) * 10 +
              Math.min(PD - 1, Math.floor((j / SR) * PD))
          ][0];
        const at =
          luck < 0.05 + edge * 0.24
            ? when(0, 0.1 + r() * 0.85)
            : luck < 0.22 + edge * 0.45
              ? when(1, r())
              : deck;
        tiles.push({
          p: new Vector3(x, y, z),
          q,
          at: Math.min(at, deck),
          c: tones[Math.floor(r() * tones.length)],
        });
      }
  swarm(
    new BoxGeometry((W + 0.86) / SX - 0.015, 0.03, (SLOPE / SR) * 1.22),
    mat({ color: "#ffffff", roughness: 0.95 }),
    tiles,
  );
  swarm(
    new PlaneGeometry(0.17, 0.13),
    mat({ color: "#cfe6ef", roughness: 0.1, metalness: 0.4, side: DoubleSide }),
    shards,
    { shadow: false },
  );
  // Boards that come down and lie around until the last step sweeps them off.
  const boards: Parameters<typeof swarm>[2] = [];
  for (let i = 0; i < (high ? 210 : 110); i++) {
    const ef = i % 5 === 0 ? 1 : i % 2 ? 2 : i % 3 ? 3 : 4;
    const far = Math.pow(r(), 1.6);
    const land = new Vector3(
      -7 + r() * 13 + far * 15,
      FLOOR * (far < 0.25 ? 1 : 0) + 0.06 + r() * 0.22,
      (r() - 0.55) * (11 + far * 9),
    );
    boards.push({
      p: new Vector3((r() - 0.6) * W, 2 + r() * 3.4, (r() - 0.5) * D),
      at: when(ef, r()),
      land,
      c: ["#c9a26c", "#b98f58", "#e5dfd0", "#d3cdbd", "#a57d4b"][
        Math.floor(r() * 5)
      ],
    });
  }
  swarm(new BoxGeometry(1.5, 0.045, 0.16), mat({ color: "#ffffff" }), boards, {
    sweep: when(5, 0.02),
  });

  // ---- the yard: a tree, a fence, a mailbox, a car
  const tree = new Group();
  const bole = new Mesh(new CylinderGeometry(0.2, 0.32, 3, 10), M.bark);
  bole.position.y = 1.5;
  tree.add(bole);
  bole.castShadow = high;
  tree.position.set(-10.8, 0, 4.6);
  scene.add(tree);
  const crown = new Group();
  for (let i = 0; i < 9; i++) {
    const limb = new Mesh(new CylinderGeometry(0.04, 0.12, 2.5, 6), M.bark);
    limb.geometry.translate(0, 1.25, 0);
    limb.position.y = i * 0.16;
    limb.rotation.set((r() - 0.5) * 1.9, r() * 6, (r() - 0.5) * 1.9);
    limb.castShadow = high;
    crown.add(limb);
  }
  tree.add(crown);
  crown.position.y = 2.95;
  const leaves: Parameters<typeof swarm>[2] = [];
  for (let i = 0; i < (high ? 620 : 300); i++) {
    const v = new Vector3(r() - 0.5, r() - 0.42, r() - 0.5)
      .normalize()
      .multiplyScalar(1.1 + r() * 1.15);
    v.y *= 0.86;
    const k = r();
    leaves.push({
      p: new Vector3(-10.8 + v.x, 5 + v.y, 4.6 + v.z),
      q: new Quaternion().setFromEuler(new Euler(r() * 6, r() * 6, r() * 6)),
      at: k < 0.34 ? when(0, r()) : k < 0.8 ? when(1, r()) : when(2, r() * 0.3),
      c: ["#6b8a3a", "#7f9a45", "#55752f", "#93a552"][Math.floor(r() * 4)],
    });
  }
  swarm(
    new PlaneGeometry(0.42, 0.36),
    mat({ color: "#ffffff", side: DoubleSide }),
    leaves,
    { soft: true },
  );
  const pickets: Parameters<typeof swarm>[2] = [];
  for (let i = 0; i < 46; i++)
    pickets.push({
      p: new Vector3(7.6 + i * 0.3, 0.62, -3.6),
      at: when(i % 3 ? 1 : 0, 0.15 + r() * 0.8),
      c: "#efece2",
    });
  swarm(new BoxGeometry(0.17, 1.24, 0.04), mat({ color: "#ffffff" }), pickets);
  const mail = new Group();
  const pole = box(0.1, 1.1, 0.1, M.wood);
  pole.position.y = 0.55;
  const can = box(0.28, 0.28, 0.5, M.red);
  can.position.y = 1.2;
  mail.add(pole, can);
  part(mail, 1.9, 0, D / 2 + 11.6, [fly(1, 0.4, 2.4, 1)]);
  const car = new Group();
  const body = box(4.3, 0.62, 1.78, M.car);
  body.position.y = 0.66;
  const cabin = box(2.3, 0.56, 1.56, M.black);
  cabin.position.set(-0.15, 1.2, 0);
  const lid2 = box(2, 0.07, 1.5, M.car);
  lid2.position.set(-0.15, 1.5, 0);
  car.add(body, cabin, lid2);
  for (const [x, z] of [
    [-1.35, 0.86],
    [1.35, 0.86],
    [-1.35, -0.86],
    [1.35, -0.86],
  ]) {
    const w = new Mesh(new CylinderGeometry(0.35, 0.35, 0.22, 18), M.black);
    w.rotation.x = Math.PI / 2;
    w.position.set(x, 0.36, z);
    w.castShadow = high;
    car.add(w);
  }
  for (const [x, c] of [
    [2.16, "#fff3cf"],
    [-2.16, "#c02020"],
  ] as const)
    for (const z of [-0.6, 0.6]) {
      const l = new Mesh(
        new BoxGeometry(0.04, 0.16, 0.32),
        new MeshBasicMaterial({ color: c }),
      );
      l.position.set(x, 0.74, z);
      car.add(l);
    }
  part(
    car,
    5,
    0.03,
    D / 2 + 4.6,
    [{ at: when(4, 0.1), do: "fly", lift: 3.8, push: 0.62 }],
    -Math.PI / 2 + 0.05,
  );
  // Far trees and a dark deck of cloud, so the yard sits somewhere.
  const far = new InstancedMesh(
    new IcosahedronGeometry(1, 1),
    mat({ color: "#1f2a24", roughness: 1 }),
    90,
  );
  const m4 = new Matrix4();
  for (let i = 0; i < 90; i++) {
    const a = (i / 90) * Math.PI * 2;
    const d = 70 + r() * 26;
    m4.compose(
      new Vector3(Math.sin(a) * d, 1 + r() * 2, Math.cos(a) * d),
      new Quaternion(),
      new Vector3(4 + r() * 6, 3 + r() * 5, 4 + r() * 6),
    );
    far.setMatrixAt(i, m4);
  }
  scene.add(far);
  const domeT = paint(1024, 256, (g, q) => {
    const s = g.createLinearGradient(0, 0, 0, 256);
    s.addColorStop(0, "#10171c");
    s.addColorStop(0.62, "#2b393d");
    s.addColorStop(0.86, "#64736a");
    s.addColorStop(0.985, "#c39a5c");
    s.addColorStop(1, "#d9a761");
    g.fillStyle = s;
    g.fillRect(0, 0, 1024, 256);
    for (let i = 0; i < 260; i++) {
      const [x, y, w] = [q() * 1024, q() * 190, 50 + q() * 170];
      const c = g.createRadialGradient(0, 0, 0, 0, 0, w);
      const dark = q() < 0.62;
      c.addColorStop(0, dark ? "rgba(8,13,17,.3)" : "rgba(126,146,146,.13)");
      c.addColorStop(1, "rgba(0,0,0,0)");
      for (const off of [-1024, 0, 1024]) {
        g.save();
        g.translate(x + off, y);
        g.scale(1, 0.2);
        g.fillStyle = c;
        g.fillRect(-w, -w, w * 2, w * 2);
        g.restore();
      }
    }
  });
  const dome = new Mesh(
    new SphereGeometry(200, 40, 18, 0, Math.PI * 2, 0, Math.PI / 2 + 0.02),
    new MeshBasicMaterial({ map: domeT, side: 1, fog: false }),
  );
  dome.scale.y = 0.55;
  scene.add(dome);
  // Rain and grit the wind carries past.
  const grit = new InstancedMesh(
    new BoxGeometry(1, 0.012, 0.012),
    new MeshBasicMaterial({
      color: "#d3dcda",
      transparent: true,
      opacity: 0.3,
    }),
    high ? 700 : 320,
  );
  grit.frustumCulled = false;
  scene.add(grit);
  const gs = Array.from({ length: grit.count }, () => [r(), r(), r(), r()]);

  const [P, Q, S, Q2, X] = [
    new Vector3(),
    new Quaternion(),
    new Vector3(),
    new Quaternion(),
    new Vector3(),
  ];
  const [ONE, SIDE] = [new Vector3(1, 1, 1), new Vector3(1, 0, 0)];
  /** Carried off by the wind: quicker and quicker downwind, up, then slowly down. */
  const carry = (
    p: Vector3,
    dt: number,
    seed: number,
    lift: number,
    push: number,
  ) => {
    p.x += push * (2.6 * dt + 8.5 * dt * dt);
    p.y = Math.max(0.12, p.y + lift * (0.6 + 0.8 * seed) * dt - 1.5 * dt * dt);
    p.z += Math.sin(seed * 40) * 2.6 * dt - 1.6 * dt * dt * (seed - 0.35);
  };
  const ease = (x: number) =>
    Math.min(1, Math.max(0, x)) ** 2 * (3 - 2 * Math.min(1, Math.max(0, x)));
  const dirt = new Color("#8b7556");
  const green = new Color("#ffffff");

  return {
    canvas,
    draw(t: number, w: number, h: number, wide: boolean) {
      const pw = Math.round(w);
      const ph = Math.round(h);
      if (canvas.width !== pw || canvas.height !== ph)
        gl.setSize(pw, ph, false);
      const k = Math.max(0, Math.min(5.999, (t - open) / step));
      const gust =
        Math.min(1, Math.max(0, (t - open + 1) / 2)) * (0.16 + 0.84 * (k / 6));
      for (const x of parts) {
        const { o } = x;
        P.copy(x.p);
        Q.copy(x.q);
        let gone = false;
        let shake = 0;
        for (const a of x.acts) {
          const dt = t - a.at;
          if (dt <= 0) {
            // It strains before it lets go.
            if (dt > -0.7) shake = (1 + dt / 0.7) * 0.03;
            break;
          }
          if (a.do === "drop") gone = true;
          else if (a.do === "fly") {
            carry(P, dt, x.seed, a.lift ?? 3, a.push ?? 1);
            Q.multiply(
              Q2.setFromAxisAngle(
                x.axis,
                x.spin * dt * Math.min(1.4, 0.5 + dt),
              ),
            );
            gone = P.x > 60;
          } else {
            const lean = Math.min(Math.PI / 2 - 0.03, 2.6 * dt * dt + 0.1 * dt);
            Q.multiply(
              Q2.setFromAxisAngle(SIDE, a.do === "fall" ? lean : -lean),
            );
          }
        }
        o.visible = !gone;
        if (gone) continue;
        if (shake) {
          P.x += Math.sin(t * 61 + x.seed * 9) * shake;
          P.y += Math.sin(t * 73 + x.seed * 5) * shake * 0.6;
        }
        o.position.copy(P);
        o.quaternion.copy(Q);
      }
      const snap = when(2, 0.42);
      const bend = Math.min(0.34, gust * 0.4) + Math.sin(t * 7) * 0.02 * gust;
      tree.rotation.z =
        -bend * (t > snap ? Math.max(0.35, 1 - (t - snap) * 2) : 1);
      const down = Math.min(1.75, Math.max(0, t - snap) ** 2 * 3);
      crown.rotation.z = -bend * 0.5 - down;
      crown.visible = t < when(3, 0.5);
      for (const s of swarms) {
        const n = s.m.count;
        for (let i = 0; i < n; i++) {
          P.fromArray(s.p, i * 3);
          Q.fromArray(s.q, i * 4);
          S.copy(ONE);
          const dt = t - s.at[i];
          const seed = s.seed[i];
          if (s.land) {
            const go = Math.min(1, Math.max(0, dt / 1.05));
            if (dt <= 0) S.setScalar(0);
            X.fromArray(s.land, i * 3);
            P.lerp(X, go);
            P.y += Math.sin(go * Math.PI) * 2.2 * seed;
            Q.setFromAxisAngle(
              X.set(Math.sin(seed * 9), 0.4, Math.cos(seed * 7)).normalize(),
              (1 - go) * 14 * seed,
            );
            Q.multiply(Q2.setFromAxisAngle(X.set(0, 1, 0), seed * 44));
            S.multiplyScalar(0.55 + seed * 0.9);
            const sw = t - (s.sweep ?? 1e9) - seed * 1.1;
            if (sw > 0) carry(P, sw, seed, 1.3, 1);
            if (dt <= 0) S.setScalar(0);
          } else if (dt > 0) {
            carry(
              P,
              dt * (s.soft ? 1.15 : 1),
              seed,
              s.soft ? 1.6 : 3.2,
              0.85 + seed * 0.5,
            );
            Q.multiply(
              Q2.setFromAxisAngle(
                X.set(
                  Math.sin(seed * 31),
                  Math.cos(seed * 17),
                  Math.sin(seed * 53),
                ).normalize(),
                dt * (5 + seed * 9),
              ),
            );
          } else if (s.soft) {
            // Leaves lean with the tree.
            const y = P.y;
            P.x += bend * y * 0.95 + Math.sin(t * 9 + seed * 40) * 0.09 * gust;
            P.y -= bend * bend * y * 0.45;
          } else if (dt > -0.5)
            P.y +=
              Math.abs(Math.sin(t * 38 + seed * 9)) * 0.07 * (1 + dt / 0.5);
          if (P.x > 60) S.setScalar(0);
          s.m.setMatrixAt(i, m4.compose(P, Q, S));
        }
        s.m.instanceMatrix.needsUpdate = true;
      }
      const fast = 14 + 60 * gust;
      gs.forEach(([a, b, c, d], i) => {
        const x = ((a * 60 + t * fast * (0.7 + d * 0.6)) % 60) - 30;
        P.set(x, b * b * 13 + 0.1, c * 36 - 14);
        Q.setFromAxisAngle(X.set(0, 0, 1), -0.13 * (1 - gust * 0.7));
        m4.compose(
          P,
          Q,
          S.set((0.35 + d) * (0.5 + 2.6 * gust), 1 + d * 2, 1 + d * 2),
        );
        grit.setMatrixAt(i, m4);
      });
      grit.instanceMatrix.needsUpdate = true;
      (grit.material as MeshBasicMaterial).opacity = 0.1 + 0.34 * gust;
      M.grass.color
        .copy(green)
        .lerp(dirt, ease((t - when(4, 0.3)) / (step * 1.6)) * 0.85);
      M.bark.color.set("#5a4632").lerp(X2, ease((t - when(4, 0)) / step));
      const beat = (t * 0.63) % 1.9;
      const zap =
        t > open && beat < 0.26
          ? Math.max(0, Math.sin(beat * 60)) * (1 - beat / 0.26)
          : 0;
      bolt.intensity = zap * 3.4;
      sun.intensity = 3.1 - 1.1 * gust;
      sky.intensity = 1.15 + zap * 0.8;
      dome.rotation.y = t * 0.012;
      // The camera circles the front of the house and shakes harder as the wind climbs.
      const run = ease(t / (open + step * 6 + 3));
      const az = -0.62 + 1.12 * run;
      const dist =
        (wide ? 24 : 27.5) -
        3.4 * Math.sin(run * Math.PI) +
        5 * (1 - ease(t / 2.6));
      const jolt = 0.045 * gust * gust;
      cam.aspect = w / h;
      const across = ((wide ? 50 : 40) * Math.PI) / 180;
      cam.fov = wide
        ? 32
        : (2 * Math.atan(Math.tan(across / 2) / cam.aspect) * 180) / Math.PI;
      cam.position.set(
        Math.sin(az) * dist + Math.sin(t * 41) * jolt,
        5.4 + 1.5 * Math.sin(run * 3) + Math.sin(t * 53) * jolt,
        Math.cos(az) * dist,
      );
      cam.lookAt(
        (wide ? -3.6 : 0.4) + Math.sin(t * 37) * jolt,
        wide ? 2.2 : 1.7,
        0,
      );
      cam.updateProjectionMatrix();
      gl.render(scene, cam);
    },
    end() {
      scene.traverse((o) => {
        if (o instanceof Mesh) o.geometry.dispose();
      });
      Object.values(M).forEach((m) => m.dispose());
      Object.values(T).forEach((x) => x.dispose());
      domeT.dispose();
      gl.dispose();
      gl.forceContextLoss();
    },
  };
}
const X2 = new Color("#d8c39c");
