import Link from "next/link";
import { subscriptionPlanLabel } from "@/lib/subscription/plan-labels";
import { apiServer } from "@/lib/api-server";
import AdminInviteUser from "./AdminInviteUser";
import { AdminUserRowActions } from "../AdminResourceActions";
import AdminListControls, {
  AdminSearchParams,
  getAdminListState,
} from "@/app/components/AdminListControls";
import AdminUserCard from "./AdminUserCard";
import type { AdminUserListItem } from "./admin-user-types";

type Users = {
  items: AdminUserListItem[];
  pagination: {
    page: number;
    pageSize: number;
    total: number;
    totalPages: number;
  };
};
export default async function AdminUsersPage({
  searchParams,
}: {
  searchParams: Promise<AdminSearchParams>;
}) {
  const params = await searchParams;
  const { query, page } = getAdminListState(params);
  const response = await apiServer<Users>(
    `api/admin/users?${new URLSearchParams({ q: query, page: String(page) })}`,
  );
  if (!response.ok) return <p>Accès administrateur requis.</p>;
  return (
    <section className="min-w-0 rounded-ui-card border border-ui-border bg-ui-surface">
      <header className="flex flex-col gap-3 border-b border-ui-border p-4 sm:flex-row sm:items-center sm:justify-between sm:p-5">
        <h2 className="font-title text-lg font-semibold">
          Utilisateurs ({response.data.pagination.total})
        </h2>
        <AdminInviteUser />
      </header>
      <AdminListControls
        path="/admin/users"
        searchParams={params}
        pagination={response.data.pagination}
        placeholder="Nom ou adresse e-mail"
        label="Utilisateurs"
      />
      {response.data.items.length === 0 ? (
        <p className="p-5 text-center text-sm text-ui-secondary">
          Aucun utilisateur trouvé.
        </p>
      ) : (
        <ul className="grid min-w-0 gap-3 p-3 sm:p-5 md:grid-cols-2 xl:hidden">
          {response.data.items.map((user) => (
            <AdminUserCard key={user.id} user={user} />
          ))}
        </ul>
      )}
      {response.data.items.length > 0 && (
        <div className="hidden overflow-x-auto xl:block">
          <table className="w-full text-left text-sm">
            <thead className="bg-zinc-50 text-zinc-500">
              <tr>
                <th className="p-4">Nom</th>
                <th className="p-4">E-mail</th>
                <th className="p-4">Abonnement</th>
                <th className="p-4">Entreprises</th>
                <th className="p-4 text-right">Actions</th>
              </tr>
            </thead>
            <tbody>
              {response.data.items.map((user) => (
                <tr key={user.id} className="border-t border-zinc-100">
                  <td className="p-4 font-medium">
                    <Link
                      href={`/admin/users/${user.id}`}
                      className="hover:text-primary"
                    >
                      {user.firstname} {user.lastname}
                    </Link>
                    {user.bannedAt && (
                      <span className="ml-2 text-xs text-red-700">BANNI</span>
                    )}
                    {user.appUserRole !== "USER" && (
                      <span className="ml-2 text-xs text-primary">
                        {user.appUserRole}
                      </span>
                    )}
                  </td>
                  <td className="p-4">{user.email}</td>
                  <td className="p-4">
                    {subscriptionPlanLabel(user.subscription?.subscriptionPlan)}
                  </td>
                  <td className="p-4">{user._count.ownedCompanies}</td>
                  <td className="p-4">
                    <AdminUserRowActions user={user} />
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </section>
  );
}
