/**
 * What an error says, for a person to read. The page being filmed sits in a frame, and an error from
 * in there is not this window's `Error`: `instanceof` missed it, and its reason was lost.
 */
export const said = (e: unknown, otherwise: string) => {
  const m = (e as { message?: unknown } | null | undefined)?.message;
  return typeof m === "string" && m ? m : otherwise;
};
