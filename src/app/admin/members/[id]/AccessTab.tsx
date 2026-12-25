"use client";

import dynamic from "next/dynamic";
import { Wait } from "@/components/ui/Wait";

/** What they can open and what they pay: its own tab, so its code comes when the page is up. */
export const Access = dynamic(() => import("./Access").then((m) => m.Access), {
  loading: () => <Wait h={420} />,
});
