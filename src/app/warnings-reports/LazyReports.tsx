"use client";

import { Wait } from "@/components/ui/Wait";
import dynamic from "next/dynamic";

/** The Storm Reports tab's code loads when the tab opens. */
export const ReportsView = dynamic(
  () => import("./ReportsView").then((m) => m.ReportsView),
  { ssr: false, loading: () => <Wait h={460} /> },
);
