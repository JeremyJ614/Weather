"use client";

import dynamic from "next/dynamic";
import { Wait } from "@/components/ui/Wait";

/** The studio (maps, boards, data) comes after the page itself is up. */
export const Room = dynamic(
  () => import("@/features/newsroom/Newsroom").then((m) => m.Newsroom),
  {
    ssr: false,
    loading: () => <Wait as="map" h={330} say="Opening the studio" />,
  },
);
