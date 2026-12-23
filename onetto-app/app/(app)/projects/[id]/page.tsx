"use client";

import { useCallback, useEffect, useState } from "react";
import Link from "next/link";
import { useParams } from "next/navigation";
import { ArrowLeft } from "lucide-react";
import { useToast } from "@/app/components/context/ToastContext";
import { completeProjectStage, reopenProjectStage, executeProjectStage, getProject, reconcileProjectStage, renameProject, retryProjectStage, type Project, type ProjectStage } from "@/lib/projects/projects";
import { formatCurrency, formatDate } from "@/shared/utils";
import ProjectStatusBadge from "../components/ProjectStatusBadge";
import ProjectOverview from "../components/ProjectOverview";
import ProjectMilestoneCard from "../components/ProjectMilestoneCard";
import ProjectExecutionDialog from "../components/ProjectExecutionDialog";
import ProjectTitleEditor from "../components/ProjectTitleEditor";

export default function ProjectDetailsPage() {
  const { id } = useParams<{ id: string }>();
  const { showToast } = useToast();
  const [project, setProject] = useState<Project | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [selectedStage, setSelectedStage] = useState<ProjectStage | null>(null);

  const load = useCallback(async (signal?: AbortSignal) => {
    try {
      const response = await getProject(id, signal);
      if (signal?.aborted) return;
      if (response.ok) { setProject(response.data); setError(null); }
      else setError(typeof response.error.message === "string" ? response.error.message : "Impossible de charger ce projet.");
    } catch {
      if (!signal?.aborted) setError("Impossible de charger ce projet.");
    } finally {
      if (!signal?.aborted) setLoading(false);
    }
  }, [id]);

  useEffect(() => {
    const controller = new AbortController();
    queueMicrotask(() => { if (!controller.signal.aborted) void load(controller.signal); });
    return () => controller.abort();
  }, [load]);

  async function perform(action: () => Promise<{ ok: boolean; error?: { message: string | string[] } }>, successMessage: string) {
    if (busy) return false;
    setBusy(true);
    try {
      const response = await action();
      if (!response.ok) {
        showToast(typeof response.error?.message === "string" ? response.error.message : "L’action n’a pas pu être terminée.", "error");
      } else {
        showToast(successMessage, "success");
      }
      await load();
      return response.ok;
    } catch {
      showToast("L’action n’a pas pu être terminée. Vérifiez le statut du projet avant de réessayer.", "error");
      await load();
      return false;
    } finally { setBusy(false); }
  }

  if (loading) return <div className="mx-auto max-w-5xl space-y-4 p-5 sm:p-8" role="status" aria-label="Chargement du projet">{[1, 2, 3].map((item) => <div key={item} className="h-32 animate-pulse rounded-ui-card bg-ui-subtle" />)}</div>;
  if (error || !project) return <div className="mx-auto max-w-5xl p-5 sm:p-8"><p role="alert" className="text-red-700">{error ?? "Projet introuvable."}</p><button type="button" onClick={() => void load()} className="mt-4 text-ui-primary">Réessayer</button></div>;

  return (
    <div className="mx-auto w-full max-w-6xl px-4 py-6 sm:px-8 sm:py-9">
      <Link href="/projects" className="inline-flex min-h-10 items-center gap-2 text-sm font-medium text-ui-secondary hover:text-ui-primary"><ArrowLeft className="h-4 w-4" aria-hidden="true" /> Retour aux projets</Link>
      <header className="mb-6 mt-3 flex flex-wrap items-start justify-between gap-4">
        <div className="min-w-0">
          <ProjectTitleEditor title={project.title} canManage={Boolean(project.canManage)} busy={busy} onSave={(title) => perform(() => renameProject(project.id, title), "Nom du projet modifié.")} />
          <p className="mt-1 text-sm text-ui-secondary">{project.clientName} · Créé le {formatDate(project.createdAt)}</p>
          <Link href={`/documents/${project.estimateId}`} className="mt-2 inline-flex text-sm font-semibold text-ui-primary hover:underline">Devis {project.estimateNumber ?? "d’origine"} · version {project.estimateVersion}</Link>
        </div>
        <ProjectStatusBadge status={project.status} />
      </header>
      <ProjectOverview project={project} />
      <section className="mt-8" aria-labelledby="project-stages-title">
        <div className="flex flex-wrap items-end justify-between gap-2">
          <div><h2 id="project-stages-title" className="font-title text-xl font-semibold text-ui-text">Étapes du projet</h2><p className="mt-1 text-sm text-ui-secondary">{project.completedStages}/{project.totalStages} étapes réalisées · {project.workProgressPercent} % des travaux</p></div>
          <p className="text-sm text-ui-secondary">{project.workCompleted ? "Travaux terminés" : "Travaux en cours"} · {formatCurrency(project.collectedInCents / 100)} encaissés</p>
        </div>
        <div className="mt-5 space-y-4">
          {project.stages.map((stage) => <ProjectMilestoneCard key={stage.id} stage={stage} busy={busy} onComplete={() => void perform(() => completeProjectStage(project.id, stage.id), "Étape marquée comme terminée.")} onReopen={() => void perform(() => reopenProjectStage(project.id, stage.id), "Étape rouverte.")} onExecute={() => setSelectedStage(stage)} onRetry={() => void perform(() => retryProjectStage(stage.id), "Relance du prélèvement demandée.")} onReconcile={() => void perform(() => reconcileProjectStage(stage.id), "Statut du prélèvement actualisé.")} />)}
        </div>
      </section>
      {selectedStage && <ProjectExecutionDialog project={project} stage={selectedStage} busy={busy} onClose={() => setSelectedStage(null)} onConfirm={(acknowledge) => {
        const stage = selectedStage;
        void (async () => {
          const succeeded = await perform(() => executeProjectStage(project.id, stage.id, acknowledge), "Facture émise et demande de prélèvement lancée.");
          if (succeeded) setSelectedStage(null);
        })();
      }} />}
    </div>
  );
}
