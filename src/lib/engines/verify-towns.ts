/** The 25 towns the forecast engines are scored in: each has an airport weather station (ASOS). */
export const VERIFY_TOWNS = [
  ["SEA", "Seattle", "WA", 47.449, -122.309],
  ["PDX", "Portland", "OR", 45.589, -122.597],
  ["SFO", "San Francisco", "CA", 37.619, -122.375],
  ["LAX", "Los Angeles", "CA", 33.938, -118.389],
  ["PHX", "Phoenix", "AZ", 33.428, -112.004],
  ["LAS", "Las Vegas", "NV", 36.072, -115.163],
  ["SLC", "Salt Lake City", "UT", 40.778, -111.969],
  ["DEN", "Denver", "CO", 39.847, -104.656],
  ["ABQ", "Albuquerque", "NM", 35.042, -106.616],
  ["DFW", "Dallas–Fort Worth", "TX", 32.898, -97.019],
  ["IAH", "Houston", "TX", 29.984, -95.341],
  ["OKC", "Oklahoma City", "OK", 35.389, -97.601],
  ["MCI", "Kansas City", "MO", 39.297, -94.731],
  ["MSP", "Minneapolis", "MN", 44.883, -93.229],
  ["ORD", "Chicago", "IL", 41.96, -87.932],
  ["STL", "St. Louis", "MO", 38.748, -90.37],
  ["BNA", "Nashville", "TN", 36.119, -86.689],
  ["ATL", "Atlanta", "GA", 33.63, -84.442],
  ["MIA", "Miami", "FL", 25.788, -80.317],
  ["CLT", "Charlotte", "NC", 35.214, -80.943],
  ["IAD", "Washington", "VA", 38.948, -77.46],
  ["LGA", "New York", "NY", 40.779, -73.88],
  ["BOS", "Boston", "MA", 42.361, -71.01],
  ["DTW", "Detroit", "MI", 42.231, -83.331],
  ["OMA", "Omaha", "NE", 41.303, -95.894],
].map(([id, name, st, lat, lon]) => ({
  id: id as string,
  name: name as string,
  st: st as string,
  lat: lat as number,
  lon: lon as number,
}));
export type Town = (typeof VERIFY_TOWNS)[number];

export const ENGINES = [
  { id: "pirate", label: "Pirate Weather" },
  { id: "openmeteo", label: "Open-Meteo" },
  { id: "nws", label: "National Weather Service" },
] as const;
export type EngineId = (typeof ENGINES)[number]["id"];
