"use client";

import { useEffect } from "react";
import { unstable_isUnrecognizedActionError as isOldPage } from "next/navigation";
import { RotateCcw } from "lucide-react";
import { Button } from "@/components/ui/Button";

/**
 * An admin page that broke. The usual cause is a page left open while the app updated: its Save
 * button belongs to the old version, so the server no longer knows it.
 */
export default function AdminError({ error }: { error: Error }) {
  const old = isOldPage(error);
  useEffect(() => {
    // The app's error reporter listens on the window: hand it over.
    if (!old) window.dispatchEvent(new ErrorEvent("error", { error }));
  }, [old, error]);
  return (
    <section
      role="alert"
      className="mx-auto mt-8 grid max-w-md justify-items-center gap-3 rounded-2xl border border-line p-6 text-center"
      style={{ background: "var(--surface)" }}
    >
      <h2 className="display text-xl text-accent">
        {old ? "The app was updated" : "This page hit a problem"}
      </h2>
      <p className="text-sm leading-relaxed text-muted">
        {old
          ? "This page was open while a new version went live, so that last change was not saved. Reload, then save it again."
          : "Nothing was lost on the server. Reload the page to carry on; the details are in the Error inbox."}
      </p>
      <Button variant="primary" onClick={() => location.reload()}>
        <RotateCcw aria-hidden className="size-4" /> Reload the page
      </Button>
    </section>
  );
}
