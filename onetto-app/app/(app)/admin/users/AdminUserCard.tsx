import Link from "next/link";
import { subscriptionPlanLabel } from "@/lib/subscription/plan-labels";
import { AdminUserRowActions } from "../AdminResourceActions";
import type { AdminUserListItem } from "./admin-user-types";

export default function AdminUserCard({ user }: { user: AdminUserListItem }) {
  const name = `${user.firstname} ${user.lastname}`;
  const initials = [user.firstname, user.lastname]
    .map((part) => part.trim()[0])
    .filter(Boolean)
    .join("")
    .toUpperCase();
  const accountStatus = user.closedAt
    ? "Fermé"
    : user.bannedAt
      ? "Désactivé"
      : "Actif";

  return (
    <li className="relative min-w-0 rounded-ui-card border border-ui-border bg-ui-surface p-4 shadow-ui-card">
      <div className="flex min-w-0 items-start gap-3">
        <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-full bg-ui-primary-soft text-xs font-semibold text-ui-primary" aria-hidden="true">
          {initials || "?"}
        </span>
        <div className="min-w-0 flex-1">
          <Link href={`/admin/users/${user.id}`} className="font-title text-sm font-semibold leading-5 text-ui-text underline-offset-4 hover:text-ui-primary hover:underline focus-visible:outline-2 focus-visible:outline-ui-primary">
            {name}
          </Link>
          <p className="mt-0.5 text-xs leading-5 text-ui-secondary [overflow-wrap:anywhere]">
            {user.email}
          </p>
        </div>
        <AdminUserRowActions user={user} presentation="menu" />
      </div>

      <div className="mt-3 flex flex-wrap items-center gap-1.5">
        {user.appUserRole !== "USER" && (
          <span className="rounded-full bg-ui-primary-soft px-2 py-0.5 text-[11px] font-semibold text-ui-primary">
            {user.appUserRole === "SUPERADMIN" ? "Super admin" : "Admin"}
          </span>
        )}
        <span className={`rounded-full px-2 py-0.5 text-[11px] font-semibold ${accountStatus === "Actif" ? "bg-ui-success-soft text-ui-success" : "bg-ui-danger-soft text-ui-danger"}`}>
          {accountStatus}
        </span>
      </div>

      <dl className="mt-3 grid grid-cols-2 gap-3 border-t border-ui-border pt-3 text-xs">
        <div className="min-w-0">
          <dt className="text-ui-secondary">Abonnement</dt>
          <dd className="mt-1 break-words font-medium text-ui-text">
            {subscriptionPlanLabel(user.subscription?.subscriptionPlan)}
          </dd>
        </div>
        <div className="min-w-0">
          <dt className="text-ui-secondary">Entreprises</dt>
          <dd className="mt-1 font-medium text-ui-text">{user._count.ownedCompanies}</dd>
        </div>
      </dl>
    </li>
  );
}
