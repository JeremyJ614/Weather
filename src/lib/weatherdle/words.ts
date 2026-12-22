/**
 * Weatherdle's own word list: the fallback when Gemini can't answer, and the guard on what
 * it suggests (`checkWord`). Every word is weather or severe weather, 3 to 14 letters.
 */
export type WordPick = {
  word: string;
  /** The free hint every game starts with: a few words that only say what kind of thing it is. */
  brief: string;
  /** The better hint, one full sentence, which costs a quarter of a solve. */
  hint: string;
};

export const WORDS: WordPick[] = [
  {
    word: "TORNADO",
    brief: "Something that spins",
    hint: "A violently rotating column of air touching the ground.",
  },
  {
    word: "SUPERCELL",
    brief: "A kind of thunderstorm",
    hint: "A thunderstorm with a deep, rotating updraft.",
  },
  {
    word: "DERECHO",
    brief: "A kind of windstorm",
    hint: "A long-lived, widespread windstorm from a line of storms.",
  },
  {
    word: "HAIL",
    brief: "It can dent a car",
    hint: "Balls of ice that grow inside strong updrafts.",
  },
  {
    word: "MESOCYCLONE",
    brief: "Hidden inside a storm",
    hint: "The rotating updraft at the heart of a supercell.",
  },
  {
    word: "WALLCLOUD",
    brief: "A cloud chasers look for",
    hint: "A lowering under a storm's rain-free base where tornadoes may form.",
  },
  {
    word: "SHELFCLOUD",
    brief: "A cloud out ahead of a storm",
    hint: "A wedge-shaped cloud on the leading edge of a gust front.",
  },
  {
    word: "DOWNBURST",
    brief: "A kind of damaging wind",
    hint: "A sudden, strong blast of air rushing down out of a storm.",
  },
  {
    word: "MICROBURST",
    brief: "A wind that pilots fear",
    hint: "A small, intense blast of sinking air, under 2.5 miles across.",
  },
  {
    word: "LIGHTNING",
    brief: "You see it before you hear it",
    hint: "An electrical discharge inside or below a storm.",
  },
  {
    word: "THUNDER",
    brief: "You hear it, never see it",
    hint: "The sound of air heated explosively by a flash.",
  },
  {
    word: "HURRICANE",
    brief: "It gets a name and a season",
    hint: "A tropical cyclone with winds of at least 74 mph in the Atlantic.",
  },
  {
    word: "TYPHOON",
    brief: "An ocean storm, far from here",
    hint: "The western Pacific's name for the strongest tropical cyclones.",
  },
  {
    word: "CYCLONE",
    brief: "A storm that turns",
    hint: "Any large system of winds turning around low pressure.",
  },
  {
    word: "BLIZZARD",
    brief: "A winter storm",
    hint: "Blowing snow, strong wind and visibility under a quarter mile for hours.",
  },
  {
    word: "SQUALL",
    brief: "A burst of wind",
    hint: "A sudden, sharp jump in wind speed that lasts a minute or more.",
  },
  {
    word: "GUSTNADO",
    brief: "A small, short-lived spinner",
    hint: "A brief, shallow whirl along a gust front, not tied to the storm's updraft.",
  },
  {
    word: "LANDSPOUT",
    brief: "A kind of tornado",
    hint: "A tornado that grows from the ground up under a building cloud, not a supercell.",
  },
  {
    word: "WATERSPOUT",
    brief: "It spins, but not over land",
    hint: "A rotating column of air over water.",
  },
  {
    word: "FUNNEL",
    brief: "A shape in the sky",
    hint: "A rotating cloud extending from the base that hasn't reached the ground.",
  },
  {
    word: "UPDRAFT",
    brief: "A part of a storm",
    hint: "Rising air that feeds a storm.",
  },
  {
    word: "DOWNDRAFT",
    brief: "A part of a storm",
    hint: "Sinking, rain-cooled air in a storm.",
  },
  {
    word: "ANVIL",
    brief: "A storm part named for a tool",
    hint: "The flat, spreading top of a mature thunderstorm.",
  },
  {
    word: "MAMMATUS",
    brief: "An odd-looking cloud",
    hint: "Pouch-like clouds hanging under a storm's flat top.",
  },
  {
    word: "CUMULONIMBUS",
    brief: "The king of clouds",
    hint: "The towering cloud that makes thunder.",
  },
  {
    word: "CUMULUS",
    brief: "The cloud every kid draws",
    hint: "A puffy fair-weather cloud with a flat base.",
  },
  {
    word: "STRATUS",
    brief: "A dull, gray cloud",
    hint: "A flat, gray, featureless layer of low cloud.",
  },
  {
    word: "CIRRUS",
    brief: "A very high cloud",
    hint: "Thin, wispy ice clouds high in the sky.",
  },
  {
    word: "NIMBOSTRATUS",
    brief: "A rainy-day cloud",
    hint: "A thick, dark layer of cloud bringing steady rain.",
  },
  {
    word: "ALTOCUMULUS",
    brief: "A middle-height cloud",
    hint: "Mid-level clouds in rows or patches, often called a mackerel sky.",
  },
  {
    word: "SHEAR",
    brief: "Storms need it to spin",
    hint: "Wind changing speed or direction with height.",
  },
  {
    word: "HELICITY",
    brief: "A number chasers check",
    hint: "How much the wind twists with height, fuel for rotating storms.",
  },
  {
    word: "INSTABILITY",
    brief: "Think of it as storm fuel",
    hint: "When a lifted parcel of air keeps rising on its own.",
  },
  {
    word: "INVERSION",
    brief: "An upside-down layer of air",
    hint: "A layer where temperature rises with height.",
  },
  {
    word: "CAPPING",
    brief: "It can stop storms",
    hint: "A warm layer aloft that holds storms down until it breaks.",
  },
  {
    word: "DRYLINE",
    brief: "A line on the Plains",
    hint: "The boundary between moist Gulf air and dry desert air on the Plains.",
  },
  {
    word: "OUTFLOW",
    brief: "What a storm breathes out",
    hint: "Cool air spreading out along the ground from a storm.",
  },
  {
    word: "BOUNDARY",
    brief: "A line on the map",
    hint: "Any line where two air masses meet; storms love to form on one.",
  },
  {
    word: "FRONT",
    brief: "A line on the weather map",
    hint: "The leading edge of a different air mass.",
  },
  {
    word: "OCCLUSION",
    brief: "How a low grows old",
    hint: "When a cold front catches up with a warm front.",
  },
  {
    word: "JETSTREAM",
    brief: "Planes ride it east",
    hint: "A river of fast wind high in the atmosphere.",
  },
  {
    word: "TROUGH",
    brief: "A shape on the upper-air map",
    hint: "A dip in the flow aloft that often brings storms.",
  },
  {
    word: "RIDGE",
    brief: "A shape on the upper-air map",
    hint: "A bulge of high pressure aloft that brings fair, warm weather.",
  },
  {
    word: "BAROMETER",
    brief: "An old weather instrument",
    hint: "The instrument that measures air pressure.",
  },
  {
    word: "PRESSURE",
    brief: "Your ears can feel it change",
    hint: "The weight of the air above you.",
  },
  {
    word: "HUMIDITY",
    brief: "It makes summer feel sticky",
    hint: "How much water vapor the air holds.",
  },
  {
    word: "DEWPOINT",
    brief: "A kind of temperature",
    hint: "The temperature air must cool to before it's saturated.",
  },
  {
    word: "MONSOON",
    brief: "A season in some places",
    hint: "A seasonal wind shift that brings a rainy season.",
  },
  {
    word: "DROUGHT",
    brief: "Slow, quiet and costly",
    hint: "A long stretch with far too little rain.",
  },
  {
    word: "FLOOD",
    brief: "Too much of a good thing",
    hint: "Water rising over normally dry land.",
  },
  {
    word: "FLASHFLOOD",
    brief: "Turn around, don't drown",
    hint: "Water rising fast, within hours of heavy rain.",
  },
  {
    word: "DELUGE",
    brief: "A whole lot of rain",
    hint: "A sudden, overwhelming downpour.",
  },
  {
    word: "DOWNPOUR",
    brief: "A whole lot of rain",
    hint: "Very heavy rain falling all at once.",
  },
  {
    word: "DRIZZLE",
    brief: "Barely needs an umbrella",
    hint: "Very small raindrops falling close together.",
  },
  {
    word: "SLEET",
    brief: "Winter weather that bounces",
    hint: "Raindrops that freeze into ice pellets before landing.",
  },
  {
    word: "GRAUPEL",
    brief: "It falls in cold weather",
    hint: "Soft, snowy pellets of rimed ice.",
  },
  {
    word: "FREEZINGRAIN",
    brief: "It turns roads to glass",
    hint: "Rain that freezes on contact with cold surfaces.",
  },
  {
    word: "SNOWSQUALL",
    brief: "Winter's surprise attack",
    hint: "A short, intense burst of snow and wind that drops visibility to nothing.",
  },
  {
    word: "WHITEOUT",
    brief: "Winter drivers dread it",
    hint: "When blowing snow erases the horizon.",
  },
  {
    word: "NOREASTER",
    brief: "An East Coast storm",
    hint: "A coastal storm whose strongest winds blow in from that direction.",
  },
  {
    word: "SNOWFALL",
    brief: "Measured with a ruler",
    hint: "How much snow comes down over a period.",
  },
  {
    word: "FROST",
    brief: "Found on a cold morning",
    hint: "Ice crystals that form on surfaces on a clear, cold night.",
  },
  {
    word: "RIME",
    brief: "A kind of ice",
    hint: "Feathery ice from supercooled fog freezing on contact.",
  },
  {
    word: "FOG",
    brief: "Drivers slow down for it",
    hint: "A cloud at ground level.",
  },
  {
    word: "HAZE",
    brief: "It hides the mountains",
    hint: "Fine particles that soften the view.",
  },
  {
    word: "SMOKE",
    brief: "It can ride in on the wind",
    hint: "What wildfires send downwind for hundreds of miles.",
  },
  {
    word: "WILDFIRE",
    brief: "Dry, windy days feed it",
    hint: "An uncontrolled fire in brush, grass or forest.",
  },
  {
    word: "PYROCUMULUS",
    brief: "A cloud with a strange parent",
    hint: "A cloud built by the heat of a fire.",
  },
  {
    word: "HEATWAVE",
    brief: "A summer hazard",
    hint: "A stretch of dangerously hot days.",
  },
  {
    word: "HEATBURST",
    brief: "A strange thing at night",
    hint: "A rare, sudden rush of hot, dry wind from a collapsing storm at night.",
  },
  {
    word: "WINDCHILL",
    brief: "A winter number",
    hint: "How cold the wind makes it feel on skin.",
  },
  {
    word: "HEATINDEX",
    brief: "A summer number",
    hint: "How hot it feels when humidity is added to the temperature.",
  },
  {
    word: "RAINBOW",
    brief: "Look away from the sun",
    hint: "Sunlight split into colors by raindrops.",
  },
  {
    word: "HALO",
    brief: "Look up at the moon",
    hint: "A ring around the sun or moon from ice crystals.",
  },
  {
    word: "SUNDOG",
    brief: "A trick of ice and light",
    hint: "A bright spot beside the sun from plate-shaped ice crystals.",
  },
  {
    word: "AURORA",
    brief: "A show for the far north",
    hint: "Curtains of light from the solar wind meeting the upper air.",
  },
  {
    word: "VIRGA",
    brief: "It never quite arrives",
    hint: "Rain that evaporates before reaching the ground.",
  },
  {
    word: "HABOOB",
    brief: "A desert monster",
    hint: "A wall of dust pushed ahead of a storm's outflow.",
  },
  {
    word: "DUSTSTORM",
    brief: "Pull aside, stay alive",
    hint: "Strong wind lifting soil and dust into a thick cloud.",
  },
  {
    word: "CHINOOK",
    brief: "A wind with its own name",
    hint: "A warm, dry wind racing down the lee of the Rockies.",
  },
  {
    word: "SANTAANA",
    brief: "A wind with its own name",
    hint: "Hot, dry offshore winds of Southern California.",
  },
  {
    word: "GALE",
    brief: "Sailors get warned about it",
    hint: "A strong wind of 39 to 54 mph.",
  },
  {
    word: "STORMSURGE",
    brief: "A hurricane's deadliest weapon",
    hint: "Ocean water pushed ashore by a hurricane's winds.",
  },
  {
    word: "EYEWALL",
    brief: "Part of a hurricane",
    hint: "The ring of fiercest winds around a hurricane's center.",
  },
  {
    word: "RAINBAND",
    brief: "Part of a hurricane",
    hint: "A curved line of showers spiraling into a tropical storm.",
  },
  {
    word: "RADAR",
    brief: "A forecaster's tool",
    hint: "Sends out pulses and listens for what bounces back from rain.",
  },
  {
    word: "DOPPLER",
    brief: "Named for a scientist",
    hint: "The shift that lets radar measure motion toward or away.",
  },
  {
    word: "HOOKECHO",
    brief: "A shape on radar",
    hint: "The radar curl that marks a rotating storm.",
  },
  {
    word: "COUPLET",
    brief: "A pair on radar",
    hint: "Side-by-side inbound and outbound winds on velocity radar.",
  },
  {
    word: "DEBRISBALL",
    brief: "Bad news on radar",
    hint: "A radar signature of things lofted by a tornado.",
  },
  {
    word: "BOWECHO",
    brief: "A shape on radar",
    hint: "A curved line of storms on radar known for damaging winds.",
  },
  {
    word: "SQUALLLINE",
    brief: "Many storms, one name",
    hint: "A long line of thunderstorms marching together.",
  },
  {
    word: "WATCH",
    brief: "An alert you may get",
    hint: "Conditions are favorable; be ready.",
  },
  {
    word: "WARNING",
    brief: "An alert you may get",
    hint: "It's happening or about to: act now.",
  },
  {
    word: "OUTLOOK",
    brief: "Issued days before storms",
    hint: "The Storm Prediction Center's forecast of risk days ahead.",
  },
  {
    word: "SOUNDING",
    brief: "It starts with a balloon",
    hint: "A balloon's profile of the atmosphere from the ground up.",
  },
  {
    word: "HODOGRAPH",
    brief: "A chart chasers read",
    hint: "A plot of how wind changes with height.",
  },
  {
    word: "SKEWT",
    brief: "A chart chasers read",
    hint: "The slanted chart meteorologists read soundings on.",
  },
  {
    word: "FORECAST",
    brief: "You check it every morning",
    hint: "A prediction of the weather to come.",
  },
  {
    word: "CLIMATE",
    brief: "Bigger than today's weather",
    hint: "The long-term average of weather.",
  },
  {
    word: "ELNINO",
    brief: "It starts in the Pacific",
    hint: "Warm water in the eastern Pacific that shifts weather worldwide.",
  },
  {
    word: "LANINA",
    brief: "It starts in the Pacific",
    hint: "Cool water in the eastern Pacific, El Niño's opposite.",
  },
  {
    word: "ISOBAR",
    brief: "A line on the weather map",
    hint: "A line joining places of equal pressure.",
  },
  {
    word: "CONVECTION",
    brief: "One way heat moves",
    hint: "Warm air rising and carrying heat upward.",
  },
  {
    word: "CONDENSATION",
    brief: "A cold glass shows it",
    hint: "Vapor turning into liquid droplets.",
  },
  {
    word: "EVAPORATION",
    brief: "How puddles disappear",
    hint: "Liquid water turning into vapor.",
  },
  {
    word: "PRECIPITATION",
    brief: "A forecaster's big word",
    hint: "Any water falling from the sky.",
  },
  {
    word: "OVERSHOOT",
    brief: "Seen on top of strong storms",
    hint: "A dome punching above a storm's flat top: a sign of a strong updraft.",
  },
  {
    word: "INFLOW",
    brief: "What a storm breathes in",
    hint: "Warm, moist air streaming into a storm.",
  },
  {
    word: "REARFLANK",
    brief: "One side of a storm",
    hint: "The side of a supercell where a drying downdraft wraps around.",
  },
  {
    word: "WEDGE",
    brief: "A tornado shape",
    hint: "A tornado wider than it is tall.",
  },
  {
    word: "ROPE",
    brief: "A tornado shape",
    hint: "A thin, twisting tornado, often in its last stage.",
  },
  {
    word: "MULTIVORTEX",
    brief: "A kind of tornado",
    hint: "A tornado with several smaller whirls inside it.",
  },
  {
    word: "CHASER",
    brief: "A person, not a storm",
    hint: "Someone who drives toward storms to see them.",
  },
  {
    word: "SPOTTER",
    brief: "A person, not a storm",
    hint: "A trained volunteer who reports storms to the Weather Service.",
  },
  {
    word: "SHELTER",
    brief: "A place to know ahead of time",
    hint: "Where to go when a tornado warning is issued.",
  },
  {
    word: "SIREN",
    brief: "Loud, and tested often",
    hint: "The outdoor horn sounded in a warning.",
  },
  {
    word: "THUNDERSNOW",
    brief: "A rare winter surprise",
    hint: "Snowfall with thunder and lightning.",
  },
  {
    word: "ICESTORM",
    brief: "A winter storm",
    hint: "A storm that glazes everything in a heavy coat of ice.",
  },
  {
    word: "COLDWAVE",
    brief: "A winter hazard",
    hint: "A sudden, deep drop into bitter cold.",
  },
  {
    word: "POLARVORTEX",
    brief: "It lives over the Arctic",
    hint: "The big pool of cold air circling the pole.",
  },
  {
    word: "SUBTROPICAL",
    brief: "A half-and-half storm",
    hint: "A storm with traits of both tropical and mid-latitude systems.",
  },
];

const clean = (v: unknown, max: number) =>
  String(v ?? "")
    .replace(/\s+/g, " ")
    .trim()
    .slice(0, max);
/** Whether a hint names the word, even split across a space. */
const names = (hint: string, word: string) =>
  hint
    .toUpperCase()
    .replace(/[^A-Z]/g, "")
    .includes(word);

/** A free hint for a word that came without one, from what its full hint is about. */
export function briefFor(word: string, hint: string): string {
  const mine = WORDS.find((w) => w.word === word)?.brief;
  if (mine) return mine;
  const kinds: [RegExp, string][] = [
    [
      /radar|instrument|measur|scale|chart|satellite/i,
      "A forecaster's tool or term",
    ],
    [/snow|ice|icy|freez|frost|cold|winter/i, "Something for a cold day"],
    [/hurricane|tropical|ocean|sea|coast/i, "Something from the ocean"],
    [/cloud/i, "Something up in the clouds"],
    [/tornado|storm|thunder|supercell|hail/i, "Something to do with storms"],
    [/rain|flood|water|moist|humid/i, "Something to do with water"],
    [/wind|gust|breeze|blow/i, "Something to do with wind"],
    [/heat|hot|warm|sun|dry/i, "Something for a warm day"],
  ];
  return (
    kinds.find(([re]) => re.test(hint))?.[1] ?? "A word forecasters know well"
  );
}

/**
 * A word Weatherdle can use: letters only, 3 to 14, with two hints that don't give it away. A
 * missing (or telling) free hint is written from the word's subject instead.
 */
export function checkWord(
  raw: unknown,
  hint: unknown,
  brief?: unknown,
): WordPick | null {
  const word = String(raw ?? "")
    .toUpperCase()
    .replace(/[^A-Z]/g, "");
  const h = clean(hint, 150);
  if (word.length < 3 || word.length > 14 || h.length < 4) return null;
  if (names(h, word)) return null;
  const b = clean(brief, 44);
  return {
    word,
    brief: b.length >= 4 && !names(b, word) ? b : briefFor(word, h),
    hint: h,
  };
}

/**
 * Both hints travel in the word's one stored text, the free one on a line of its own (a hint
 * never holds a line break). A text from before free hints has only the full one.
 */
export const joinHints = (p: Pick<WordPick, "brief" | "hint">) =>
  `${p.brief}\n${p.hint}`;
export function splitHints(text: string, word = ""): Omit<WordPick, "word"> {
  const at = text.indexOf("\n");
  return at < 0
    ? { brief: briefFor(word, text), hint: text }
    : { brief: text.slice(0, at), hint: text.slice(at + 1) };
}
