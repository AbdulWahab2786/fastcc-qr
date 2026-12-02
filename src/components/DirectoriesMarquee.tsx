import type { ReactNode } from "react";

export interface DirectoryBadge {
  readonly id: string;
  readonly name: string;
  readonly href: string;
  readonly renderIcon: () => ReactNode;
}

export const DIRECTORIES: readonly DirectoryBadge[] = [
  {
    id: "product-hunt",
    name: "Product Hunt",
    href: "https://www.producthunt.com/products/fastcc-qr?launch=fastcc-qr",
    renderIcon: () => (
      <svg
        viewBox="0 0 24 24"
        width={22}
        height={22}
        aria-hidden="true"
        className="h-[22px] w-[22px] shrink-0"
      >
        <circle cx="12" cy="12" r="11" fill="#FF6154" />
        <path
          d="M13.6 12.6H10.2V8.6h3.4a2 2 0 1 1 0 4Zm0-6.2H8v11.2h2.2v-2.8h3.4a4.2 4.2 0 0 0 0-8.4Z"
          fill="#FFFFFF"
        />
      </svg>
    ),
  },
  {
    id: "indie-hackers",
    name: "Indie Hackers",
    href: "https://www.indiehackers.com/product/fastcc-qr",
    renderIcon: () => (
      <svg
        viewBox="0 0 24 24"
        width={22}
        height={22}
        aria-hidden="true"
        className="h-[22px] w-[22px] shrink-0"
      >
        <rect
          x="1"
          y="1"
          width="22"
          height="22"
          rx="5"
          fill="#0E2439"
          stroke="#2E4E6E"
          strokeWidth="1"
        />
        <path
          d="M6.5 7.2h2.3v9.6H6.5V7.2Zm5.2 0H14v3.7h2.7V7.2H19v9.6h-2.3v-3.8H14v3.8h-2.3V7.2Z"
          fill="#FFFFFF"
        />
      </svg>
    ),
  },
  {
    id: "uneed",
    name: "Uneed",
    href: "https://www.uneed.best/tool/fastcc-qr",
    renderIcon: () => (
      <svg
        viewBox="0 0 24 24"
        width={22}
        height={22}
        aria-hidden="true"
        className="h-[22px] w-[22px] shrink-0"
      >
        <rect x="1" y="1" width="22" height="22" rx="6" fill="#FF5A5F" />
        <path
          d="M7.8 7.5v5.1a4.2 4.2 0 0 0 8.4 0V7.5h-2.2v5.1a2 2 0 1 1-4 0V7.5H7.8Z"
          fill="#FFFFFF"
        />
        <circle cx="17.3" cy="6.7" r="1.3" fill="#FDE047" />
      </svg>
    ),
  },
  {
    id: "startupstash",
    name: "StartupStash",
    href: "https://startupstash.com",
    renderIcon: () => (
      <svg
        viewBox="0 0 24 24"
        width={22}
        height={22}
        aria-hidden="true"
        className="h-[22px] w-[22px] shrink-0"
      >
        <rect x="1" y="1" width="22" height="22" rx="6" fill="#F45D22" />
        <path
          d="m12 6.2 6 3.1-6 3.1-6-3.1 6-3.1Zm-6 5.8 6 3.1 6-3.1M6 14.9l6 3.1 6-3.1"
          fill="none"
          stroke="#FFFFFF"
          strokeWidth="1.8"
          strokeLinecap="round"
          strokeLinejoin="round"
        />
      </svg>
    ),
  },
  {
    id: "launching-next",
    name: "Launching Next",
    href: "https://www.launchingnext.com",
    renderIcon: () => (
      <svg
        viewBox="0 0 24 24"
        width={22}
        height={22}
        aria-hidden="true"
        className="h-[22px] w-[22px] shrink-0"
      >
        <rect x="1" y="1" width="22" height="22" rx="6" fill="#2563EB" />
        <path
          d="M12 6.5 17 11.8h-3.1v5.7h-3.8v-5.7H7L12 6.5Z"
          fill="#FFFFFF"
        />
      </svg>
    ),
  },
];

// Three repeats per half keep each half wider than 2560px viewports so translateX(-50%) stays seamless.
const TRACK_SEGMENTS = [
  { id: "half-a-1", isPrimary: true },
  { id: "half-a-2", isPrimary: false },
  { id: "half-a-3", isPrimary: false },
  { id: "half-b-1", isPrimary: false },
  { id: "half-b-2", isPrimary: false },
  { id: "half-b-3", isPrimary: false },
] as const;

export function DirectoriesMarquee() {
  return (
    <section
      aria-labelledby="directories-marquee-heading"
      className="no-print overflow-hidden border-t border-white/10 bg-[#0a0a0a] py-10 sm:py-12 print:hidden"
    >
      <h2
        id="directories-marquee-heading"
        className="mb-6 px-4 text-center text-[12px] font-bold uppercase tracking-[0.2em] text-neutral-300 sm:text-[13px]"
      >
        AI &amp; STARTUP DIRECTORIES
      </h2>

      <div className="directories-marquee-mask w-full">
        <div className="directories-marquee-track">
          {TRACK_SEGMENTS.map((segment) => (
            <div
              key={segment.id}
              aria-hidden={segment.isPrimary ? undefined : true}
              className={
                segment.isPrimary
                  ? "directories-marquee-group-primary flex shrink-0 items-center gap-4 pr-4"
                  : "directories-marquee-clone flex shrink-0 items-center gap-4 pr-4"
              }
            >
              {DIRECTORIES.map((directory) => (
                <a
                  key={`${segment.id}-${directory.id}`}
                  href={directory.href}
                  target="_blank"
                  rel="noopener noreferrer"
                  tabIndex={segment.isPrimary ? undefined : -1}
                  className="inline-flex h-[44px] shrink-0 items-center gap-2.5 whitespace-nowrap rounded-lg border border-white/[0.14] bg-[#111111] px-4 transition-colors duration-150 hover:border-white/25 hover:bg-[#1a1a1a] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-white"
                >
                  {directory.renderIcon()}
                  <span className="flex flex-col leading-none">
                    <span className="text-[9px] font-semibold uppercase tracking-[0.06em] text-neutral-400">
                      FEATURED ON
                    </span>
                    <span className="mt-[2px] text-[13px] font-semibold text-white sm:text-[14px]">
                      {directory.name}
                    </span>
                  </span>
                </a>
              ))}
            </div>
          ))}
        </div>
      </div>
    </section>
  );
}
