"use client";

import { Wait } from "@/components/ui/Wait";
import dynamic from "next/dynamic";

// Outlook tabs load their code the first time they open, keeping the dashboard's startup light.
const loading = () => <Wait as="list" h={332} />;
export const WpcPanel = dynamic(
  () => import("./WpcPanel").then((m) => m.WpcPanel),
  { ssr: false, loading },
);
export const CpcPanel = dynamic(
  () => import("./CpcPanel").then((m) => m.CpcPanel),
  { ssr: false, loading },
);
export const FallPanel = dynamic(
  () => import("./FallPanel").then((m) => m.FallPanel),
  { ssr: false, loading },
);
