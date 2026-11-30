"use client";

import { useEffect, useState } from "react";
import w from "./Widgets.module.css";

/** Time and date in the broadcast style. */
export default function Clock() {
  const [d, setD] = useState<Date | null>(null);
  useEffect(() => {
    const tick = () => setD(new Date());
    tick();
    const t = setInterval(tick, 5_000);
    return () => clearInterval(t);
  }, []);
  if (!d) return null;
  return (
    <div className={w.clock}>
      <b>{d.toLocaleTimeString([], { hour: "numeric", minute: "2-digit" })}</b>
      <span>
        {d.toLocaleDateString([], {
          weekday: "long",
          month: "short",
          day: "numeric",
        })}
      </span>
    </div>
  );
}
