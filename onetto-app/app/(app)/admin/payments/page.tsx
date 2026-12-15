import Link from "next/link";
import { apiServer } from "@/lib/api-server";
import { AdminMobileCard, AdminMobileCardField } from "../AdminMobileCard";
import AdminListControls, {
  AdminSearchParams,
  getAdminListState,
} from "@/app/components/AdminListControls";

type Payments = {
  items: Array<{
    id: string;
    amountInCents: number;
    provider: string;
    providerReference: string;
    status: string;
    createdAt: string;
    invoice: {
      id: string;
      documentNumber: string | null;
      company: { id: string; name: string };
    };
    payByBankPaymentAttempts: Array<{
      providerPaymentId: string;
      failureReason: string | null;
    }>;
  }>;
  pagination: {
    page: number;
    pageSize: number;
    total: number;
    totalPages: number;
  };
};

const paymentStatusLabels: Record<string, string> = {
  PENDING: "En attente",
  PAYMENT_IN_PROGRESS: "En cours",
  SUCCESS: "Payé",
  FAILED: "Échec",
};

export default async function AdminPaymentsPage({
  searchParams,
}: {
  searchParams: Promise<AdminSearchParams>;
}) {
  const params = await searchParams;
  const { query, page } = getAdminListState(params);
  const response = await apiServer<Payments>(
    `api/admin/payments?${new URLSearchParams({ q: query, page: String(page) })}`,
  );
  if (!response.ok) return <p>Accès administrateur requis.</p>;
  return (
    <section className="min-w-0 rounded-ui-card border border-ui-border bg-ui-surface">
      <header className="border-b border-ui-border p-4 sm:p-5">
        <h2 className="font-title text-lg font-semibold">
          Paiements ({response.data.pagination.total})
        </h2>
        <p className="mt-1 text-sm text-zinc-500">
          Vue de diagnostic : les paiements et leur historique ne peuvent pas
          être modifiés ou supprimés depuis cette liste.
        </p>
      </header>
      <AdminListControls
        path="/admin/payments"
        searchParams={params}
        pagination={response.data.pagination}
        placeholder="Référence, facture ou entreprise"
        label="Paiements"
      />
      {response.data.items.length === 0 && <p className="p-5 text-center text-sm text-ui-secondary">Aucun paiement trouvé.</p>}
      <ul className="grid gap-3 p-3 sm:p-5 md:grid-cols-2 xl:hidden">
        {response.data.items.map((payment) => (
          <AdminMobileCard
            key={payment.id}
            title={payment.invoice.documentNumber ?? "Facture"}
            subtitle={<Link className="hover:text-primary" href={`/admin/companies/${payment.invoice.company.id}`}>{payment.invoice.company.name}</Link>}
          >
            <AdminMobileCardField label="Montant">{(payment.amountInCents / 100).toLocaleString("fr-FR", { style: "currency", currency: "EUR" })}</AdminMobileCardField>
            <AdminMobileCardField label="Statut">{paymentStatusLabels[payment.status] ?? payment.status}</AdminMobileCardField>
            <AdminMobileCardField label="Fournisseur">{payment.provider}</AdminMobileCardField>
            <AdminMobileCardField label="Référence"><span className="font-mono font-normal">{payment.providerReference}</span></AdminMobileCardField>
          </AdminMobileCard>
        ))}
      </ul>
      <div className="hidden overflow-x-auto xl:block">
        <table className="w-full text-left text-sm">
          <thead className="bg-zinc-50 text-zinc-500">
            <tr>
              <th className="p-4">Facture</th>
              <th className="p-4">Entreprise</th>
              <th className="p-4">Montant</th>
              <th className="p-4">Provider</th>
              <th className="p-4">Statut</th>
              <th className="p-4">Référence</th>
            </tr>
          </thead>
          <tbody>
            {response.data.items.map((payment) => (
              <tr key={payment.id} className="border-t border-zinc-100">
                <td className="p-4">
                  {payment.invoice.documentNumber ?? "Facture"}
                </td>
                <td className="p-4">
                  <Link
                    className="hover:text-primary"
                    href={`/admin/companies/${payment.invoice.company.id}`}
                  >
                    {payment.invoice.company.name}
                  </Link>
                </td>
                <td className="p-4">
                  {(payment.amountInCents / 100).toLocaleString("fr-FR", {
                    style: "currency",
                    currency: "EUR",
                  })}
                </td>
                <td className="p-4">{payment.provider}</td>
                <td className="p-4">{payment.status}</td>
                <td className="p-4 font-mono text-xs text-zinc-500">
                  {payment.providerReference}
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </section>
  );
}
