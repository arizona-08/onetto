import Link from "next/link";
import { ArrowRight } from "lucide-react";
import type { Project } from "@/lib/projects/projects";
import { formatCurrency } from "@/shared/utils";
import ProjectStatusBadge from "./ProjectStatusBadge";

function Metric({ label, cents }: { label: string; cents: number }) {
  return <div><dt className="text-xs text-ui-secondary">{label}</dt><dd className="mt-0.5 text-sm font-semibold text-ui-text">{formatCurrency(cents / 100)}</dd></div>;
}

export default function ProjectCard({ project }: { project: Project }) {
  return (
    <article className="rounded-ui-card border border-ui-border bg-ui-surface p-5 shadow-ui-card sm:p-6">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div className="min-w-0">
          <h2 className="font-title text-lg font-semibold text-ui-text">{project.title}</h2>
          <p className="mt-1 text-sm text-ui-secondary">{project.clientName} · {project.estimateNumber ?? "Devis sans numéro"}</p>
        </div>
        <ProjectStatusBadge status={project.status} />
      </div>
      <div className="mt-5 grid grid-cols-2 gap-4 border-t border-ui-border pt-4 sm:grid-cols-4">
        <Metric label="Contrat TTC" cents={project.totalInCents} />
        <Metric label="Facturé" cents={project.invoicedInCents} />
        <Metric label="Encaissé" cents={project.collectedInCents} />
        <Metric label="Reste à encaisser" cents={project.remainingToCollectInCents} />
      </div>
      <div className="mt-5 flex flex-wrap items-end justify-between gap-3">
        <div className="min-w-0 flex-1 text-xs text-ui-secondary">
          <p>{project.completedStages}/{project.totalStages} étapes terminées · {project.workProgressPercent} % des travaux</p>
          <div className="mt-2 h-1.5 max-w-sm overflow-hidden rounded-full bg-ui-subtle" role="progressbar" aria-valuenow={project.workProgressPercent} aria-valuemin={0} aria-valuemax={100}>
            <div className="h-full rounded-full bg-ui-primary" style={{ width: `${project.workProgressPercent}%` }} />
          </div>
          {project.nextStage && <p className="mt-2">Prochaine étape : {project.stages.find((stage) => stage.sequence === project.nextStage)?.title}</p>}
        </div>
        <Link href={`/projects/${project.id}`} className="inline-flex min-h-10 items-center gap-1 text-sm font-semibold text-ui-primary hover:underline">Voir le projet <ArrowRight className="h-4 w-4" aria-hidden="true" /></Link>
      </div>
    </article>
  );
}
