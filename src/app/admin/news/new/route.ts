import { randomUUID } from "node:crypto";
import { redirect } from "next/navigation";

/** A new post for a day picked on the post calendar: opens the editor with that time set. */
export function GET(request: Request) {
  const at = new URL(request.url).searchParams.get("at") ?? "";
  redirect(
    `/admin/news/${randomUUID()}${/^\d{4}-\d\d-\d\dT\d\d:\d\d$/.test(at) ? `?at=${at}` : ""}`,
  );
}
