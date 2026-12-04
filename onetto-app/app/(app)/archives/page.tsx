"use client";

import { Archive } from "lucide-react";
import { useCallback } from "react";
import { useActiveCompany } from "@/app/components/context/ActiveCompanyContext";
import ListPagination from "@/app/components/molecules/ListPagination";
import ListSearchField from "@/app/components/molecules/ListSearchField";
import ListStatus from "@/app/components/molecules/ListStatus";
import { usePaginatedList } from "@/app/components/hooks/usePaginatedList";
import { getArchives } from "@/lib/archives";
import ArchivesList from "./ArchivesList";

function ArchivesContent({ companyId }: { companyId: string | null }) {
  const load = useCallback(
    (query: string, page: number, signal: AbortSignal) =>
      getArchives(companyId!, query, page, signal),
    [companyId],
  );
  const list = usePaginatedList(load, Boolean(companyId));

  return (
    <div className="mt-6 space-y-5">
      <ListSearchField
        label="Rechercher dans les archives"
        placeholder="Facture, client ou fournisseur"
        value={list.query}
        onChange={list.setQuery}
      />
      <div aria-busy={list.loading} className="overflow-hidden rounded-ui-card border border-ui-border bg-ui-surface shadow-ui-card">
        {list.error ? (
          <ListStatus icon={<Archive className="h-6 w-6" />} message={list.error} onRetry={list.reload} />
        ) : !companyId ? (
          <ListStatus icon={<Archive className="h-6 w-6" />} message="Sélectionnez une entreprise pour consulter ses archives." />
        ) : list.loading ? (
          <ListStatus icon={<Archive className="h-6 w-6" />} message="Chargement des archives…" />
        ) : list.items.length ? (
          <ArchivesList items={list.items} />
        ) : (
          <ListStatus icon={<Archive className="h-6 w-6" />} message="Aucune archive trouvée." />
        )}
      </div>
      <ListPagination label="des archives" pagination={list.pagination} onPageChange={list.setPage} disabled={list.loading || !companyId} />
    </div>
  );
}

export default function ArchivesPage() {
  const { activeCompany } = useActiveCompany();
  const companyId = activeCompany?.id ?? null;

  return (
    <main className="mx-auto w-full max-w-5xl p-5 sm:p-8">
      <h1 className="font-title text-2xl font-semibold text-ui-text">Archives</h1>
      <p className="mt-1 text-sm text-ui-secondary">Documents conservés de manière sécurisée et vérifiable.</p>
      <ArchivesContent key={companyId ?? "none"} companyId={companyId} />
    </main>
  );
}
