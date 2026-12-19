"use client";

import Link from "next/link";

const FOUNDER_NAME = "Abdul Wahab (Mina Soda 🥤)";
const FOUNDER_INITIALS = "AW";
const FOUNDER_AVATAR_URL: string | null = null;

export function FounderStorySection() {
  const handleScrollToWorkbench = (
    event: React.MouseEvent<HTMLAnchorElement>
  ) => {
    const target = document.getElementById("workbench-top");
    if (target) {
      event.preventDefault();
      target.scrollIntoView({ behavior: "smooth", block: "start" });
    }
  };

  return (
    <section
      aria-labelledby="founder-story-heading"
      className="border-t border-border"
    >
      <div className="mx-auto max-w-2xl px-4 py-16">
        <h2
          id="founder-story-heading"
          className="font-serif text-4xl tracking-tight text-slate-900 sm:text-5xl"
        >
          Why I built FastCC QR
        </h2>

        <div className="mt-8 space-y-5 text-lg leading-relaxed text-slate-700">
          <div className="flex items-center gap-3">
            {FOUNDER_AVATAR_URL ? (
              // eslint-disable-next-line @next/next/no-img-element
              <img
                src={FOUNDER_AVATAR_URL}
                alt={FOUNDER_NAME}
                className="h-10 w-10 shrink-0 rounded-full border border-slate-200 object-cover"
              />
            ) : (
              <span
                aria-hidden="true"
                className="inline-flex h-10 w-10 shrink-0 items-center justify-center rounded-full border border-slate-200 bg-slate-900 font-mono text-xs font-semibold text-white"
              >
                {FOUNDER_INITIALS}
              </span>
            )}
            <p className="text-slate-900">
              Hi, I&apos;m{" "}
              <span className="font-semibold">
                Abdul Wahab (Mina Soda 🥤 on{" "}
                <svg
                  aria-label="X"
                  role="img"
                  viewBox="0 0 24 24"
                  className="inline-block h-4 w-4 -translate-y-px fill-current text-slate-900"
                >
                  <path d="M18.244 2.25h3.308l-7.227 8.26 8.502 11.24H16.17l-5.214-6.817L4.99 21.75H1.68l7.73-8.835L1.254 2.25H8.08l4.713 6.231zm-1.161 17.52h1.833L7.084 4.126H5.117z" />
                </svg>
                )
              </span>
              , and I build practical software for real-world operations.
            </p>
          </div>

          <p>
            Earlier, I worked at Urban Company, where I learned firsthand how
            strict SOPs and Proof of Work keep ground operations running like
            clockwork. That experience sparked an idea: I wanted to take those
            exact operational standards and make them accessible to every
            factory, kitchen, and facility team.
          </p>

          <p>
            Paper registers can make it hard to find the last check on a machine or follow up on a reported fault.
          </p>

          <p>
            I built FastCC QR so teams could put instructions and checklists on equipment and review submissions in one place.
          </p>

          <p>
            Today, FastCC QR comes pre-loaded with{" "}
            <Link
              href="/templates"
              className="font-medium text-slate-900 underline decoration-action-green/60 decoration-2 underline-offset-4 transition-colors hover:text-action-green"
            >
              inspection templates for site review
            </Link>{" "}
            and offers a worker interface in{" "}
            <span className="font-medium text-slate-900 underline decoration-action-green/60 decoration-2 underline-offset-4">
              5 languages
            </span>{" "}
            out of the box.
          </p>

          <p className="pt-2 font-medium text-slate-900">
            So I built FastCC QR with three things in mind:
          </p>

          <ol className="space-y-4 pl-1">
            <li className="flex gap-3">
              <span className="mt-0.5 inline-flex h-6 w-6 shrink-0 items-center justify-center rounded-full border border-slate-200 bg-white font-mono text-xs font-semibold text-slate-900">
                1
              </span>
              <div>
                <strong className="font-semibold text-slate-900">
                  Scan in a browser
                </strong>
                <br />
                Workers can open the checklist by QR and enter a staff PIN where required.
              </div>
            </li>

            <li className="flex gap-3">
              <span className="mt-0.5 inline-flex h-6 w-6 shrink-0 items-center justify-center rounded-full border border-slate-200 bg-white font-mono text-xs font-semibold text-slate-900">
                2
              </span>
              <div>
                <strong className="font-semibold text-slate-900">
                  Photos for review
                </strong>
                <br />
                A timestamp or location can add context. An identical file can trigger a review. These signals cannot establish who performed a check.
              </div>
            </li>

            <li className="flex gap-3">
              <span className="mt-0.5 inline-flex h-6 w-6 shrink-0 items-center justify-center rounded-full border border-slate-200 bg-white font-mono text-xs font-semibold text-slate-900">
                3
              </span>
              <div>
                <strong className="font-semibold text-slate-900">
                  One-time passes
                </strong>
                <br />
                Paid plans last 30 days and include CSV export and bulk sticker printing.
              </div>
            </li>
          </ol>

          <div className="pt-4">
            <Link
              href="/#workbench-top"
              onClick={handleScrollToWorkbench}
              className="inline-flex min-h-11 items-center justify-center rounded-lg bg-slate-900 px-5 py-2.5 text-sm font-semibold text-white transition-colors hover:bg-slate-800"
            >
              Create Your First Machine QR Free →
            </Link>
          </div>
        </div>
      </div>
    </section>
  );
}
