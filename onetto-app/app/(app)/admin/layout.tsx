import type { ReactNode } from "react";
import AdminPageHeader from "@/app/components/AdminPageHeader";

export default function AdminLayout({ children }: { children: ReactNode }) {
  return (
    <div className="min-h-full min-w-0 bg-ui-background p-3 sm:p-6">
      <main className="mx-auto min-w-0 max-w-7xl space-y-5 sm:space-y-6">
        <AdminPageHeader />
        {children}
      </main>
    </div>
  );
}
