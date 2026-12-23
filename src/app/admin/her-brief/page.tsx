import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { requireAdmin } from "@/lib/auth/admin-guard";
import { herText, type HerCard, type HerConfig } from "@/lib/brief/her";
import { buildHerCard } from "@/lib/brief/herCard";
import { herPalette } from "@/lib/brief/herColors";
import { getColors } from "@/lib/colors/server";
import type { HerSaved } from "./actions";
import { HerBrief } from "./HerBrief";

export const metadata: Metadata = {
  title: "Her Daily Brief · Admin · StormSync Media",
};

const EMPTY: HerConfig = {
  name: "",
  place: "",
  lat: null,
  lon: null,
  signoff: "",
};

/** Owner W1: Andrea's own morning weather, as a picture, a GIF or video, and text. Founder only. */
export default async function HerBriefPage() {
  const { supabase, isFounder } = await requireAdmin();
  if (!isFounder) notFound();
  const [{ data }, colors] = await Promise.all([
    supabase
      .from("app_config")
      .select("key, value")
      .in("key", ["her_brief", "her_brief_log"]),
    getColors(),
  ]);
  const cfg = {
    ...EMPTY,
    ...((data?.find((r) => r.key === "her_brief")
      ?.value as Partial<HerConfig>) ?? {}),
  };
  const log =
    (data?.find((r) => r.key === "her_brief_log")?.value as
      HerSaved[] | null) ?? [];
  let card: HerCard | null = null,
    error: string | null = null;
  if (cfg.lat != null && cfg.lon != null) {
    try {
      card = await buildHerCard({
        name: cfg.name,
        place: cfg.place,
        lat: cfg.lat,
        lon: cfg.lon,
      });
    } catch {
      error =
        "The forecast service didn't answer just now. Refresh in a minute.";
    }
  }
  return (
    <HerBrief
      cfg={cfg}
      card={card}
      text={card ? herText(card, cfg.signoff) : ""}
      palette={herPalette(colors)}
      error={error}
      log={log}
    />
  );
}
