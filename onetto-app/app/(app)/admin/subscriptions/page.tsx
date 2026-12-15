import Link from "next/link";
import { subscriptionPlanLabel } from "@/lib/subscription/plan-labels";
import { apiServer } from "@/lib/api-server";
import { AdminSubscriptionRowActions } from "../AdminResourceActions";
import { AdminMobileCard, AdminMobileCardField } from "../AdminMobileCard";
import AdminListControls, {
  AdminSearchParams,
  getAdminListState,
} from "@/app/components/AdminListControls";

type Subscriptions = {
  items: Array<{
    userId: string;
    subscriptionPlan: string;
    isActive: boolean;
    customerId: string | null;
    subscriptionId: string | null;
    pendingSubscriptionPlan: string | null;
    pendingPlanEffectiveAt: string | null;
    user: {
      firstname: string;
      lastname: string;
      email: string;
      closedAt: string | null;
      appUserRole: "SUPERADMIN" | "ADMIN" | "USER";
    };
  }>;
  pagination: {
    page: number;
    pageSize: number;
    total: number;
    totalPages: number;
  };
};
export default async function AdminSubscriptionsPage({
  searchParams,
}: {
  searchParams: Promise<AdminSearchParams>;
}) {
  const params = await searchParams;
  const { query, page } = getAdminListState(params);
  const response = await apiServer<Subscriptions>(
    `api/admin/subscriptions?${new URLSearchParams({ q: query, page: String(page) })}`,
  );
  if (!response.ok) return <p>Accès administrateur requis.</p>;
  return (
    <section className="min-w-0 rounded-ui-card border border-ui-border bg-ui-surface">
      <header className="border-b border-ui-border p-4 sm:p-5">
        <h2 className="font-title text-lg font-semibold">
          Abonnements ({response.data.pagination.total})
        </h2>
        <p className="mt-1 text-sm text-zinc-500">
          Modifiez l’offre depuis la fiche utilisateur. Les changements payants
          sont traités par Stripe.
        </p>
      </header>
      <AdminListControls
        path="/admin/subscriptions"
        searchParams={params}
        pagination={response.data.pagination}
        placeholder="Utilisateur, e-mail ou identifiant Stripe"
        label="Abonnements"
      />
      {response.data.items.length === 0 && <p className="p-5 text-center text-sm text-ui-secondary">Aucun abonnement trouvé.</p>}
      <ul className="grid gap-3 p-3 sm:p-5 md:grid-cols-2 xl:hidden">
        {response.data.items.map((subscription) => (
          <AdminMobileCard
            key={subscription.userId}
            title={<Link className="hover:text-primary" href={`/admin/users/${subscription.userId}`}>{subscription.user.firstname} {subscription.user.lastname}</Link>}
            subtitle={subscription.user.email}
            action={<AdminSubscriptionRowActions subscription={subscription} presentation="menu" />}
          >
            <AdminMobileCardField label="Offre">{subscriptionPlanLabel(subscription.subscriptionPlan)}</AdminMobileCardField>
            <AdminMobileCardField label="Statut">{subscription.isActive ? "Actif" : "Inactif"}</AdminMobileCardField>
            {subscription.pendingSubscriptionPlan && <AdminMobileCardField label="Changement prévu">{subscriptionPlanLabel(subscription.pendingSubscriptionPlan)}</AdminMobileCardField>}
            {subscription.subscriptionId && <AdminMobileCardField label="Stripe"><span className="font-mono font-normal">{subscription.subscriptionId}</span></AdminMobileCardField>}
          </AdminMobileCard>
        ))}
      </ul>
      <div className="hidden overflow-x-auto xl:block">
        <table className="w-full text-left text-sm">
          <thead className="bg-zinc-50 text-zinc-500">
            <tr>
              <th className="p-4">Utilisateur</th>
              <th className="p-4">Plan</th>
              <th className="p-4">Statut</th>
              <th className="p-4">Modification programmée</th>
              <th className="p-4">Stripe</th>
              <th className="p-4 text-right">Actions</th>
            </tr>
          </thead>
          <tbody>
            {response.data.items.map((subscription) => (
              <tr
                key={subscription.userId}
                className="border-t border-zinc-100"
              >
                <td className="p-4 font-medium">
                  <Link
                    className="hover:text-primary"
                    href={`/admin/users/${subscription.userId}`}
                  >
                    {subscription.user.firstname} {subscription.user.lastname}
                  </Link>
                  <p className="text-xs text-zinc-500">
                    {subscription.user.email}
                  </p>
                </td>
                <td className="p-4">
                  {subscriptionPlanLabel(subscription.subscriptionPlan)}
                </td>
                <td className="p-4">
                  {subscription.isActive ? "Actif" : "Inactif"}
                </td>
                <td className="p-4">
                  {subscription.pendingSubscriptionPlan
                    ? subscriptionPlanLabel(
                        subscription.pendingSubscriptionPlan,
                      )
                    : "—"}
                </td>
                <td className="p-4 font-mono text-xs text-zinc-500">
                  {subscription.subscriptionId ?? "—"}
                </td>
                <td className="p-4">
                  <AdminSubscriptionRowActions subscription={subscription} />
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </section>
  );
}
