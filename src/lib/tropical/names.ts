/**
 * The storm names of each season (NOAA's National Hurricane Center, "Tropical Cyclone Names"). The
 * six lists go round every six years, so a past season's list is the one six years on. A name used
 * that season and missing from the later list was retired: another took its place.
 */
const LISTS: Record<"al" | "ep", string[]> = {
  al: [
    "Arthur Bertha Cristobal Dolly Edouard Fay Gonzalo Hanna Isaias Josephine Kyle Leah Marco Nana Omar Paulette Rene Sally Teddy Vicky Wilfred",
    "Ana Bill Claudette Danny Elsa Fred Grace Henri Imani Julian Kate Larry Mindy Nicholas Odette Peter Rose Sam Teresa Victor Wanda",
    "Alex Bonnie Colin Danielle Earl Farrah Gaston Hermine Idris Julia Karl Lisa Martin Nicole Owen Paula Richard Shary Tobias Virginie Walter",
    "Arlene Bret Cindy Don Emily Franklin Gert Harold Idalia Jose Katia Lee Margot Nigel Ophelia Philippe Rina Sean Tammy Vince Whitney",
    "Alberto Brianna Chris Debby Ernesto Francine Gordon Holly Isaac Joyce Kirk Leslie Miguel Nadine Oscar Patty Rafael Sara Tony Valerie William",
    "Andrea Barry Chantal Dexter Erin Fernand Gabrielle Humberto Imelda Jerry Karen Lorenzo Molly Nestor Olga Pablo Rebekah Sebastien Tanya Van Wendy",
  ],
  ep: [
    "Amanda Boris Cristina Douglas Elida Fausto Genevieve Hernan Iselle Julio Karina Lowell Marie Norbert Odalys Polo Rachel Simon Trudy Vance Winnie Xavier Yolanda Zeke",
    "Andres Blanca Carlos Dolores Enrique Felicia Guillermo Hilda Ignacio Jimena Kevin Linda Marty Nora Olaf Pamela Rick Sandra Terry Vivian Waldo Xina York Zelda",
    "Agatha Blas Celia Darby Estelle Frank Georgette Howard Ivette Javier Kay Lester Madeline Newton Orlene Paine Roslyn Seymour Tina Virgil Winifred Xavier Yolanda Zeke",
    "Adrian Beatriz Calvin Debora Eugene Fernanda Greg Hilary Irwin Jova Kenneth Lidia Max Norma Otilio Pilar Ramon Selma Todd Veronica Wiley Xina York Zelda",
    "Aletta Bud Carlotta Daniel Emilia Fabio Gilma Hector Ileana Jake Kristy Lane Miriam Norman Olivia Paul Rosa Sergio Tara Vicente Willa Xavier Yolanda Zeke",
    "Alvin Barbara Cosme Dalila Erick Flossie Gil Henriette Ivo Juliette Kiko Lorena Mario Narda Octave Priscilla Raymond Sonia Tico Velma Wallis Xina York Zelda",
  ],
};
/** The first season whose list is known here. */
const FIRST = 2026;

export type NameRow<S> = {
  name: string;
  storm: S | null;
  /** The name that replaced a retired one. */
  next?: string;
};

/** Every name of a season in order, each with its storm once used. */
export function seasonNames<S extends { name: string }>(
  basin: "al" | "ep",
  year: number,
  storms: S[],
): NameRow<S>[] {
  const lists = LISTS[basin];
  const list = lists[(((year - FIRST) % 6) + 6) % 6].split(" ");
  const used = new Map(storms.map((s) => [s.name.toLowerCase(), s]));
  // Only a season already past can have had a name replaced on its list.
  const past = year < FIRST;
  return list.map((name) => {
    const own = used.get(name.toLowerCase());
    if (own) return { name, storm: own };
    const swapped = past
      ? storms.find((s) => s.name[0]?.toUpperCase() === name[0])
      : undefined;
    return swapped
      ? { name: swapped.name, storm: swapped, next: name }
      : { name, storm: null };
  });
}
