import { apiServer } from "@/lib/api-server";
import AdminListControls, {
  AdminSearchParams,
  getAdminListState,
} from "@/app/components/AdminListControls";

type Paginated<T> = {
  items: T[];
  pagination: {
    page: number;
    pageSize: number;
    total: number;
    totalPages: number;
  };
};

type System = {
  webhooks: Paginated<{
    id: string;
    provider: string;
    providerEventId: string;
    processedAt: string;
  }>;
  audits: Paginated<{
    id: string;
    action: string;
    targetType: string;
    targetId: string;
    createdAt: string;
    adminUser: { email: string };
  }>;
};
export default async function AdminSystemPage({
  searchParams,
}: {
  searchParams: Promise<AdminSearchParams>;
}) {
  const params = await searchParams;
  const webhooks = getAdminListState(params, "webhooksQ", "webhooksPage");
  const audits = getAdminListState(params, "auditsQ", "auditsPage");
  const response = await apiServer<System>(
    `api/admin/system?${new URLSearchParams({
      webhooksQ: webhooks.query,
      webhooksPage: String(webhooks.page),
      auditsQ: audits.query,
      auditsPage: String(audits.page),
    })}`,
  );
  if (!response.ok) return <p>Accès administrateur requis.</p>;
  return (
    <div className="space-y-4">
      <p className="text-sm text-zinc-600">
        Les webhooks et les actions administrateur sont des journaux conservés
        en lecture seule.
      </p>
      <div className="grid min-w-0 gap-4 xl:grid-cols-2">
        <Section title="Webhooks traités">
          <AdminListControls
            path="/admin/system"
            searchParams={params}
            pagination={response.data.webhooks.pagination}
            placeholder="Fournisseur ou référence d’événement"
            label="Webhooks"
            queryKey="webhooksQ"
            pageKey="webhooksPage"
          />
          <ul className="space-y-2">
            {response.data.webhooks.items.length === 0 && (
              <li className="py-3 text-sm text-zinc-500">
                Aucun webhook trouvé.
              </li>
            )}
            {response.data.webhooks.items.map((event) => (
              <li
                key={`${event.provider}-${event.id}`}
                className="min-w-0 rounded-ui-card border border-ui-border p-3 text-sm"
              >
                <strong className="block text-ui-text">{event.provider}</strong>
                <span className="mt-1 block font-mono text-xs text-ui-secondary [overflow-wrap:anywhere]">
                  {event.providerEventId}
                </span>
                <span className="mt-1 block text-xs text-ui-secondary">{new Date(event.processedAt).toLocaleString("fr-FR")}</span>
              </li>
            ))}
          </ul>
        </Section>
        <Section title="Actions administrateur">
          <AdminListControls
            path="/admin/system"
            searchParams={params}
            pagination={response.data.audits.pagination}
            placeholder="Action, cible ou e-mail admin"
            label="Actions administrateur"
            queryKey="auditsQ"
            pageKey="auditsPage"
          />
          <ul className="space-y-2">
            {response.data.audits.items.length === 0 && (
              <li className="py-3 text-sm text-zinc-500">
                Aucune action trouvée.
              </li>
            )}
            {response.data.audits.items.map((audit) => (
              <li key={audit.id} className="min-w-0 rounded-ui-card border border-ui-border p-3 text-sm">
                <strong className="block break-words text-ui-text">{audit.action}</strong>
                <span className="mt-1 block text-xs text-ui-secondary [overflow-wrap:anywhere]">
                  par {audit.adminUser.email}
                </span>
                <span className="mt-1 block text-xs text-ui-secondary [overflow-wrap:anywhere]">{audit.targetType} · {audit.targetId}</span>
              </li>
            ))}
          </ul>
        </Section>
      </div>
    </div>
  );
}
function Section({
  title,
  children,
}: {
  title: string;
  children: React.ReactNode;
}) {
  return (
    <section className="min-w-0 rounded-ui-card border border-ui-border bg-ui-surface p-4 sm:p-5">
      <h2 className="font-title text-lg font-semibold">{title}</h2>
      <div className="mt-3">{children}</div>
    </section>
  );
}
