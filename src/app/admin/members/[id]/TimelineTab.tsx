"use client";

import dynamic from "next/dynamic";
import { Wait } from "@/components/ui/Wait";

/** Everything that happened with them: drawn with the page, its code right behind (page weight). */
export const Timeline = dynamic(
  () => import("@/features/admin/member/Timeline").then((m) => m.Timeline),
  { loading: () => <Wait h={420} /> },
);
