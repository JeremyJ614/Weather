"use client";

import { useState } from "react";

export function CopyLine({ text }: { text: string }) {
  const [said, setSaid] = useState("");
  return (
    <button
      type="button"
      onClick={() =>
        navigator.clipboard.writeText(text).then(
          () => setSaid("Copied"),
          () => setSaid("Hold the line above to copy it"),
        )
      }
    >
      <span role="status">{said || "Copy the line"}</span>
    </button>
  );
}
