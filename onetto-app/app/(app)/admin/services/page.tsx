import { apiServer } from "@/lib/api-server";
import { AdminServiceRowActions } from "../AdminResourceActions";
import { AdminMobileCard, AdminMobileCardField } from "../AdminMobileCard";
import AdminListControls, {
  AdminSearchParams,
  getAdminListState,
} from "@/app/components/AdminListControls";

type Services = {
  items: Array<{
    id: string;
    name: string;
    description: string;
    category: string;
    unitPrice: number;
    unit: string;
    taxRate: number | null;
    company: { name: string; status: string };
  }>;
  pagination: {
    page: number;
    pageSize: number;
    total: number;
    totalPages: number;
  };
};
export default async function AdminServicesPage({
  searchParams,
}: {
  searchParams: Promise<AdminSearchParams>;
}) {
  const params = await searchParams;
  const { query, page } = getAdminListState(params);
  const response = await apiServer<Services>(
    `api/admin/services?${new URLSearchParams({ q: query, page: String(page) })}`,
  );
  if (!response.ok) return <p>Accès administrateur requis.</p>;
  return (
    <section className="min-w-0 rounded-ui-card border border-ui-border bg-ui-surface">
      <header className="border-b border-ui-border p-4 sm:p-5">
        <h2 className="font-title text-lg font-semibold">
          Prestations ({response.data.pagination.total})
        </h2>
      </header>
      <AdminListControls
        path="/admin/services"
        searchParams={params}
        pagination={response.data.pagination}
        placeholder="Prestation, catégorie ou entreprise"
        label="Prestations"
      />
      {response.data.items.length === 0 && <p className="p-5 text-center text-sm text-ui-secondary">Aucune prestation trouvée.</p>}
      <ul className="grid gap-3 p-3 sm:p-5 md:grid-cols-2 xl:hidden">
        {response.data.items.map((service) => (
          <AdminMobileCard
            key={service.id}
            title={service.name}
            subtitle={service.company.name}
            action={<AdminServiceRowActions service={service} presentation="menu" />}
          >
            <AdminMobileCardField label="Catégorie">{service.category}</AdminMobileCardField>
            <AdminMobileCardField label="Prix unitaire">{service.unitPrice.toLocaleString("fr-FR", { style: "currency", currency: "EUR" })} / {service.unit}</AdminMobileCardField>
            <AdminMobileCardField label="TVA">{service.taxRate ?? 0} %</AdminMobileCardField>
          </AdminMobileCard>
        ))}
      </ul>
      <div className="hidden overflow-x-auto xl:block">
        <table className="w-full text-left text-sm">
          <thead className="bg-zinc-50 text-zinc-500">
            <tr>
              <th className="p-4">Entreprise</th>
              <th className="p-4">Nom</th>
              <th className="p-4">Catégorie</th>
              <th className="p-4">Prix unitaire</th>
              <th className="p-4">TVA</th>
              <th className="p-4 text-right">Actions</th>
            </tr>
          </thead>
          <tbody>
            {response.data.items.map((service) => (
              <tr key={service.id} className="border-t border-zinc-100">
                <td className="p-4">{service.company.name}</td>
                <td className="p-4 font-medium">{service.name}</td>
                <td className="p-4">{service.category}</td>
                <td className="p-4">
                  {service.unitPrice.toLocaleString("fr-FR", {
                    style: "currency",
                    currency: "EUR",
                  })}{" "}
                  / {service.unit}
                </td>
                <td className="p-4">{service.taxRate ?? 0} %</td>
                <td className="p-4">
                  <AdminServiceRowActions service={service} />
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </section>
  );
}
