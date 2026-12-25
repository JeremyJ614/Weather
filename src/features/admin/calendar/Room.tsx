"use client";

import dynamic from "next/dynamic";
import { Wait } from "@/components/ui/Wait";

/** Days and times are this phone's own, so the calendar is drawn on the phone only. */
export const CalendarRoom = dynamic(
  () => import("./Calendar").then((m) => m.Calendar),
  { ssr: false, loading: () => <Wait h={560} /> },
);
