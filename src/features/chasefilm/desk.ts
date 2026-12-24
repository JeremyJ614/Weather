import type { RadarMode, ViewId } from "@/lib/chasefilm/cues";

/**
 * How the Social Corner drives a film that is playing in its preview (W15): play, pause, scrub,
 * and change the speed, the camera and the radar on the spot, with no reload. The page puts the
 * handle on `window`; the Social Corner frames that page.
 */
export type StoryState = {
  /** Second of the film, and its length. */
  sec: number;
  secs: number;
  playing: boolean;
  /** The loading screen is up: it plays once all of it is in. */
  loading: boolean;
  /** 0 to 1 of the radar and the map loaded, and how many scans. */
  loaded: number;
  have: number;
  want: number;
  /** What is on right now (a recorded switch may have changed it). */
  view: ViewId;
  radar: RadarMode;
  /** The camera's own zoom and angle right now, before the owner's (`lib/chasefilm/aim`). */
  cam: { zoom: number; tilt: number; turn: number } | null;
  /** Between the opening and the closing picture (seconds): where the owner's zoom and angle show. */
  drive: [number, number];
  /** The film's tornadoes, 0 to 1 along it. */
  marks: { p: number; ef: string; name: string; color: string }[];
  /** The clock on the picture ("5:24 PM"). */
  clock: string;
  /** Something the owner should know (its radar isn't coming in), said under the controls. */
  note?: string;
};

export type StoryHandle = {
  state: () => StoryState | null;
  play: () => void;
  pause: () => void;
  /** 0 to 1 of the whole film. */
  seek: (p: number) => void;
  /** Options (`view`, `radar`, `len`…) changed while it plays. */
  set: (o: Record<string, string>) => void;
  /** Milliseconds until it has been seen once through (0: it has). The TV moves on after that. */
  left: () => number;
};

declare global {
  interface Window {
    __sswxStory?: StoryHandle;
    /**
     * Asked before a picture or a clip is made. The screen gets everything it needs in first, and
     * for a still holds the moment that is on it; the answer lets it go on.
     */
    __sswxHold?: (what: "still" | "clip") => Promise<() => void>;
  }
}
