import { kept } from "@/lib/http/answer";
import { warningsList } from "@/lib/warnings/feed";

/** GET /api/warnings → every active land alert, most dangerous first (cached a minute). */
export async function GET() {
  try {
    const list = await warningsList();
    // The time it was made isn't news: an unchanged list answers "nothing new".
    return kept(list, 60, 120, { same: list.items });
  } catch {
    return Response.json(
      {
        error:
          "The National Weather Service alert feed isn't answering right now.",
      },
      { status: 502 },
    );
  }
}
