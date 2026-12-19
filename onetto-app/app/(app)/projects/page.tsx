"use client";

import { useCallback, useState } from "react";
import { BriefcaseBusiness } from "lucide-react";
import { useActiveCompany } from "@/app/components/context/ActiveCompanyContext";
import { usePaginatedList } from "@/app/components/hooks/usePaginatedList";
import ListPagination from "@/app/components/molecules/ListPagination";
import ListSearchField from "@/app/components/molecules/ListSearchField";
import ListStatus from "@/app/components/molecules/ListStatus";
import { getProjects } from "@/lib/projects/projects";
import ProjectCard from "./components/ProjectCard";

export default function ProjectsPage() {
  const { activeCompany } = useActiveCompany();
  const [status, setStatus] = useState("ALL");
  const [sort, setSort] = useState("newest");
  const load = useCallback((search: string, page: number, signal: AbortSignal) =>
    getProjects(search, page, status, sort, signal), [status, sort]);
  const list = usePaginatedList(load, Boolean(activeCompany), `${activeCompany?.id ?? "none"}:${status}:${sort}`);

  return (
    <div className="mx-auto w-full max-w-6xl px-4 py-6 sm:px-8 sm:py-9">
      <header>
        <h1 className="font-title text-2xl font-semibold text-ui-text sm:text-3xl">Mes projets</h1>
        <p className="mt-1 text-sm text-ui-secondary">Suivez les étapes de vos devis acceptés, leurs factures et leurs paiements.</p>
      </header>
      <div className="mt-6 flex flex-col gap-3 sm:flex-row sm:flex-wrap sm:items-center">
        <ListSearchField label="Rechercher un projet" placeholder="Projet, client ou numéro de devis" value={list.query} onChange={list.setQuery} />
        <label className="sr-only" htmlFor="project-status">Statut</label>
        <select id="project-status" value={status} onChange={(event) => setStatus(event.target.value)} className="min-h-11 rounded-ui-control border border-ui-border bg-ui-surface px-3 text-sm text-ui-text focus-visible:outline-2 focus-visible:outline-ui-primary">
          <option value="ALL">Tous les statuts</option><option value="ACTIVE">En cours</option><option value="COMPLETED">Terminés</option><option value="CANCELLED">Annulés</option>
        </select>
        <label className="sr-only" htmlFor="project-sort">Trier</label>
        <select id="project-sort" value={sort} onChange={(event) => setSort(event.target.value)} className="min-h-11 rounded-ui-control border border-ui-border bg-ui-surface px-3 text-sm text-ui-text focus-visible:outline-2 focus-visible:outline-ui-primary">
          <option value="newest">Plus récents</option><option value="oldest">Plus anciens</option><option value="name">Nom A → Z</option>
        </select>
      </div>
      <div className="mt-6 space-y-4" aria-busy={list.loading}>
        {!activeCompany ? <ListStatus icon={<BriefcaseBusiness className="h-7 w-7" />} message="Sélectionnez une entreprise pour consulter ses projets." />
          : list.error ? <ListStatus icon={<BriefcaseBusiness className="h-7 w-7" />} message={list.error} onRetry={list.reload} />
          : list.loading ? <div className="space-y-4" role="status" aria-label="Chargement des projets">{[1, 2, 3].map((item) => <div key={item} className="h-44 animate-pulse rounded-ui-card bg-ui-subtle" />)}</div>
          : list.items.length ? list.items.map((project) => <ProjectCard key={project.id} project={project} />)
          : <div className="rounded-ui-card border border-ui-border bg-ui-surface"><ListStatus icon={<BriefcaseBusiness className="h-7 w-7" />} message={list.query || status !== "ALL" ? "Aucun projet ne correspond à cette recherche." : "Aucun projet pour le moment. Un projet est créé automatiquement lorsqu’un devis avec acompte et solde est accepté."} /></div>}
      </div>
      <ListPagination label="des projets" pagination={list.pagination} onPageChange={list.setPage} disabled={list.loading || !activeCompany} />
    </div>
  );
}
