"use client";

import { Company } from "@/lib/companies/dtos/create-company.dto";
import {
  CompanyPlanAccess,
  deleteCompany,
  getActiveCompanyPlanAccess,
  getMyCompanies,
  performOwnedCompanyAction,
  performUserCompanyAction,
  selectCompany,
} from "@/lib/companies/companies";
import {
  COMPANY_UPDATED_EVENT,
  notifyCompanyUpdated,
} from "@/lib/companies/company-events";
import {
  Building2,
  ChevronDown,
  ChevronRight,
  EllipsisVertical,
  Eye,
  EyeOff,
  Plus,
  Power,
  RotateCcw,
  Trash2,
  TriangleAlert,
} from "lucide-react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import React from "react";
import { useToast } from "@/app/components/context/ToastContext";
import { useAuthUser } from "@/app/components/context/AuthUserContext";

function MyCompanies() {
  const router = useRouter();
  const { showToast } = useToast();
  const { user } = useAuthUser();
  const [companies, setCompanies] = React.useState<Company[]>([]);
  const [activeCompanyId, setActiveCompanyId] = React.useState<string | null>(
    null,
  );
  const [companyToDelete, setCompanyToDelete] = React.useState<Company | null>(
    null,
  );
  const [companyToClose, setCompanyToClose] = React.useState<Company | null>(
    null,
  );
  const [closingReason, setClosingReason] = React.useState("");
  const [isDeleting, setIsDeleting] = React.useState(false);
  const [openMenuCompanyId, setOpenMenuCompanyId] = React.useState<
    string | null
  >(null);
  const [isActionPending, setIsActionPending] = React.useState(false);
  const [showHiddenCompanies, setShowHiddenCompanies] = React.useState(false);
  const [error, setError] = React.useState<string | null>(null);
  const [isLoading, setIsLoading] = React.useState(true);
  const [planAccess, setPlanAccess] = React.useState<CompanyPlanAccess | null>(
    null,
  );

  const loadCompanies = React.useCallback(async () => {
    setIsLoading(true);
    const response = await getMyCompanies();
    setIsLoading(false);

    if (!response.ok) {
      setError("Impossible de charger vos entreprises.");
      return;
    }

    setCompanies(response.data.companies);
    setActiveCompanyId(response.data.activeCompanyId);
    if (response.data.activeCompanyId) {
      const accessResponse = await getActiveCompanyPlanAccess();
      if (accessResponse.ok) setPlanAccess(accessResponse.data);
    }
  }, []);

  React.useEffect(() => {
    void loadCompanies();
    window.addEventListener(COMPANY_UPDATED_EVENT, loadCompanies);
    return () =>
      window.removeEventListener(COMPANY_UPDATED_EVENT, loadCompanies);
  }, [loadCompanies]);

  async function handleSelect(companyId: string) {
    const response = await selectCompany(companyId);
    if (!response.ok) {
      setError("Impossible de sélectionner cette entreprise.");
      showToast("Impossible de sélectionner cette entreprise.", "error");
      return;
    }

    setActiveCompanyId(companyId);
    notifyCompanyUpdated();
    showToast("L’entreprise active a été mise à jour.", "success");
    router.refresh();
  }

  async function handleDelete() {
    if (!companyToDelete) return;
    setIsDeleting(true);
    const response = await deleteCompany(companyToDelete.id);
    setIsDeleting(false);
    if (!response.ok) {
      const message =
        typeof response.error.message === "string"
          ? response.error.message
          : "Impossible de supprimer cette entreprise.";
      setError(message);
      showToast(message, "error");
      return;
    }

    setCompanyToDelete(null);
    await loadCompanies();
    notifyCompanyUpdated();
    showToast("L’entreprise a été supprimée.", "success");
    router.refresh();
  }

  async function handleOwnedAction(company: Company) {
    const action = "reactivate";
    setIsActionPending(true);
    const response = await performOwnedCompanyAction(company.id, action);
    setIsActionPending(false);

    if (!response.ok) {
      showToast(
        "Impossible de mettre à jour le statut de cette entreprise.",
        "error",
      );
      return;
    }

    setOpenMenuCompanyId(null);
    await loadCompanies();
    notifyCompanyUpdated();
    showToast("L’entreprise a été réactivée.", "success");
    router.refresh();
  }

  async function handleClose() {
    if (!companyToClose || !closingReason.trim()) return;
    setIsActionPending(true);
    const response = await performOwnedCompanyAction(
      companyToClose.id,
      "close",
      closingReason,
    );
    setIsActionPending(false);

    if (!response.ok) {
      showToast("Impossible de fermer cette entreprise.", "error");
      return;
    }

    setCompanyToClose(null);
    setClosingReason("");
    setOpenMenuCompanyId(null);
    await loadCompanies();
    notifyCompanyUpdated();
    showToast("L’entreprise a été fermée.", "success");
    router.refresh();
  }

  async function handleVisibilityAction(company: Company) {
    const action = company.isHidden ? "unhide" : "hide";
    setIsActionPending(true);
    const response = await performUserCompanyAction(company.id, action);
    setIsActionPending(false);

    if (!response.ok) {
      showToast(
        "Impossible de modifier la visibilité de cette entreprise.",
        "error",
      );
      return;
    }

    setOpenMenuCompanyId(null);
    await loadCompanies();
    notifyCompanyUpdated();
    showToast(
      action === "hide"
        ? "L’entreprise a été masquée."
        : "L’entreprise a été démasquée.",
      "success",
    );
  }

  const visibleCompanies = companies.filter((company) => !company.isHidden);
  const hiddenCompanies = companies.filter((company) => company.isHidden);
  const ownedCompaniesCount = companies.filter(
    (company) => company.ownerId === user?.id,
  ).length;
  const canCreateCompany =
    !planAccess || ownedCompaniesCount < planAccess.maxOwnedCompanies;

  return (
    <div className="mx-auto w-full min-w-0 max-w-6xl px-4 py-6 sm:px-7 sm:py-8 lg:px-9">
      <div className="flex flex-col gap-4 sm:flex-row sm:items-start sm:justify-between">
        <div className="min-w-0">
          <h1 className="mb-1 font-title text-3xl font-semibold tracking-tight text-ui-text sm:text-4xl">
            Mes entreprises
          </h1>
          <p className="text-sm text-ui-secondary sm:text-base">
            Choisissez l’entreprise utilisée pour vos prochaines factures.
          </p>
        </div>
        {companies.length > 0 &&
          (canCreateCompany ? (
            <Link
              href="/my-companies/create"
              className="inline-flex min-h-11 w-full items-center justify-center gap-2 rounded-ui-control bg-ui-primary px-4 py-2 text-sm font-semibold text-white transition-colors hover:bg-ui-primary-hover focus-visible:outline-2 focus-visible:outline-ui-primary sm:w-auto"
            >
              <Plus className="h-4 w-4" /> Ajouter une entreprise
            </Link>
          ) : (
            <div
              title="Passer au plan PRO pour créer une entreprise supplémentaire"
              className="w-full cursor-not-allowed opacity-50 sm:w-auto"
            >
              <span className="inline-flex min-h-11 w-full items-center justify-center gap-2 rounded-ui-control bg-ui-primary px-4 py-2 text-sm font-semibold text-white">
                <Plus className="h-4 w-4" /> Ajouter une entreprise
              </span>
              <p className="mt-2 text-xs text-ui-secondary sm:max-w-56">
                Passer au plan PRO pour créer jusqu’à 3 entreprises.
              </p>
            </div>
          ))}
      </div>

      {error && (
        <p
          role="alert"
          className="mt-5 rounded-ui-control border border-ui-danger/20 bg-ui-danger-soft p-4 text-sm text-ui-danger"
        >
          {error}
        </p>
      )}

      {isLoading ? (
        <p className="mt-8 text-sm text-ui-secondary">
          Chargement des entreprises…
        </p>
      ) : companies.length === 0 ? (
        <div className="mt-8 rounded-ui-card border border-dashed border-ui-border bg-ui-surface p-6 text-center shadow-ui-card sm:p-10">
          <Building2 className="mx-auto h-10 w-10 text-ui-primary" />
          <h2 className="mt-4 font-title text-lg font-semibold text-ui-text">
            Aucune entreprise
          </h2>
          <p className="mt-1 text-sm text-ui-secondary">
            Créez votre première entreprise pour pouvoir établir des factures.
          </p>
          <Link
            href="/my-companies/create"
            className="mt-5 inline-flex min-h-11 w-full items-center justify-center gap-2 rounded-ui-control bg-ui-primary px-4 py-2 text-sm font-semibold text-white hover:bg-ui-primary-hover focus-visible:outline-2 focus-visible:outline-ui-primary sm:w-auto"
          >
            <Plus className="h-4 w-4" /> Ajouter une entreprise
          </Link>
        </div>
      ) : (
        <>
          <ul className="mt-8 grid min-w-0 gap-4 lg:grid-cols-2">
            {visibleCompanies.map((company) => {
              const isActive = company.id === activeCompanyId;
              const isOwner = company.ownerId === user?.id;
              const isMenuOpen = openMenuCompanyId === company.id;
              const isClosed = company.status === "CLOSED";
              return (
                <li
                  key={company.id}
                  className={`min-w-0 rounded-ui-card border p-4 shadow-ui-card sm:p-5 ${isClosed ? "border-ui-danger/20 bg-ui-danger-soft/30" : "border-ui-border bg-ui-surface"} ${isActive ? "border-ui-primary/50 ring-1 ring-ui-primary/40" : ""}`}
                >
                  <div className="relative min-w-0 pr-10">
                    <div className="flex min-w-0 gap-3">
                      <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-ui-control bg-ui-primary-soft text-ui-primary">
                        <Building2 className="h-5 w-5" aria-hidden="true" />
                      </div>
                      <div className="min-w-0">
                        <div className="flex min-w-0 items-center gap-2">
                          <h2 className="min-w-0 break-words font-title font-semibold text-ui-text">
                            {company.name}
                          </h2>
                          {!company.isPaymentAccountConnected && (
                            <div className="shrink-0" title="Compte de paiement GoCardless non connecté">
                              <TriangleAlert className="w-4 h-4 text-red-500" />
                            </div>
                          )}

                          {company?.companyPaymentAccount &&
                            company.companyPaymentAccount.verificationStatus ===
                              "NOT_VERIFIED" && (
                              <div className="shrink-0" title="Compte de paiement GoCardless non vérifié">
                                <TriangleAlert className="w-4 h-4 text-orange-500" />
                              </div>
                            )}
                        </div>
                        <p className="truncate text-sm text-ui-secondary" title={company.email}>
                          {company.email}
                        </p>
                        <p className="mt-1 break-words text-sm text-ui-secondary">
                          {company.city}, {company.country}
                        </p>
                        {isClosed && (
                          <span className="mt-2 inline-flex rounded-full bg-ui-danger-soft px-2 py-1 text-xs font-semibold text-ui-danger">
                            Fermée
                          </span>
                        )}
                      </div>
                    </div>
                    <div className="absolute right-0 top-0">
                      <button
                        type="button"
                        aria-label={`Actions pour ${company.name}`}
                        aria-expanded={isMenuOpen}
                        onClick={() =>
                          setOpenMenuCompanyId(isMenuOpen ? null : company.id)
                        }
                        className="rounded-ui-control p-2 text-ui-secondary hover:bg-ui-subtle hover:text-ui-text focus-visible:outline-2 focus-visible:outline-ui-primary"
                      >
                        <EllipsisVertical className="h-5 w-5" />
                      </button>
                      {isMenuOpen && (
                        <div className="absolute right-0 top-full z-20 mt-1 w-56 max-w-[calc(100vw-3rem)] rounded-ui-control border border-ui-border bg-ui-surface p-1 shadow-ui-popover">
                          {isOwner && isClosed && (
                            <button
                              type="button"
                              disabled={isActionPending}
                              onClick={() => void handleOwnedAction(company)}
                              className="flex w-full items-center gap-2 rounded-lg px-3 py-2 text-left text-sm text-ui-text hover:bg-ui-subtle focus-visible:outline-2 focus-visible:outline-ui-primary disabled:opacity-50"
                            >
                              <RotateCcw className="h-4 w-4" /> Réactiver
                              l’entreprise
                            </button>
                          )}
                          {isOwner && !isClosed && (
                            <button
                              type="button"
                              disabled={isActionPending}
                              onClick={() =>
                                isClosed
                                  ? void handleOwnedAction(company)
                                  : setCompanyToClose(company)
                              }
                              className="flex w-full items-center gap-2 rounded-lg px-3 py-2 text-left text-sm text-ui-text hover:bg-ui-subtle focus-visible:outline-2 focus-visible:outline-ui-primary disabled:opacity-50"
                            >
                              {isClosed ? (
                                <RotateCcw className="h-4 w-4" />
                              ) : (
                                <Power className="h-4 w-4" />
                              )}
                              {isClosed
                                ? "Réactiver l’entreprise"
                                : "Fermer l’entreprise"}
                            </button>
                          )}
                          {!isActive && (
                            <button
                              type="button"
                              disabled={isActionPending}
                              onClick={() =>
                                void handleVisibilityAction(company)
                              }
                              className="flex w-full items-center gap-2 rounded-lg px-3 py-2 text-left text-sm text-ui-text hover:bg-ui-subtle focus-visible:outline-2 focus-visible:outline-ui-primary disabled:opacity-50"
                            >
                              {company.isHidden ? (
                                <Eye className="h-4 w-4" />
                              ) : (
                                <EyeOff className="h-4 w-4" />
                              )}
                              {company.isHidden
                                ? "Démasquer l’entreprise"
                                : "Masquer l’entreprise"}
                            </button>
                          )}
                        </div>
                      )}
                    </div>
                  </div>
                  <div className="mt-5 grid grid-cols-2 gap-2 border-t border-ui-border pt-4 min-[400px]:flex min-[400px]:flex-wrap">
                    <button
                      type="button"
                      onClick={() => void handleSelect(company.id)}
                      disabled={isActive || company.isHidden}
                      className={`col-span-2 min-h-10 rounded-ui-control px-3 py-2 text-sm font-semibold transition-colors disabled:cursor-default min-[400px]:w-auto ${isActive ? "bg-ui-primary-soft text-ui-primary" : "bg-ui-primary text-white enabled:hover:bg-ui-primary-hover disabled:opacity-50"}`}
                    >
                      {isActive
                        ? "Entreprise active"
                        : "Utiliser cette entreprise"}
                    </button>
                    {isOwner && (
                      <Link
                        href={`/my-companies/${company.id}`}
                        className="inline-flex min-h-10 items-center justify-center gap-1 rounded-ui-control border border-ui-border px-3 py-2 text-sm font-medium text-ui-text hover:bg-ui-subtle focus-visible:outline-2 focus-visible:outline-ui-primary"
                      >
                        <Eye className="h-4 w-4" /> Voir
                      </Link>
                    )}
                    {!isClosed && isOwner && (
                      <button
                        type="button"
                        onClick={() => setCompanyToDelete(company)}
                        className="inline-flex min-h-10 items-center justify-center gap-1 rounded-ui-control border border-ui-danger/30 px-3 py-2 text-sm font-medium text-ui-danger hover:bg-ui-danger-soft focus-visible:outline-2 focus-visible:outline-ui-danger"
                      >
                        <Trash2 className="h-4 w-4" /> Supprimer
                      </button>
                    )}
                  </div>
                </li>
              );
            })}
          </ul>
          {hiddenCompanies.length > 0 && (
            <section className="mt-8 border-t border-ui-border pt-8">
              <button
                type="button"
                onClick={() => setShowHiddenCompanies((current) => !current)}
                className="flex w-full items-center justify-between rounded-ui-control border border-ui-border bg-ui-surface px-4 py-3 text-left text-sm font-semibold text-ui-text shadow-ui-card hover:bg-ui-subtle focus-visible:outline-2 focus-visible:outline-ui-primary"
              >
                <span>Entreprises masquées ({hiddenCompanies.length})</span>
                {showHiddenCompanies ? (
                  <ChevronDown className="h-4 w-4" />
                ) : (
                  <ChevronRight className="h-4 w-4" />
                )}
              </button>
              {showHiddenCompanies && (
                <ul className="mt-4 grid min-w-0 gap-4 lg:grid-cols-2">
                  {hiddenCompanies.map((company) => {
                    const isActive = company.id === activeCompanyId;
                    const isOwner = company.ownerId === user?.id;
                    const isMenuOpen = openMenuCompanyId === company.id;
                    const isClosed = company.status === "CLOSED";
                    return (
                      <li
                        key={company.id}
                        className={`min-w-0 rounded-ui-card border p-4 shadow-ui-card sm:p-5 ${isClosed ? "border-ui-danger/20 bg-ui-danger-soft/30" : "border-ui-border bg-ui-subtle"} ${isActive ? "ring-1 ring-ui-primary/40" : ""}`}
                      >
                        <div className="relative min-w-0 pr-10">
                          <div className="flex min-w-0 gap-3">
                            <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-ui-control bg-ui-primary-soft text-ui-primary">
                              <Building2 className="h-5 w-5" aria-hidden="true" />
                            </div>
                            <div className="min-w-0">
                              <h2 className="break-words font-title font-semibold text-ui-text">
                                {company.name}
                              </h2>
                              <p className="truncate text-sm text-ui-secondary" title={company.email}>
                                {company.email}
                              </p>
                              <p className="mt-1 break-words text-sm text-ui-secondary">
                                {company.city}, {company.country}
                              </p>
                              {isClosed && (
                                <span className="mt-2 inline-flex rounded-full bg-ui-danger-soft px-2 py-1 text-xs font-semibold text-ui-danger">
                                  Fermée
                                </span>
                              )}
                            </div>
                          </div>
                          <div className="absolute right-0 top-0">
                            <button
                              type="button"
                              aria-label={`Actions pour ${company.name}`}
                              aria-expanded={isMenuOpen}
                              onClick={() =>
                                setOpenMenuCompanyId(
                                  isMenuOpen ? null : company.id,
                                )
                              }
                              className="rounded-ui-control p-2 text-ui-secondary hover:bg-ui-surface hover:text-ui-text focus-visible:outline-2 focus-visible:outline-ui-primary"
                            >
                              <EllipsisVertical className="h-5 w-5" />
                            </button>
                            {isMenuOpen && (
                              <div className="absolute right-0 top-full z-20 mt-1 w-56 max-w-[calc(100vw-3rem)] rounded-ui-control border border-ui-border bg-ui-surface p-1 shadow-ui-popover">
                                {isOwner && isClosed && (
                                  <button
                                    type="button"
                                    disabled={isActionPending}
                                    onClick={() =>
                                      void handleOwnedAction(company)
                                    }
                                    className="flex w-full items-center gap-2 rounded-lg px-3 py-2 text-left text-sm text-ui-text hover:bg-ui-subtle focus-visible:outline-2 focus-visible:outline-ui-primary disabled:opacity-50"
                                  >
                                    <RotateCcw className="h-4 w-4" /> Réactiver
                                    l’entreprise
                                  </button>
                                )}
                                {isOwner && !isClosed && (
                                  <button
                                    type="button"
                                    disabled={isActionPending}
                                    onClick={() => setCompanyToClose(company)}
                                    className="flex w-full items-center gap-2 rounded-lg px-3 py-2 text-left text-sm text-ui-text hover:bg-ui-subtle focus-visible:outline-2 focus-visible:outline-ui-primary disabled:opacity-50"
                                  >
                                    <Power className="h-4 w-4" /> Fermer
                                    l’entreprise
                                  </button>
                                )}
                                <button
                                  type="button"
                                  disabled={isActionPending}
                                  onClick={() =>
                                    void handleVisibilityAction(company)
                                  }
                                  className="flex w-full items-center gap-2 rounded-lg px-3 py-2 text-left text-sm text-ui-text hover:bg-ui-subtle focus-visible:outline-2 focus-visible:outline-ui-primary disabled:opacity-50"
                                >
                                  <Eye className="h-4 w-4" /> Démasquer
                                  l’entreprise
                                </button>
                              </div>
                            )}
                          </div>
                        </div>
                      </li>
                    );
                  })}
                </ul>
              )}
            </section>
          )}
        </>
      )}

      {companyToDelete && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center overflow-y-auto bg-slate-950/40 p-3 backdrop-blur-sm sm:p-4"
          role="dialog"
          aria-modal="true"
          aria-labelledby="delete-company-title"
        >
          <div className="my-auto max-h-[calc(100dvh-1.5rem)] w-full max-w-md overflow-y-auto rounded-ui-card border border-ui-border bg-ui-surface p-5 shadow-ui-popover sm:p-6">
            <h2
              id="delete-company-title"
              className="font-title text-xl font-semibold text-ui-text"
            >
              Supprimer cette entreprise ?
            </h2>
            <p className="mt-3 text-sm text-ui-secondary">
              Vous allez supprimer « {companyToDelete.name} ». Cette action est
              irréversible. Les entreprises ayant déjà des factures ne peuvent
              pas être supprimées.
            </p>
            <div className="mt-6 flex flex-col-reverse gap-3 sm:flex-row sm:justify-end">
              <button
                type="button"
                disabled={isDeleting}
                onClick={() => setCompanyToDelete(null)}
                className="min-h-10 rounded-ui-control border border-ui-border px-4 py-2 text-sm font-semibold text-ui-text hover:bg-ui-subtle disabled:opacity-50"
              >
                Annuler
              </button>
              <button
                type="button"
                disabled={isDeleting}
                onClick={() => void handleDelete()}
                className="min-h-10 rounded-ui-control bg-ui-danger px-4 py-2 text-sm font-semibold text-white hover:brightness-90 disabled:cursor-not-allowed disabled:opacity-50"
              >
                {isDeleting ? "Suppression…" : "Supprimer définitivement"}
              </button>
            </div>
          </div>
        </div>
      )}

      {companyToClose && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center overflow-y-auto bg-slate-950/40 p-3 backdrop-blur-sm sm:p-4"
          role="dialog"
          aria-modal="true"
          aria-labelledby="close-company-title"
        >
          <div className="my-auto max-h-[calc(100dvh-1.5rem)] w-full max-w-md overflow-y-auto rounded-ui-card border border-ui-border bg-ui-surface p-5 shadow-ui-popover sm:p-6">
            <h2
              id="close-company-title"
              className="font-title text-xl font-semibold text-ui-text"
            >
              Fermer cette entreprise ?
            </h2>
            <p className="mt-3 text-sm text-ui-secondary">
              Les informations et documents émis seront conservés pour
              consultation, mais toute nouvelle activité sera bloquée.
            </p>
            <label
              htmlFor="closingReason"
              className="mt-5 block text-sm font-semibold text-ui-text"
            >
              Motif de fermeture
            </label>
            <textarea
              id="closingReason"
              value={closingReason}
              onChange={(event) => setClosingReason(event.target.value)}
              rows={4}
              placeholder="Ex. cessation d’activité"
              className="mt-2 w-full rounded-ui-control border border-ui-border bg-ui-surface px-3 py-2 text-sm text-ui-text outline-none focus:border-ui-primary focus:ring-2 focus:ring-ui-primary/15"
            />
            <div className="mt-6 flex flex-col-reverse gap-3 sm:flex-row sm:justify-end">
              <button
                type="button"
                disabled={isActionPending}
                onClick={() => {
                  setCompanyToClose(null);
                  setClosingReason("");
                }}
                className="min-h-10 rounded-ui-control border border-ui-border px-4 py-2 text-sm font-semibold text-ui-text hover:bg-ui-subtle disabled:opacity-50"
              >
                Annuler
              </button>
              <button
                type="button"
                disabled={isActionPending || !closingReason.trim()}
                onClick={() => void handleClose()}
                className="min-h-10 rounded-ui-control bg-ui-danger px-4 py-2 text-sm font-semibold text-white hover:brightness-90 disabled:cursor-not-allowed disabled:opacity-50"
              >
                {isActionPending ? "Fermeture…" : "Confirmer la fermeture"}
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}

export default MyCompanies;
