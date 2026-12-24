/**
 * Finds the presenter in a picture without a green screen (Newsroom 9.2b), with Google's MediaPipe
 * running on this device. It is fetched only when somebody turns it on, from public copies pinned
 * to one release, and each part must match its fingerprint or it never runs. That release is the
 * last one whose code reports nothing to anyone; newer ones do, so it is not to be moved up.
 */
const BASE = "https://cdn.jsdelivr.net/npm/@mediapipe/tasks-vision@0.10.21/";
const PARTS = [
  [
    `${BASE}vision_bundle.mjs`,
    "40f4123dfcd75cfa58add046919cc6f52fde66f009ff582997c09ba54c6ba27c",
    "text/javascript",
    137735,
  ],
  [
    `${BASE}wasm/vision_wasm_internal.js`,
    "4a97e2520ba506c680ecd6ba6acfb146888afa0e2746d57f205352bc6ebb82eb",
    "text/javascript",
    204284,
  ],
  [
    `${BASE}wasm/vision_wasm_internal.wasm`,
    "f00ec4731faa23b3e714d00e88d4d10e2df5c0a427d3a2b4ae6e3526fdd14ef7",
    "application/wasm",
    9574032,
  ],
  [
    "https://storage.googleapis.com/mediapipe-models/image_segmenter/selfie_segmenter/float16/1/selfie_segmenter.tflite",
    "191ac9529ae506ee0beefa6b2c945a172dab9d07d1e802a290a4e4038226658b",
    "application/octet-stream",
    249537,
  ],
] as const;
const ALL = PARTS.reduce((n, p) => n + p[3], 0);
type Mask = { getAsFloat32Array(): Float32Array; close(): void };
type Finder = {
  segmentForVideo(
    p: OffscreenCanvas,
    ms: number,
  ): { confidenceMasks?: Mask[]; close(): void };
  close(): void;
};
type Kit = {
  ImageSegmenter: {
    createFromOptions(files: object, o: object): Promise<Finder>;
  };
};
/** The finder looks at pictures this big, and answers in the same size. */
export const LOOK = 256;

async function part(
  [url, sum, type, size]: (typeof PARTS)[number],
  on: (n: number) => void,
) {
  const r = await fetch(url);
  if (!r.ok || !r.body) throw new Error("fetch");
  const u = new Uint8Array(size);
  let n = 0;
  for (const reader = r.body.getReader(); ;) {
    const { value, done } = await reader.read();
    if (done) break;
    if (n + value.length > size) throw new Error("size");
    u.set(value, n);
    n += value.length;
    on(value.length);
  }
  const got = new Uint8Array(await crypto.subtle.digest("SHA-256", u));
  if ([...got].map((b) => b.toString(16).padStart(2, "0")).join("") !== sum)
    throw new Error("sum");
  return { u, url: URL.createObjectURL(new Blob([u], { type })) };
}
let making: Promise<Finder> | null = null;
/** The helper, fetched once for as long as the page is open. */
export function finder(onPart: (k: number) => void = () => {}) {
  making ??= (async () => {
    let n = 0;
    const [code, loader, wasm, model] = await Promise.all(
      PARTS.map((p) => part(p, (more) => onPart((n += more) / ALL))),
    );
    try {
      const kit = (await import(
        /* webpackIgnore: true */ /* turbopackIgnore: true */ code.url
      )) as Kit;
      return await kit.ImageSegmenter.createFromOptions(
        { wasmLoaderPath: loader.url, wasmBinaryPath: wasm.url },
        {
          baseOptions: { modelAssetBuffer: model.u, delegate: "CPU" },
          runningMode: "VIDEO",
          outputConfidenceMasks: true,
          outputCategoryMask: false,
        },
      );
    } finally {
      for (const p of [code, loader, wasm, model]) URL.revokeObjectURL(p.url);
    }
  })();
  making.catch(() => (making = null));
  return making;
}

/** Where the presenter is, 0 to 255 for each spot, steadied from one picture to the next. */
export class Person {
  readonly mask = new Uint8Array(LOOK * LOOK);
  private small = new OffscreenCanvas(LOOK, LOOK);
  private g = this.small.getContext("2d", { willReadFrequently: true })!;
  private soft: Float32Array | null = null;
  private clock = performance.now();
  constructor(private f: Finder) {}
  look(pic: CanvasImageSource, w: number, h: number, steady = 0.35) {
    this.g.drawImage(pic, 0, 0, w, h, 0, 0, LOOK, LOOK);
    // It only takes times that go up.
    const r = this.f.segmentForVideo(this.small, (this.clock += 33));
    const m = r.confidenceMasks?.[0];
    if (m) {
      const x = m.getAsFloat32Array();
      const old = this.soft;
      const keep = old ? steady : 0;
      if (!old) this.soft = new Float32Array(x.length);
      const s = this.soft!;
      for (let i = 0; i < x.length; i++) {
        s[i] = x[i] * (1 - keep) + s[i] * keep;
        this.mask[i] = s[i] * 255;
      }
    }
    r.close();
    return this.mask;
  }
}
