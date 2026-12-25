"use client";

import dynamic from "next/dynamic";
import { Wait } from "@/components/ui/Wait";

/** The editor keeps its draft on the phone, so it starts there and not on the server. */
export const Builder = dynamic(
  () => import("./Builder").then((m) => m.Builder),
  {
    ssr: false,
    loading: () => <Wait as="hero" h={480} label="Opening the page" />,
  },
);
