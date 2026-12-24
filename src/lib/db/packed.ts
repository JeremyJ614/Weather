import { deflateRawSync, inflateRawSync } from "node:zlib";

/**
 * Big records stored packed (upgrade 8.4, owner's pick zzw5:9). A forecast map or a day's history is
 * mostly repeated keys and close numbers, so packing it takes the row to about a fifth of its JSON.
 * The column stays jsonb: `{ z: "…" }`, plus any small part (`open`) that SQL still reads by path.
 * Rows saved before this read exactly as they did.
 */
type Stored = { z?: unknown };

export const packed = (v: unknown, open: Record<string, unknown> = {}) => ({
  ...open,
  z: deflateRawSync(Buffer.from(JSON.stringify(v)), { level: 9 }).toString(
    "base64",
  ),
});

export function unpacked<T>(v: unknown): T {
  const z = (v as Stored | null)?.z;
  return typeof z === "string"
    ? (JSON.parse(
        inflateRawSync(Buffer.from(z, "base64")).toString("utf8"),
      ) as T)
    : (v as T);
}
