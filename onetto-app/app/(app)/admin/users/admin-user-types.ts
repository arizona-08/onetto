export type AdminUserListItem = {
  id: string;
  firstname: string;
  lastname: string;
  email: string;
  appUserRole: "SUPERADMIN" | "ADMIN" | "USER";
  bannedAt: string | null;
  closedAt: string | null;
  subscription: { subscriptionPlan: string; isActive: boolean } | null;
  _count: { ownedCompanies: number };
};
