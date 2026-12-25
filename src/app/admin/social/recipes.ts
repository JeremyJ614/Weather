"use client";

import { rpcDirect } from "@/lib/supabase/direct";
import {
  cleanSaved,
  hashOf,
  type Recipe,
  type Saved,
} from "@/lib/social/recipe";
import { recipeCall } from "./actions";

/**
 * Favorites and recents, kept in the database so every device shows the same ones. The browser asks
 * with the admin's own sign-in; the server is only the way round when that has just run out.
 */
async function call<T>(fn: string, args: Record<string, unknown> = {}) {
  const r = await rpcDirect<T>(fn, args);
  if (r) return r.data;
  const s = await recipeCall(fn, args);
  if ("error" in s) throw new Error(s.error);
  return s.data as T;
}
export const mine = async (): Promise<Saved[]> =>
  cleanSaved(await call("social_recipes_mine"));
export const used = (r: Recipe, name: string) =>
  call<string>("social_recipe_used", {
    p_hash: hashOf(r),
    p_spec: r,
    p_name: name,
  });
export const change = (
  id: string,
  to: { star?: boolean; name?: string; sort?: number },
) =>
  call("social_recipe_set", {
    p_id: id,
    p_star: to.star ?? null,
    p_name: to.name ?? null,
    p_sort: to.sort ?? null,
  });
