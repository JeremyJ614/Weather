/**
 * Runs a load twice, then gives up with a message that says what did not load and why.
 * Used where a silent empty answer would be worse than an error (A4): the Outlook's SPC layers.
 */
export async function retrying<T>(
  load: () => Promise<T>,
  what: string,
  waitMs = 1200,
): Promise<T> {
  let why = "no answer";
  for (let i = 0; i < 2; i++) {
    try {
      return await load();
    } catch (e) {
      why = e instanceof Error ? e.message : why;
      if (i === 0) await new Promise((r) => setTimeout(r, waitMs));
    }
  }
  throw new Error(`${what} did not load (${why}), so no plan was made`);
}
