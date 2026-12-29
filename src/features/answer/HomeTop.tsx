"use client";

import dynamic from "next/dynamic";
import { useSyncExternalStore } from "react";
import { Wait } from "@/components/ui/Wait";
import { useViewer } from "@/features/account/useViewer";
import { useDesign } from "@/features/designs/Designs";

const BigAnswer = dynamic(() => import("./BigAnswer"), {
  ssr: false,
  loading: () => <Wait as="hero" h={340} label="Reading your sky" />,
});
const never = () => () => {};
const asked = () =>
  new URLSearchParams(location.search).get("home") === "answer";

/**
 * The bolder home (zzw11:22, "I would need to see an example before agreeing"). Off until the
 * owner says yes; an admin can look at it with their own weather at /?home=answer.
 */
export function HomeTop({ words }: { words: number }) {
  const on = useDesign("home-top") === "answer";
  const looking = useSyncExternalStore(never, asked, () => false);
  return on || looking ? <Shown preview={!on} words={words} /> : null;
}
function Shown({ preview, words }: { preview: boolean; words: number }) {
  const { isAdmin } = useViewer();
  return !preview || isAdmin || process.env.NODE_ENV === "development" ? (
    <BigAnswer preview={preview} words={words} />
  ) : null;
}
