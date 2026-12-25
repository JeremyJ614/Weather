"use client";

import { ColorRoom } from "@/app/admin/colors/ColorRoom";
import type { Shelf } from "@/app/admin/colors/shelf";

/**
 * Admin → Weather Center TV → Colors (Fix list #44, 3rd round): every color the TV paints, in
 * one place. The same colors as Map & data colors, so a warning's color matches on the TV and on
 * the site's maps; the TV's own groups change only the TV. Saved colors reach every TV within a
 * few minutes.
 */
export function TvColors({
  shelf,
  current,
}: {
  shelf: Shelf[];
  current: Record<string, string>;
}) {
  return (
    <div className="grid grid-cols-[minmax(0,1fr)] gap-4">
      <p className="text-sm text-muted">
        Every color the TV paints. Warnings are the National Weather
        Service&apos;s standard colors until you change them (a Flash Flood
        Warning is dark red, a Flood Warning green); a warning color you change
        here changes on the site&apos;s maps too. The groups starting with TV
        change only the TV. Pictures from NWS and NASA (satellite, winter
        impacts, snow totals) keep their own colors so their legends match.
      </p>
      <ColorRoom shelf={shelf} current={current} />
    </div>
  );
}
