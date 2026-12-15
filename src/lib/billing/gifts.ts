import "server-only";
import { randomInt } from "node:crypto";
import { readJson, writeJson } from "@/lib/ops/store";
import { OWNER_EMAIL } from "@/lib/help/alert";
import { SITE } from "@/lib/seo/site";

/**
 * Gift a plan (W9-11): someone pays once for a month or a year of a plan; the paid checkout
 * makes a code, emailed to the person it's for as a card. Redeeming it starts that plan free
 * for the gifted time (a 100% coupon, no card needed). Kept as small JSON files in the private
 * `ops` bucket, like the other offers.
 */
export type Gift = {
  code: string;
  tier: string;
  /** 1 or 12. */
  months: number;
  cents: number;
  to: string;
  toName: string;
  fromName: string;
  message: string;
  buyer: string | null;
  session: string;
  at: string;
  redeemedBy?: string;
  redeemedAt?: string;
};

const ABC = "ABCDEFGHJKLMNPQRSTUVWXYZ23456789";
export const newGiftCode = () =>
  `GIFT-${Array.from({ length: 4 }, () => ABC[randomInt(ABC.length)]).join("")}-${Array.from({ length: 4 }, () => ABC[randomInt(ABC.length)]).join("")}`;

export const cleanGiftCode = (raw: string | null | undefined) => {
  const c = String(raw ?? "")
    .trim()
    .toUpperCase();
  return /^GIFT-[A-Z0-9]{4}-[A-Z0-9]{4}$/.test(c) ? c : null;
};

export const getGift = (code: string) =>
  readJson<Gift | null>(`perks/gifts/${code}.json`, null);
export const saveGift = (g: Gift) => writeJson(`perks/gifts/${g.code}.json`, g);
/** One gift per paid checkout, so a repeated webhook doesn't make a second code. */
export const giftForSession = (session: string) =>
  readJson<{ code: string } | null>(
    `perks/gift-sessions/${session}.json`,
    null,
  );
export const markGiftSession = (session: string, code: string) =>
  writeJson(`perks/gift-sessions/${session}.json`, { code });

const esc = (s: string) =>
  s.replace(
    /[&<>"']/g,
    (c) =>
      ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[
        c
      ]!,
  );

/** The gift card email, to the person it's for (the buyer gets a copy). */
export async function sendGiftCard(
  g: Gift,
  planName: string,
  buyerEmail?: string | null,
) {
  const key = process.env.RESEND_API_KEY;
  if (!key) return false;
  const link = `${SITE.url}/redeem?code=${g.code}`;
  const length = g.months === 12 ? "a year" : "a month";
  const html = `<!doctype html><html><body style="margin:0;background:#05080d;font-family:Arial,Helvetica,sans-serif;color:#e8eef3">
<table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="padding:28px 12px"><tr><td align="center">
<table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="max-width:520px;border:1px solid #2a3a44;border-radius:22px;background:#0b1218;padding:28px">
<tr><td style="font-size:11px;letter-spacing:.3em;text-transform:uppercase;color:#7fd3ff;font-weight:bold">StormSync Weather · A gift for you</td></tr>
<tr><td style="padding-top:14px;font-size:28px;font-weight:bold;line-height:1.15">${esc(g.toName || "Hi there")}, you've got ${length} of ${esc(planName)}</td></tr>
<tr><td style="padding-top:12px;font-size:15px;line-height:1.6;color:#a8b6c0">From ${esc(g.fromName || "a friend")}${g.message ? `:<br><span style="color:#e8eef3">&ldquo;${esc(g.message)}&rdquo;</span>` : "."}</td></tr>
<tr><td style="padding-top:20px"><div style="border:1px dashed #7fd3ff;border-radius:14px;padding:14px;text-align:center;font-size:22px;letter-spacing:.12em;font-weight:bold;color:#7fd3ff">${g.code}</div></td></tr>
<tr><td style="padding-top:18px" align="center"><a href="${link}" style="display:inline-block;padding:14px 26px;border:1px solid #7fd3ff;border-radius:14px;color:#7fd3ff;text-decoration:none;font-weight:bold">Open my gift</a></td></tr>
<tr><td style="padding-top:18px;font-size:12px;color:#7a8a95">Live radar, outlooks, warnings and storm tools. No card needed to start; the gift runs ${length}, then the plan stops unless you choose to keep it.</td></tr>
</table></td></tr></table></body></html>`;
  const text = `${g.toName || "Hi there"}, you've got ${length} of ${planName} on StormSync Weather from ${g.fromName || "a friend"}.${g.message ? `\n\n"${g.message}"` : ""}\n\nYour code: ${g.code}\nOpen it: ${link}`;
  const res = await fetch("https://api.resend.com/emails", {
    method: "POST",
    headers: {
      Authorization: `Bearer ${key}`,
      "Content-Type": "application/json",
      "Idempotency-Key": `gift-${g.code}`,
    },
    body: JSON.stringify({
      from: `StormSync Weather <billing@send.sswx.space>`,
      to: g.to,
      ...(buyerEmail ? { bcc: buyerEmail } : {}),
      reply_to: OWNER_EMAIL,
      subject: `${g.fromName || "Someone"} sent you ${length} of StormSync ${planName}`,
      html,
      text,
    }),
    signal: AbortSignal.timeout(10_000),
  }).catch(() => null);
  return Boolean(res?.ok);
}
