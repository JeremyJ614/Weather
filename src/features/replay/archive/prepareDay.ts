import type { ArchiveEvent } from "./types";
import { fromArchive, type Replayable } from "@/features/replay/map/replayable";
import { buildLod } from "@/features/replay/map/lod";

/** What the page needs from an archive file, with the level-of-detail rings built. */
export function prepareDay(event: ArchiveEvent): Replayable {
  const replay = fromArchive(event);
  return { ...replay, lod: buildLod(replay) };
}

/** What a day's file said, as a person should hear it. */
export function failureText(status: number): string {
  return status === 404
    ? "That day is not in the archive."
    : "The survey archive did not answer. Try again in a minute.";
}
