/** NWS hail size comparisons, in inches across. */
export const HAIL = [
  { name: "Pea", inches: 0.25 },
  { name: "Penny", inches: 0.75 },
  { name: "Quarter", inches: 1 },
  { name: "Golf ball", inches: 1.75 },
  { name: "Tennis ball", inches: 2.5 },
  { name: "Baseball", inches: 2.75 },
  { name: "Softball", inches: 4.5 },
] as const;

/** The nearest NWS comparison for a reported size. */
export function hailName(inches: number): string {
  let best: (typeof HAIL)[number] = HAIL[0];
  for (const h of HAIL)
    if (Math.abs(h.inches - inches) < Math.abs(best.inches - inches)) best = h;
  return best.name;
}

/** Diameter of the drawn stone in px: true relative size, so a softball is eighteen peas wide. */
export const stonePx = (inches: number) => Math.round(5 + inches * 6.2);

/** What a size means, in the NWS's own terms: severe starts at one inch. */
export function hailSay(name: string, inches: number): string {
  if (inches >= 2)
    return `${name} hail (${inches} in): significant severe. It can break windshields and damage roofs.`;
  if (inches >= 1)
    return `${name} hail (${inches} in): this is the NWS severe threshold. Cars and crops are at risk.`;
  return `${name} hail (${inches} in): below the severe threshold of 1 inch.`;
}
