/* eslint-disable @next/next/no-img-element -- cached local logo */
import { pageMeta } from "@/lib/seo/site";
import { READER } from "@/features/offline/reader";

export const metadata = pageMeta(
  "/offline",
  "Offline",
  "You're offline. StormSync Weather keeps working with what it saved.",
  { noindex: true },
);

export default function Offline() {
  return (
    <main className="mx-auto flex min-h-dvh max-w-md flex-col justify-center gap-4 px-4 py-8 text-center">
      <img
        src="/brand/sswx-logo-288.webp"
        alt="StormSync Media"
        width={169}
        height={180}
        className="mx-auto"
      />
      <h1
        className="text-3xl"
        style={{ fontFamily: "var(--font-display)", fontWeight: 800 }}
      >
        You&apos;re offline
      </h1>
      <p style={{ color: "var(--muted)" }}>
        Weather data needs a connection. This page reloads by itself when you
        are back. Here is what this device saved the last time it was online.
      </p>
      <div
        id="snap"
        className="grid gap-3"
        aria-live="polite"
        suppressHydrationWarning
        dangerouslySetInnerHTML={{ __html: "" }}
      />
      <script dangerouslySetInnerHTML={{ __html: READER }} />
      <p className="text-xs" style={{ color: "var(--muted)" }}>
        If the power is out, a battery or hand crank NOAA Weather Radio and your
        phone&apos;s emergency alerts keep working without the internet.
      </p>
      <script
        dangerouslySetInnerHTML={{
          __html: 'addEventListener("online",function(){location.reload()});',
        }}
      />
    </main>
  );
}
