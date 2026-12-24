/**
 * How long an answer is kept when saving its data already refreshes it by tag (upgrade 8.4, owner's
 * pick zzw5:10). The tag does the work, at once; this week is only the safety net for a change made
 * outside the app. It was a day, which rebuilt every page every day for nothing.
 */
export const TAGGED = 604800;
