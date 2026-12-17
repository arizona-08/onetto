import { subscriptionPlanLabel } from "@/lib/subscription/plan-labels";
import { apiServer } from "@/lib/api-server";
import AdminRevenuePanel, {
  type Revenue,
  type RevenuePeriod,
} from "./AdminRevenuePanel";

type Dashboard = {
  users: number;
  owners: number;
  employees: number;
  activeCompanies: number;
  failedPayments: number;
  subscriptions: Array<{ subscriptionPlan: string; _count: number }>;
};

export default async function AdminPage({
  searchParams,
}: {
  searchParams: Promise<{ period?: string }>;
}) {
  const requestedPeriod = (await searchParams).period;
  const period: RevenuePeriod =
    requestedPeriod === "week" || requestedPeriod === "month"
      ? requestedPeriod
      : "year";
  const [dashboard, revenue] = await Promise.all([
    apiServer<Dashboard>("api/admin/dashboard"),
    apiServer<Revenue>(`api/admin/dashboard/revenue?period=${period}`),
  ]);
  if (!dashboard.ok)
    return (
      <p className="rounded-xl border border-red-200 bg-red-50 p-4 text-sm text-red-800">
        Accès administrateur requis.
      </p>
    );

  const metrics = [
    ["Utilisateurs", dashboard.data.users],
    ["Propriétaires", dashboard.data.owners],
    ["Employés", dashboard.data.employees],
    ["Entreprises actives", dashboard.data.activeCompanies],
    ["Paiements en échec", dashboard.data.failedPayments],
  ];
  return (
    <div className="space-y-6">
      <section className="grid grid-cols-2 gap-3 sm:gap-4 xl:grid-cols-5">
        {metrics.map(([label, value]) => (
          <article
            key={String(label)}
            className="min-w-0 rounded-ui-card border border-ui-border bg-ui-surface p-3 sm:p-5"
          >
            <p className="text-xs leading-4 text-ui-secondary sm:text-sm">{label}</p>
            <p className="mt-2 font-title text-xl font-semibold text-ui-text sm:text-3xl">
              {value}
            </p>
          </article>
        ))}
      </section>

      <section className="min-w-0 rounded-ui-card border border-ui-border bg-ui-surface p-4 sm:p-5">
        <h2 className="font-title text-lg font-semibold">Abonnements</h2>
        <div className="mt-4 flex flex-wrap gap-3">
          {dashboard.data.subscriptions.map((item) => (
            <span
              key={item.subscriptionPlan}
              className="rounded-lg bg-primary/10 px-3 py-2 text-sm font-semibold text-primary"
            >
              {subscriptionPlanLabel(item.subscriptionPlan)} · {item._count}
            </span>
          ))}
        </div>
      </section>

      <AdminRevenuePanel
        initialPeriod={period}
        initialRevenue={revenue.ok ? revenue.data : null}
      />
    </div>
  );
}
