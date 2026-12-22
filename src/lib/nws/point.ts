import { inWarnedArea, type Geometry } from "./area";

/** The alerts in effect at one place, in short form (the offline page's saved copy). */
export type PointAlert = {
  id: string;
  event: string;
  headline: string;
  severity: string;
  expires: string | null;
};

const SEV: Record<string, number> = {
  Extreme: 0,
  Severe: 1,
  Moderate: 2,
  Minor: 3,
};

type Feature = {
  geometry: Geometry | { type: string } | null;
  properties: {
    id: string;
    event: string;
    headline?: string | null;
    severity?: string;
    messageType?: string;
    expires?: string;
    ends?: string | null;
  };
};

/**
 * What NWS says is in effect at one point. Its answer carries the alerts whole, so nothing else
 * has to be read, and NWS lets browsers ask it directly.
 */
export const pointUrl = (lat: number, lon: number) =>
  `https://api.weather.gov/alerts/active?point=${lat.toFixed(4)},${lon.toFixed(4)}&status=actual&message_type=alert,update`;

/**
 * Storm based warnings count only when the place is in the polygon (W5-20); zone based alerts
 * count when NWS says the place is in the zone. Most serious first, eight at most.
 */
export function pointAlerts(
  features: Feature[],
  lat: number,
  lon: number,
): PointAlert[] {
  const seen = new Set<string>();
  return features
    .filter((f) => {
      const id = f.properties.id;
      if (!id || seen.has(id) || f.properties.messageType === "Cancel")
        return false;
      seen.add(id);
      const g = f.geometry;
      return !g || !(g.type === "Polygon" || g.type === "MultiPolygon")
        ? true
        : inWarnedArea(g as Geometry, lon, lat);
    })
    .sort(
      (a, b) =>
        (SEV[a.properties.severity ?? ""] ?? 4) -
        (SEV[b.properties.severity ?? ""] ?? 4),
    )
    .slice(0, 8)
    .map(({ properties: p }) => ({
      id: p.id,
      event: p.event,
      headline: (p.headline ?? p.event).slice(0, 200),
      severity: p.severity ?? "Unknown",
      expires: p.ends ?? p.expires ?? null,
    }));
}
