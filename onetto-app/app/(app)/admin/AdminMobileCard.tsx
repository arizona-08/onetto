import type { ReactNode } from "react";

export function AdminMobileCard({
  title,
  subtitle,
  action,
  children,
}: {
  title: ReactNode;
  subtitle?: ReactNode;
  action?: ReactNode;
  children: ReactNode;
}) {
  return (
    <li className="relative min-w-0 rounded-ui-card border border-ui-border bg-ui-surface p-4 shadow-ui-card">
      <div className="flex min-w-0 items-start justify-between gap-2">
        <div className="min-w-0 flex-1">
          <div className="break-words font-semibold leading-5 text-ui-text">{title}</div>
          {subtitle && <div className="mt-1 break-words text-xs text-ui-secondary">{subtitle}</div>}
        </div>
        {action}
      </div>
      <dl className="mt-3 space-y-2 border-t border-ui-border pt-3 text-xs">
        {children}
      </dl>
    </li>
  );
}

export function AdminMobileCardField({
  label,
  children,
}: {
  label: string;
  children: ReactNode;
}) {
  return (
    <div className="flex min-w-0 items-start justify-between gap-3">
      <dt className="shrink-0 text-ui-secondary">{label}</dt>
      <dd className="min-w-0 break-words text-right font-medium text-ui-text [overflow-wrap:anywhere]">
        {children}
      </dd>
    </div>
  );
}
