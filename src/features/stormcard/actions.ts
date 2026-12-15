"use server";

import { supabaseServer } from "@/lib/supabase/server";
import { cardFor } from "@/lib/stormcard/data";

export type Collected = { day: string; name: string; rarity: string };

/** Adds a day's card to the signed in member's collection (rebuilt here, so it can't be faked). */
export async function collectCard(
  day: string,
): Promise<{ ok: true } | { error: string }> {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(day))
    return { error: "That card didn't come through." };
  const sb = await supabaseServer();
  const {
    data: { user },
  } = await sb.auth.getUser();
  if (!user) return { error: "Sign in to collect cards." };
  const card = await cardFor(day);
  if (!card) return { error: "That day has no card." };
  const { error } = await sb
    .from("storm_card_collection")
    .upsert(
      { user_id: user.id, day, name: card.name, rarity: card.rarity },
      { onConflict: "user_id,day" },
    );
  return error ? { error: "Couldn't save the card. Try again." } : { ok: true };
}

export async function myCards(): Promise<Collected[] | null> {
  const sb = await supabaseServer();
  const {
    data: { user },
  } = await sb.auth.getUser();
  if (!user) return null;
  const { data } = await sb
    .from("storm_card_collection")
    .select("day,name,rarity")
    .order("day", { ascending: false })
    .limit(200);
  return (data ?? []) as Collected[];
}
