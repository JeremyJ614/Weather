import type { CamLook, Layout } from "@/lib/newsroom/show";
import { isMap } from "../boards";

/** Where the presenter goes when nobody chose: by what the board is. */
export function autoLayout(board: string, cut: CamLook["cut"]): Layout {
  if (board === "talk") return "full";
  if (board === "open" || board === "close") return "off";
  if (board === "photo") return "window";
  if (isMap(board)) return cut === "room" ? "window" : "front";
  return "two";
}

export const layoutOf = (
  s: { board: string; cam?: Layout },
  cut: CamLook["cut"],
) => {
  const l = s.cam ?? autoLayout(s.board, cut);
  // Standing in front of a map takes a background that can be taken away.
  return l === "front" && cut === "room" ? "window" : l;
};
