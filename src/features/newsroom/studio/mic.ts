/**
 * The microphone (Newsroom 9.2). Hears the voice as plain samples, not through a phone-call codec,
 * tells how loud it is and whether somebody is talking, and keeps the sound only while recording.
 */
const TAP = `registerProcessor("tap", class extends AudioWorkletProcessor {
  constructor() { super(); this.b = new Float32Array(1920); this.n = 0; }
  process(i) {
    const c = i[0][0];
    if (c) for (let k = 0; k < c.length; k++) {
      this.b[this.n++] = c[k];
      if (this.n === this.b.length) { this.port.postMessage(this.b); this.n = 0; }
    }
    return true;
  }
});`;
export type MicWants = { device?: string; clean?: boolean };
export const HZ = 48000;

export class Mic {
  /** 0 silent to 1 as loud as it goes, falling back slowly like a real meter. */
  level = 0;
  /** When it was last too loud to be recorded cleanly. */
  hot = -1e9;
  /** Nobody has said a word for a moment. */
  quiet = false;
  private floor = 0.004;
  private heard = performance.now();
  private keeping = false;
  private parts: Blob[] = [];
  private fresh: Int16Array<ArrayBuffer>[] = [];
  private n = 0;
  /** The page's clock when the first kept sample was in the air. */
  private zero = Infinity;

  private constructor(
    private ac: AudioContext,
    private stream: MediaStream,
  ) {}
  static async open(o: MicWants = {}) {
    const stream = await navigator.mediaDevices.getUserMedia({
      audio: {
        deviceId: o.device ? { exact: o.device } : undefined,
        channelCount: 1,
        sampleRate: HZ,
        echoCancellation: false,
        autoGainControl: false,
        noiseSuppression: o.clean ?? true,
      },
    });
    const ac = new AudioContext({ sampleRate: HZ, latencyHint: "interactive" });
    const url = URL.createObjectURL(
      new Blob([TAP], { type: "text/javascript" }),
    );
    try {
      await ac.audioWorklet.addModule(url);
      await ac.resume();
    } finally {
      URL.revokeObjectURL(url);
    }
    const m = new Mic(ac, stream);
    const tap = new AudioWorkletNode(ac, "tap", { numberOfOutputs: 0 });
    tap.port.onmessage = (e: MessageEvent<Float32Array>) => m.hear(e.data);
    ac.createMediaStreamSource(stream).connect(tap);
    return m;
  }
  get device() {
    return this.stream.getAudioTracks()[0]?.getSettings().deviceId ?? "";
  }
  private hear(x: Float32Array) {
    let [sum, top] = [0, 0];
    for (const v of x) {
      sum += v * v;
      top = Math.max(top, Math.abs(v));
    }
    const now = performance.now();
    const loud = Math.sqrt(sum / x.length);
    this.level = Math.max(top, this.level * 0.86);
    if (top > 0.985) this.hot = now;
    // The room's own hum is learned slowly; a voice stands well above it.
    this.floor =
      loud < this.floor ? loud * 0.3 + this.floor * 0.7 : this.floor * 1.003;
    if (loud > Math.max(0.006, this.floor * 2.8)) this.heard = now;
    this.quiet = now - this.heard > 650;
    if (!this.keeping) return;
    const out = new Int16Array(x.length);
    for (let i = 0; i < x.length; i++)
      out[i] = Math.max(-1, Math.min(1, x[i])) * 32767;
    this.fresh.push(out);
    this.n += x.length;
    // The quickest of these to arrive says best when the sound really was.
    this.zero = Math.min(this.zero, now - (this.n / HZ) * 1000);
    if (this.fresh.length >= 250) this.put();
  }
  private put() {
    if (this.fresh.length) this.parts.push(new Blob(this.fresh));
    this.fresh = [];
  }
  begin() {
    [this.parts, this.fresh, this.n, this.zero] = [[], [], 0, Infinity];
    this.keeping = true;
  }
  /** The sound so far, and when it began on the page's clock. */
  end() {
    this.keeping = false;
    this.put();
    const pcm = new Blob(this.parts);
    const zero = this.zero;
    this.parts = [];
    return { pcm, zero };
  }
  close() {
    this.keeping = false;
    this.stream.getTracks().forEach((t) => t.stop());
    void this.ac.close().catch(() => {});
  }
}
export async function microphones() {
  const all = await navigator.mediaDevices?.enumerateDevices().catch(() => []);
  return (all ?? []).filter((d) => d.kind === "audioinput" && d.deviceId);
}
