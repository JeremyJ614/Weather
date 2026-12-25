"use client";

import dynamic from "next/dynamic";
import { useSyncExternalStore } from "react";
import { Wait } from "@/components/ui/Wait";
import { useViewer } from "@/features/account/useViewer";
import { useDesign } from "@/features/designs/Designs";

const BigAnswer = dynamic(() => import("./BigAnswer"), {
  ssr: false,
  loading: () => <Wait as="hero" h={640} label="Reading your sky" />,
});
const never = () => () => {};
const asked = () =>
  new URLSearchParams(location.search).get("home") === "answer";

/**
 * The bolder home (zzw11:22, "I would need to see an example before agreeing"). Off until the
 * owner says yes; an admin can look at it with their own weather at /?home=answer.
 */
export function HomeTop() {
  const on = useDesign("home-top") === "answer";
  const looking = useSyncExternalStore(never, asked, () => false);
  return on || looking ? <Shown preview={!on} /> : null;
}
function Shown({ preview }: { preview: boolean }) {
  const { isAdmin } = useViewer();
  return !preview || isAdmin || process.env.NODE_ENV === "development" ? (
    <BigAnswer preview={preview} />
  ) : null;
}
