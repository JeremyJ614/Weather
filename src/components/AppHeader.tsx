/* eslint-disable @next/next/no-img-element -- small local logo */
import Link from "@/components/IntentLink";
import { HeaderLocation } from "@/features/location/LazyHeaderLocation";
import { getAppUpdates } from "@/lib/news/updates";
import { VersionBadge } from "./VersionBadge";
import s from "./AppHeader.module.css";

/**
 * SSWX Weather Center masthead: the StormSync Media logo over a slow radar sweep with the
 * metal wordmark beside it, centered, and the reader's place in whichever top corner no
 * menu uses.
 */
export async function AppHeader() {
  // The newest App Updates post is the app version (cached an hour, shared with that tab).
  const version = (await getAppUpdates()).releases[0]?.version;
  return (
    <header id="app-header" className={`${s.bar} fx-blur`}>
      <Link
        href="/"
        className={s.mast}
        aria-label="StormSync Media, SSWX Weather Center home"
      >
        <span className={s.logo} aria-hidden>
          <i className={s.sweep} />
          <img
            src="/brand/sswx-logo-144.webp"
            alt=""
            width={49}
            height={52}
            fetchPriority="high"
          />
        </span>
        <span className={s.words}>
          <span className={s.row1}>
            <svg className={s.sswx} viewBox="0 0 84 20" aria-hidden>
              <defs>
                <linearGradient id="sswx-metal" x1="0" y1="0" x2="0" y2="1">
                  <stop offset="0.1" stopColor="#fff" />
                  <stop offset="0.6" stopColor="var(--metal)" />
                  <stop offset="1" stopColor="var(--accent)" />
                </linearGradient>
                <clipPath id="sswx-clip">
                  <text x="0" y="16">
                    SSWX
                  </text>
                </clipPath>
              </defs>
              <text x="0" y="16" fill="url(#sswx-metal)">
                SSWX
              </text>
              <g clipPath="url(#sswx-clip)">
                <rect
                  className={s.shine}
                  x="-30"
                  y="-4"
                  width="16"
                  height="28"
                />
              </g>
            </svg>
            {version && <VersionBadge version={version} />}
          </span>
          <span className={s.center}>Weather Center</span>
        </span>
      </Link>
      <HeaderLocation />
      <span className={s.rule} aria-hidden />
    </header>
  );
}
