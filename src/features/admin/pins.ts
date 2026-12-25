import { ADMIN_SECTIONS } from "@/lib/admin/sections";

/** The phone bar's own two tabs and the sections opened lately, kept on this device. */
const PINS = "sswx-admin-pins";
const LATELY = "sswx-admin-lately";
export const MOST = 2;
const START = ["social", "members"];

const read = (key: string): string[] | null => {
  try {
    const v: unknown = JSON.parse(localStorage.getItem(key) ?? "null");
    return Array.isArray(v) ? v.filter((x) => typeof x === "string") : null;
  } catch {
    return null;
  }
};
const write = (key: string, v: string[]) => {
  try {
    localStorage.setItem(key, JSON.stringify(v));
    dispatchEvent(new Event("sswx-admin-pins"));
  } catch {}
};
export const watch = (tell: () => void) => {
  addEventListener("sswx-admin-pins", tell);
  addEventListener("storage", tell);
  return () => {
    removeEventListener("sswx-admin-pins", tell);
    removeEventListener("storage", tell);
  };
};
export const raw = () => {
  try {
    return `${localStorage.getItem(PINS)}|${localStorage.getItem(LATELY)}`;
  } catch {
    return "";
  }
};

export const pinned = () => (read(PINS) ?? START).slice(0, MOST);
export function pin(id: string) {
  const now = pinned();
  write(
    PINS,
    now.includes(id) ? now.filter((x) => x !== id) : [...now, id].slice(-MOST),
  );
}
export const lately = () => read(LATELY) ?? [];
/** Remembers the section a path belongs to. */
export function visit(path: string) {
  const id = sectionAt(path)?.id;
  if (id) write(LATELY, [id, ...lately().filter((x) => x !== id)].slice(0, 6));
}
/** Which sections this admin may open; `allowed` null is the founder: all of them. */
export const openTo = (allowed: string[] | null) =>
  ADMIN_SECTIONS.filter(
    (x) =>
      x.href &&
      (!allowed ||
        (!x.founderOnly &&
          (x.id === "audit" || allowed.includes(x.perm ?? x.id)))),
  );
export const sectionAt = (path: string) =>
  ADMIN_SECTIONS.filter(
    (x) => x.href && (path === x.href || path.startsWith(`${x.href}/`)),
  ).sort((a, b) => b.href!.length - a.href!.length)[0];
