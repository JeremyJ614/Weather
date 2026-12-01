"use client";

import { useState } from "react";
import { Sparkles } from "lucide-react";
import { Button } from "@/components/ui/Button";
import type { HqProduct } from "@/lib/share/hq";
import { HqPanel } from "./HqPanel";

/** High quality (slower) for maps without the motion share sheet (the SPC outlook). */
export default function HqButton({
  products,
  file,
}: {
  products: HqProduct[];
  file: string;
}) {
  const [open, setOpen] = useState(false);
  return (
    <div className="grid gap-2">
      <div>
        <Button onClick={() => setOpen(!open)} aria-expanded={open}>
          <Sparkles className="size-4" aria-hidden /> High quality
        </Button>
      </div>
      {open && <HqPanel products={products} file={file} />}
    </div>
  );
}
