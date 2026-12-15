/**
 * A quiet "did you mean" for the sign up email (W8-12): sign up sends no confirmation, so a
 * mistyped domain would lock someone out. Only the big mail providers and their common slips.
 */
const DOMAINS = [
  "gmail.com",
  "yahoo.com",
  "hotmail.com",
  "outlook.com",
  "icloud.com",
  "aol.com",
  "live.com",
  "msn.com",
  "me.com",
  "comcast.net",
  "att.net",
  "verizon.net",
  "proton.me",
];

/** Levenshtein distance, capped (domains are short). */
function dist(a: string, b: string) {
  const row = Array.from({ length: b.length + 1 }, (_, i) => i);
  for (let i = 1; i <= a.length; i++) {
    let prev = row[0];
    row[0] = i;
    for (let j = 1; j <= b.length; j++) {
      const t = row[j];
      row[j] = Math.min(
        row[j] + 1,
        row[j - 1] + 1,
        prev + (a[i - 1] === b[j - 1] ? 0 : 1),
      );
      prev = t;
    }
  }
  return row[b.length];
}

/** The corrected address when the domain looks like a slip of a big provider, else null. */
export function emailTypo(email: string): string | null {
  const at = email.trim().toLowerCase().lastIndexOf("@");
  if (at < 1) return null;
  const user = email.trim().slice(0, at);
  const dom = email
    .trim()
    .toLowerCase()
    .slice(at + 1);
  if (dom.length < 4 || DOMAINS.includes(dom)) return null;
  // gmail.co, gmail.cm, gmail.con and friends.
  const fixedTld = dom.replace(/\.(co|cm|con|cpm|vom|om|comm|c0m)$/, ".com");
  if (DOMAINS.includes(fixedTld)) return `${user}@${fixedTld}`;
  let best: string | null = null;
  let score = 3;
  for (const d of DOMAINS) {
    const n = dist(dom, d);
    if (n < score) {
      score = n;
      best = d;
    }
  }
  return best && score <= 2 ? `${user}@${best}` : null;
}
