"use client";

import { Wait } from "@/components/ui/Wait";
import dynamic from "next/dynamic";

// Each game's code loads when its tab first opens (review round, speed pick "split-heavy").
const loading = () => <Wait as="plate" h={420} label="Loading the game" />;
export const GameView = dynamic(
  () => import("./GameView").then((m) => m.GameView),
  { loading },
);
export const TriviaView = dynamic(
  () => import("./TriviaView").then((m) => m.TriviaView),
  { loading },
);
