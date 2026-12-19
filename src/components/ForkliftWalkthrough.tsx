import Link from "next/link";

export const forkliftSlug = "forklift-pre-shift-safety-mechanical-check";

const stages = [
  ["Draft", "A warehouse manager opens the pre-shift template and names the truck FL-07."],
  ["Review each item", "The supervisor checks each instruction against the site procedure, revises the horn check and approves the checklist for FL-07."],
  ["Publish and print", "The manager publishes the approved version, prints the QR label and checks that it opens the right truck’s instructions."],
  ["Worker scan", "A worker scans the label in a browser, enters a staff PIN if required and submits a Faulty result with the note “Horn silent”."],
  ["Supervisor result", "The supervisor opens FL-07 in the dashboard, reviews the Faulty entry and follows the site’s escalation procedure."],
] as const;

export function ForkliftWalkthrough({ onTemplate = false }: { onTemplate?: boolean }) {
  return (
    <section id="forklift-example" aria-labelledby="example-title" className="my-8 rounded-xl border border-border bg-surface p-6">
      <p className="text-sm font-semibold text-ink-muted">Synthetic example · fictional equipment and inspection</p>
      <h2 id="example-title" className="mt-2 text-xl font-bold">From a forklift checklist to a reported fault</h2>
      <ol className="my-4 list-decimal space-y-3 pl-5">
        {stages.map(([title, detail]) => (
          <li key={title}><strong>{title}.</strong> {detail}</li>
        ))}
      </ol>
      <Link className="font-semibold underline" href={onTemplate ? "/how-it-works" : `/templates/${forkliftSlug}`}>
        {onTemplate ? "See how FastCC QR works" : "Open the forklift pre-shift checklist"}
      </Link>
    </section>
  );
}
