/** A small picture of what each saved set of settings last made, kept on this device only. */
const KEY = "sswx.social.thumbs";
const MOST = 40;
const read = (): [string, string][] => {
  try {
    const v = JSON.parse(localStorage.getItem(KEY) ?? "[]");
    return Array.isArray(v) ? v : [];
  } catch {
    return [];
  }
};
export const thumbs = () => new Map(read());

/** From a finished picture or a frame of a clip; a full store only means no thumbnail. */
export async function keepThumb(hash: string, from: Blob | HTMLCanvasElement) {
  try {
    let src: CanvasImageSource & { width: number; height: number };
    let done = () => {};
    if (from instanceof HTMLCanvasElement) src = from;
    else if (from.type.startsWith("video")) {
      const v = document.createElement("video");
      v.muted = true;
      v.playsInline = true;
      v.preload = "auto";
      const url = URL.createObjectURL(from);
      v.src = url;
      await new Promise((ok, no) => {
        v.onloadeddata = ok;
        v.onerror = no;
        setTimeout(no, 6000);
      });
      v.currentTime = v.duration * 0.6;
      await new Promise((ok) => {
        v.onseeked = ok;
        setTimeout(ok, 2000);
      });
      const c = document.createElement("canvas");
      c.width = v.videoWidth;
      c.height = v.videoHeight;
      c.getContext("2d")!.drawImage(v, 0, 0);
      src = c;
      done = () => URL.revokeObjectURL(url);
    } else {
      const b = await createImageBitmap(from);
      src = b;
      done = () => b.close();
    }
    const c = document.createElement("canvas");
    const k = 150 / Math.max(src.width, src.height);
    c.width = Math.round(src.width * k);
    c.height = Math.round(src.height * k);
    const g = c.getContext("2d")!;
    g.imageSmoothingQuality = "high";
    g.drawImage(src, 0, 0, c.width, c.height);
    done();
    const all = read().filter(([h]) => h !== hash);
    localStorage.setItem(
      KEY,
      JSON.stringify(
        [[hash, c.toDataURL("image/webp", 0.72)], ...all].slice(0, MOST),
      ),
    );
  } catch {
    /* no thumbnail */
  }
}
