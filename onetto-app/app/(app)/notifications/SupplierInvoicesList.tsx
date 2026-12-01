import type { SupplierInvoice } from "@/lib/notifications/notifications";
import SupplierInvoiceDownloadMenu, { type SupplierInvoiceDownloadFormat } from "./SupplierInvoiceDownloadMenu";

function amount(invoice: SupplierInvoice) {
  return `${Number(invoice.totalIncludingTax).toFixed(2)} ${invoice.currencyCode}`;
}

export default function SupplierInvoicesList({
  items,
  downloadingInvoiceId,
  onDownload,
}: {
  items: SupplierInvoice[];
  downloadingInvoiceId: string | null;
  onDownload: (invoice: SupplierInvoice, format: SupplierInvoiceDownloadFormat) => void;
}) {
  function downloadMenu(invoice: SupplierInvoice) {
    return (
      <SupplierInvoiceDownloadMenu
        invoiceNumber={invoice.invoiceNumber ?? invoice.id}
        originalContentType={invoice.originalContentType}
        busy={downloadingInvoiceId === invoice.id}
        onDownload={(format) => onDownload(invoice, format)}
      />
    );
  }

  return (
    <>
      <div className="space-y-3 xl:hidden">
        {items.map((invoice) => (
          <article key={invoice.id} className="rounded-ui-card border border-ui-border bg-ui-surface p-4 shadow-ui-card">
            <div className="flex flex-wrap items-start justify-between gap-3">
              <div>
                <p className="font-semibold text-ui-text">{invoice.supplierName ?? "Fournisseur inconnu"}</p>
                <p className="mt-1 text-sm text-ui-secondary">{invoice.invoiceNumber ?? "—"}</p>
              </div>
              <p className="font-semibold text-ui-text">{amount(invoice)}</p>
            </div>
            <div className="mt-3 flex flex-wrap items-center justify-between gap-2 border-t border-ui-border pt-3 text-xs text-ui-secondary">
              <span>Émise le {invoice.issuedAt ? new Date(invoice.issuedAt).toLocaleDateString("fr-FR") : "—"}</span>
              {downloadMenu(invoice)}
            </div>
          </article>
        ))}
      </div>
      <div className="hidden rounded-ui-card border border-ui-border bg-ui-surface shadow-ui-card xl:block">
        <table className="w-full text-left text-sm">
          <thead className="bg-ui-subtle text-ui-secondary">
            <tr>
              <th className="p-3 font-medium">Fournisseur</th>
              <th className="p-3 font-medium">Facture</th>
              <th className="p-3 font-medium">Émise le</th>
              <th className="p-3 text-right font-medium">Total TTC</th>
              <th className="p-3"><span className="sr-only">Télécharger</span></th>
            </tr>
          </thead>
          <tbody>
            {items.map((invoice) => (
              <tr key={invoice.id} className="border-t border-ui-border">
                <td className="p-3 font-medium text-ui-text">{invoice.supplierName ?? "Fournisseur inconnu"}</td>
                <td className="p-3">{invoice.invoiceNumber ?? "—"}</td>
                <td className="p-3">{invoice.issuedAt ? new Date(invoice.issuedAt).toLocaleDateString("fr-FR") : "—"}</td>
                <td className="p-3 text-right">{amount(invoice)}</td>
                <td className="p-3 text-right">{downloadMenu(invoice)}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </>
  );
}
