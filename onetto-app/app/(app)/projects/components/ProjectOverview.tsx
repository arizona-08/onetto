import type { Project } from "@/lib/projects/projects";
import { formatCurrency } from "@/shared/utils";

const values = [
  ["Contrat TTC", "totalInCents"],
  ["Facturé", "invoicedInCents"],
  ["Encaissé", "collectedInCents"],
  ["Reste à facturer", "remainingToInvoiceInCents"],
  ["Reste à encaisser", "remainingToCollectInCents"],
] as const;

export default function ProjectOverview({ project }: { project: Project }) {
  return (
    <section aria-label="Vue d’ensemble financière" className="grid grid-cols-2 gap-3 sm:grid-cols-3 xl:grid-cols-5">
      {values.map(([label, key]) => <div key={key} className="rounded-ui-card border border-ui-border bg-ui-surface p-4 shadow-ui-card">
        <p className="text-xs text-ui-secondary">{label}</p>
        <p className="mt-1 font-title text-base font-semibold text-ui-text sm:text-lg">{formatCurrency(project[key] / 100)}</p>
      </div>)}
    </section>
  );
}
