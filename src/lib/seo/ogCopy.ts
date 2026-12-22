import "server-only";
import { unstable_cache } from "next/cache";
import { COLORS_TAG } from "@/lib/colors/server";

/**
 * What a share picture shows, read again every few hours at most. The picture is stored for as
 * long as the shortest-lived thing it read, so one that read a live feed was drawn (and written
 * to the edge) again every few minutes for as long as the link was being opened.
 */
export const ogCopy = <T>(key: string, hours: number, make: () => Promise<T>) =>
  unstable_cache(make, ["og", key], {
    revalidate: hours * 3600,
    tags: [COLORS_TAG],
  })();
