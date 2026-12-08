"use server";

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { requireAdmin } from "@/lib/auth/admin-guard";
import {
  debriefDay,
  gradeDue,
  gradeOne,
  seasonNote,
  writeNotes,
} from "@/lib/chase/gradeRun";

const DAY = /^\d{4}-\d{2}-\d{2}$/;
const BASE = "/admin/chase-grades";

/** Runs a step, then returns to the page with a one-line note of what happened. */
async function run(fd: FormData, what: string, step: () => Promise<string>) {
  const { supabase } = await requireAdmin("chase-grades");
  const back = String(fd.get("back") ?? "");
  const q = back.startsWith("?") && back.length < 80 ? back : "";
  let note: string;
  try {
    note = await step();
    await supabase.rpc("log_admin", {
      p_action: what,
      p_target: "chase-grades",
      p_detail: { note },
    });
  } catch (e) {
    note = e instanceof Error ? e.message : "That didn't work";
  }
  revalidatePath(BASE);
  const u = new URLSearchParams(q.slice(1));
  u.set("note", note.slice(0, 160));
  redirect(`${BASE}?${u.toString()}`);
}

/** Grades every day that is due (a few dozen seconds of work), then Gemini's notes. */
export async function gradeNow(fd: FormData) {
  await run(fd, "chase_grade_due", async () => {
    const r = await gradeDue(35_000);
    const n = await writeNotes().catch(() => []);
    return r.done.length || r.failed.length
      ? `Graded ${r.done.length} day${r.done.length === 1 ? "" : "s"}${r.failed.length ? `, ${r.failed.length} failed (${r.failed[0].error})` : ""}${r.left ? `, ${r.left} left: press again` : ""}${n.length ? `. ${n.join("; ")}` : ""}.`
      : "Everything due is already graded.";
  });
}

/** Grades one day again from the report feed (for example after the reports settled). */
export async function regrade(fd: FormData) {
  const day = String(fd.get("day") ?? "");
  if (!DAY.test(day)) return;
  await run(fd, "chase_regrade", async () => {
    const g = await gradeOne(day);
    return `${day} graded again: ${g.letter} (${g.grade}).`;
  });
}

/** Asks Gemini to review one graded day from its numbers. */
export async function reviewDay(fd: FormData) {
  const day = String(fd.get("day") ?? "");
  if (!DAY.test(day)) return;
  await run(fd, "chase_review_day", async () => {
    const d = await debriefDay(day);
    return `Gemini's note for ${day} is written (${d.by}).`;
  });
}

/** Asks Gemini for a fresh season report. */
export async function reviewSeason(fd: FormData) {
  await run(fd, "chase_review_season", async () => {
    const n = await seasonNote();
    return `Season report written (${n.by}).`;
  });
}
