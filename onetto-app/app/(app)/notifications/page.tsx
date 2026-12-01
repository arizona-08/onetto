"use client";

import { Bell, FileInput, Inbox } from "lucide-react";
import { useCallback, useEffect, useState } from "react";
import { useActiveCompany } from "@/app/components/context/ActiveCompanyContext";
import { useToast } from "@/app/components/context/ToastContext";
import { usePaginatedList } from "@/app/components/hooks/usePaginatedList";
import ListPagination from "@/app/components/molecules/ListPagination";
import ListSearchField from "@/app/components/molecules/ListSearchField";
import ListStatus from "@/app/components/molecules/ListStatus";
import {
  type AppNotification,
  downloadSupplierInvoice,
  getNotifications,
  getSupplierInvoices,
  markNotificationRead,
  type SupplierInvoice,
  synchronizeSupplierInvoices,
} from "@/lib/notifications/notifications";
import NotificationsList from "./NotificationsList";
import SupplierInvoicesList from "./SupplierInvoicesList";
import type { SupplierInvoiceDownloadFormat } from "./SupplierInvoiceDownloadMenu";

type View = "notifications" | "supplier-invoices";

export default function NotificationsPage() {
  const [view, setView] = useState<View>("notifications");
  const [isSynchronizing, setIsSynchronizing] = useState(false);
  const [downloadingInvoiceId, setDownloadingInvoiceId] = useState<string | null>(null);
  const { activeCompany } = useActiveCompany();
  const companyId = activeCompany?.id ?? null;
  const { showToast } = useToast();

  const loadNotifications = useCallback(
    (query: string, page: number, signal: AbortSignal) => getNotifications(query, page, signal),
    [],
  );
  const loadInvoices = useCallback(
    (query: string, page: number, signal: AbortSignal) => getSupplierInvoices(companyId!, query, page, signal),
    [companyId],
  );
  const notifications = usePaginatedList(loadNotifications, view === "notifications");
  const invoices = usePaginatedList(loadInvoices, view === "supplier-invoices" && Boolean(companyId), companyId ?? "");

  useEffect(() => {
    if (new URLSearchParams(window.location.search).get("view") === "supplier-invoices") {
      queueMicrotask(() => setView("supplier-invoices"));
    }
  }, []);

  async function synchronize() {
    if (!companyId) return;
    setIsSynchronizing(true);
    const response = await synchronizeSupplierInvoices(companyId);
    setIsSynchronizing(false);
    if (response.ok) {
      invoices.reload();
      showToast("Factures fournisseurs synchronisées.", "success");
    } else {
      showToast(typeof response.error.message === "string" ? response.error.message : "La synchronisation a échoué.", "error");
    }
  }

  async function download(invoice: SupplierInvoice, format: SupplierInvoiceDownloadFormat) {
    if (!companyId) return;
    setDownloadingInvoiceId(invoice.id);
    const response = await downloadSupplierInvoice(companyId, invoice.id, format);
    setDownloadingInvoiceId(null);
    if (response.ok) {
      showToast("Facture téléchargée.", "success");
    } else {
      showToast(typeof response.error.message === "string" ? response.error.message : "Impossible de télécharger la facture.", "error");
    }
  }

  async function open(notification: AppNotification) {
    if (!notification.readAt) {
      const response = await markNotificationRead(notification.id);
      if (response.ok) {
        notifications.setItems((all) => all.map((item) =>
          item.id === notification.id ? { ...item, readAt: new Date().toISOString() } : item,
        ));
      }
    }
    if (notification.href) window.location.assign(notification.href);
  }

  const list = view === "notifications" ? notifications : invoices;
  const label = view === "notifications" ? "des notifications" : "des factures fournisseurs";

  return (
    <main className="mx-auto w-full max-w-5xl p-5 sm:p-8">
      <h1 className="font-title text-2xl font-semibold text-ui-text">Centre de notifications</h1>
      <p className="mt-1 text-sm text-ui-secondary">Suivez votre activité et vos factures fournisseurs.</p>
      <div className="mt-6 flex gap-2 border-b border-ui-border">
        <button
          type="button"
          aria-pressed={view === "notifications"}
          onClick={() => setView("notifications")}
          className={`flex items-center gap-2 border-b-2 px-4 py-3 text-sm font-medium focus-visible:outline-2 focus-visible:outline-primary ${view === "notifications" ? "border-primary text-primary" : "border-transparent text-ui-secondary hover:text-ui-text"}`}
        >
          <Bell className="h-4 w-4" aria-hidden="true" /> Notifications
        </button>
        <button
          type="button"
          aria-pressed={view === "supplier-invoices"}
          onClick={() => setView("supplier-invoices")}
          className={`flex items-center gap-2 border-b-2 px-4 py-3 text-sm font-medium focus-visible:outline-2 focus-visible:outline-primary ${view === "supplier-invoices" ? "border-primary text-primary" : "border-transparent text-ui-secondary hover:text-ui-text"}`}
        >
          <FileInput className="h-4 w-4" aria-hidden="true" /> Factures fournisseurs
        </button>
      </div>

      <section className="mt-5 space-y-5" aria-label={label} aria-busy={list.loading}>
        <div className="flex flex-wrap items-center justify-between gap-3">
          <ListSearchField
            label={`Rechercher ${label}`}
            placeholder={view === "notifications" ? "Titre ou contenu d’une notification" : "Fournisseur ou numéro de facture"}
            value={list.query}
            onChange={list.setQuery}
          />
          {view === "supplier-invoices" && (
            <button
              type="button"
              onClick={() => void synchronize()}
              disabled={!companyId || isSynchronizing}
              className="rounded-ui-control bg-primary px-4 py-2.5 text-sm font-semibold text-white transition-colors hover:bg-primary-hover focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-primary disabled:cursor-not-allowed disabled:opacity-60"
            >
              {isSynchronizing ? "Import…" : "Importer depuis SuperPDP"}
            </button>
          )}
        </div>

        {view === "notifications" ? (
          notifications.error ? (
            <ListStatus icon={<Bell />} message={notifications.error} onRetry={notifications.reload} />
          ) : notifications.loading ? (
            <ListStatus icon={<Bell />} message="Chargement des notifications…" />
          ) : notifications.items.length ? (
            <NotificationsList items={notifications.items} onOpen={(item) => void open(item)} />
          ) : (
            <ListStatus icon={<Bell />} message="Aucune notification trouvée." />
          )
        ) : invoices.error ? (
          <ListStatus icon={<Inbox />} message={invoices.error} onRetry={invoices.reload} />
        ) : !companyId ? (
          <ListStatus icon={<Inbox />} message="Sélectionnez une entreprise pour consulter ses factures fournisseurs." />
        ) : invoices.loading ? (
          <ListStatus icon={<Inbox />} message="Chargement des factures fournisseurs…" />
        ) : invoices.items.length ? (
          <SupplierInvoicesList items={invoices.items} downloadingInvoiceId={downloadingInvoiceId} onDownload={(invoice, format) => void download(invoice, format)} />
        ) : (
          <ListStatus icon={<Inbox />} message="Aucune facture fournisseur trouvée." />
        )}

        <ListPagination label={label} pagination={list.pagination} onPageChange={list.setPage} disabled={list.loading || (view === "supplier-invoices" && !companyId)} />
      </section>
    </main>
  );
}
