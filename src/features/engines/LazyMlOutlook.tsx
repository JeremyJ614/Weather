"use client";

import { Wait } from "@/components/ui/Wait";
import dynamic from "next/dynamic";

/** The SSWX Probability tab's code loads when the tab opens. */
export const MlOutlook = dynamic(
  () => import("./MlOutlook").then((m) => m.MlOutlook),
  {
    ssr: false,
    loading: () => <Wait h={460} />,
  },
);
