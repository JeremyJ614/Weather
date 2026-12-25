"use client";

import { useMemo } from "react";
import { PRODUCTS, resilientTileUrl } from "@/lib/radar/products";
import { quotes } from "@/lib/tv/quotes";
import { tvc } from "@/lib/tv/colors";
import { useColors, useFeed, useMapScene, useScene } from "../../core";
import { stamp } from "../video/clip";
import {
  GOLD,
  face,
  fit,
  foil,
  grain,
  lay,
  line,
  out,
  rnd,
  say,
  setIn,
  shade,
  soft,
  tagline,
  vignette,
  type P,
} from "./kit";
import { Poster } from "./Poster";

const NWS = "https://api.weather.gov/products";
/** Whose words: the national forecast desk, or the severe storm desk. */
const DESKS: Record<
  string,
  { type: string; at: string; who: string; where: string }
> = {
  national: {
    type: "PMD",
    at: "SPD",
    who: "Weather Prediction Center",
    where: "National Weather Service",
  },
  storms: {
    type: "SWO",
    at: "DY1",
    who: "Storm Prediction Center",
    where: "National Weather Service",
  },
};
const nowMs = () => Date.now();

/** The newest text of a desk or a local office (its three letters). */
function useText(type: string, at: string) {
  const list = useFeed<{ "@graph": { id: string; issuanceTime: string }[] }>(
    type ? `${NWS}/types/${type}/locations/${at}` : null,
    900_000,
  );
  const id = list.data?.["@graph"]?.[0]?.id;
  const text = useFeed<{ productText: string; issuanceTime: string }>(
    id ? `${NWS}/${id}` : null,
    3_600_000,
  );
  return {
    data: text.data,
    failed: list.failed || text.failed || (!!list.data && !id),
  };
}

/**
 * Storm Quote Card (upgrade 12.2, zzw9:20): one sentence a forecaster really wrote today, lit up
 * word by word over the live radar. The best sentence is picked by itself; the owner can take the
 * next one, another desk, a local office, or write their own.
 */
export default function QuotePoster() {
  const ctx = useScene();
  const colors = useColors();
  const from = String(ctx.opt.from ?? "national");
  const office = String(ctx.opt.office ?? "")
    .trim()
    .toUpperCase()
    .slice(0, 3);
  const local = from === "local" && /^[A-Z]{3}$/.test(office);
  const own = String(ctx.opt.words ?? "").trim();
  const desk = DESKS[from] ?? DESKS.national;
  const { data, failed } = useText(
    own ? "" : local ? "AFD" : desk.type,
    local ? office : desk.at,
  );
  const nth = Math.max(1, Number(ctx.opt.nth) || 1);
  const quote = useMemo(() => {
    if (own)
      return {
        text: own.slice(0, 280),
        who: String(ctx.opt.by ?? "").trim() || "Weather Center",
        where: "",
        at: nowMs(),
      };
    if (!data) return null;
    const list = quotes(data.productText);
    const text = list[Math.min(nth, list.length) - 1];
    if (!text) return null;
    const city =
      /^NWS (?:Weather Forecast Office )?([A-Za-z./ -]+?) ([A-Z]{2})\s*$/m.exec(
        data.productText,
      );
    return {
      text,
      who: local ? `NWS ${city ? city[1].trim() : office}` : desk.who,
      where: local ? "Local forecast discussion" : desk.where,
      at: Date.parse(data.issuanceTime),
    };
  }, [own, data, nth, local, office, desk, ctx.opt.by]);
  const gold = tvc(colors, "tv:gold");

  useMapScene((kit) => {
    const p = PRODUCTS.find((x) => x.id === "n0q") ?? PRODUCTS[0];
    kit.src("pst-r", {
      type: "raster",
      tiles: [resilientTileUrl(p, Math.floor(nowMs() / 300_000), "")],
      tileSize: 256,
      maxzoom: 8,
    });
    kit.layer({
      id: "pst-r",
      type: "raster",
      source: "pst-r",
      paint: { "raster-opacity": 0.95, "raster-fade-duration": 0 },
    });
    const c = kit.m.getCanvas();
    const tall = c.clientHeight / Math.max(1, c.clientWidth) > 1.12;
    // A tall picture shows the busier eastern two thirds instead of a tiny country.
    const cam = kit.fit(tall ? [-105, 26, -68, 48] : [-125, 25, -66.5, 49.5], {
      top: 0.02,
      bottom: 0.02,
      left: 0.02,
      right: 0.02,
    });
    kit.shot(
      { center: cam.center, zoom: cam.zoom + 0.25 },
      { center: cam.center, zoom: cam.zoom + 0.25 },
      { fixed: true },
    );
  }, []);

  const START = 0.7;
  const count = quote ? quote.text.split(/\s+/).length : 20;
  const each = Math.min(0.17, 4.2 / count);
  const done = START + count * each;

  const draw = (p: P) => {
    if (!quote) return;
    const { g, W, H, t, wide, tall } = p;
    lay(p, "wash", gold, (q) => {
      q.fillStyle = "rgba(4,6,15,.36)";
      q.fillRect(0, 0, W, H);
      shade(q, { x: 0, y: 0, w: W, h: H }, [
        [0, "rgba(3,5,12,.74)"],
        [0.3, "rgba(3,5,12,.24)"],
        [0.7, "rgba(3,5,12,.3)"],
        [1, "rgba(3,5,12,.94)"],
      ]);
      grain(q, { x: 0, y: 0, w: W, h: H }, 0.3, { sx: 1.7 });
      vignette(q, W, H, 0.6);
    });
    // A far flash behind the words now and then.
    const beat = (t % 5.2) - 0.9;
    if (beat > 0 && beat < 0.7) {
      const k = Math.max(0, Math.sin(beat * 21)) * (1 - beat / 0.7) * 0.22;
      g.fillStyle = `rgba(206,222,255,${k})`;
      g.fillRect(0, 0, W, H);
    }
    // Rain in the light, thin and quick.
    const r = rnd(6);
    g.save();
    g.strokeStyle = "rgba(210,226,255,.17)";
    g.lineWidth = 1.6;
    g.beginPath();
    for (let i = 0; i < 46; i++) {
      const d = 0.6 + r() * 0.9;
      const x =
        ((r() * (W + 200) - t * 120 * d) % (W + 200)) + (r() > 2 ? 1 : 0);
      const y = (r() * H + t * 980 * d) % (H + 120);
      const xx = x < -60 ? x + W + 200 : x;
      g.moveTo(xx, y - 120);
      g.lineTo(xx - 7 * d, y - 120 + 58 * d);
    }
    g.stroke();
    g.restore();

    const M = wide ? 130 : 78;
    const story = H / W > 1.5;
    const top = wide ? 190 : story ? 430 : tall ? 286 : 230;
    const foot = wide ? 250 : story ? 470 : tall ? 330 : 280;
    const mark = wide ? 330 : 380;
    const mk = out(t, 0.1, 0.7);
    // The great opening mark in gold.
    lay(
      p,
      "mark",
      "",
      (q) => {
        q.save();
        q.shadowColor = "rgba(0,0,0,.7)";
        q.shadowBlur = 30 * p.px;
        q.font = face(p, 700, "serif")(mark);
        q.fillStyle = foil(q, top + mark * 0.42, mark * 0.7, GOLD);
        q.fillText("“", M - 22, top + mark * 0.5);
        q.restore();
      },
      {
        box: { x: M - 60, y: top - mark * 0.45, w: mark, h: mark },
        fade: mk,
        dy: (1 - mk) * -40,
      },
    );
    const box = { w: W - M * 2, h: H - top - foot - (wide ? 20 : 60) };
    const f = face(p, 700, "serif");
    const q = setIn(g, quote.text, f, box, {
      max: wide ? 96 : 104,
      min: 30,
      lead: 1.2,
    });
    g.save();
    g.font = f(q.size);
    g.textBaseline = "alphabetic";
    const space = g.measureText(" ").width;
    const y0 =
      top +
      (wide ? 30 : 60) +
      (box.h - q.lines.length * q.lead) / 2 +
      q.size * 0.86;
    let n = 0;
    q.lines.forEach((l, i) => {
      let x = M;
      for (const w of l.split(" ")) {
        const k = soft(t, START + n * each, 0.4);
        const hot =
          line(t, START + n * each, 0.24) *
          (1 - line(t, START + n * each + 0.24, 0.6));
        g.globalAlpha = 0.16 + 0.84 * k;
        g.fillStyle = p.ink;
        const y = y0 + i * q.lead - (1 - k) * 6;
        g.fillText(w, x, y);
        if (hot > 0.02) {
          g.globalAlpha = hot;
          g.shadowColor = gold;
          g.shadowBlur = 34 * p.px;
          g.fillStyle = gold;
          g.fillText(w, x, y);
          g.shadowBlur = 0;
        }
        x += g.measureText(w).width + space;
        n++;
      }
    });
    g.restore();

    // Signed.
    const e = out(t, done + 0.1, 0.6);
    if (e > 0) {
      const y = y0 + (q.lines.length - 1) * q.lead + (wide ? 78 : 96);
      g.save();
      g.globalAlpha = e;
      g.fillStyle = gold;
      g.fillRect(M, y - 14, 74 * e, 5);
      const who = quote.who;
      say(p, who, M + 96, y + 4, {
        size: fit(g, who, face(p), W - M * 2 - 96, 54),
        color: p.ink,
      });
      const w = stamp(quote.at, "America/New_York");
      const at = `${w.date}, ${w.time} ${w.zone}`;
      const small = [quote.where, own ? "" : at].filter(Boolean).join(" · ");
      if (small)
        tagline(p, small, M + 96, y + 46, {
          size: fit(
            g,
            small.toUpperCase(),
            face(p, 700, "mono"),
            (W - M * 2 - 96) * 0.84,
            22,
          ),
        });
      g.restore();
    }
    tagline(
      p,
      own ? "In our words" : "From the forecast desk",
      M,
      wide ? 100 : 96,
      { color: gold, a: mk },
    );
  };

  return (
    <Poster
      ready={!!quote && !!ctx.map}
      draw={draw}
      settle={done + 0.9}
      words={
        quote && {
          kick: "From the forecast desk",
          title: `“${quote.text}”`,
          sub: `${quote.who}${quote.where ? `, ${quote.where}` : ""}`,
          lines: [],
        }
      }
      empty={
        !quote && !own && (failed || data) ? (
          <>
            <b>
              {data
                ? "No good line in this one"
                : "The forecast desk isn’t answering"}
            </b>
            <span>
              {local
                ? `Check the office letters (${office}), or pick another desk.`
                : "Pick another desk, or type your own words in the options."}
            </span>
          </>
        ) : undefined
      }
    />
  );
}
