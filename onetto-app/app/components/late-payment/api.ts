import { apiClient, buildApiUrl } from "@/lib/api";
export type Settings = {
  custom: number | null;
  minimum: number | null;
  indexed: number | null;
  terms: string;
  canManage: boolean;
};
export const labels = {
  CLAIM: "Réclamer",
  WAIVE: "Renoncer définitivement",
  SETTLE: "Enregistrer un règlement",
  REVERSE: "Annuler cette écriture",
  EMAIL: "Envoyer le décompte",
  PARTIAL: "Règlement partiel du principal",
  CREDIT: "Déduire un avoir",
  EXCLUDE: "Exclure cette facture",
};
export type Action = keyof typeof labels;
export type Summary = {
  client: string;
  state: string;
  asOf: string;
  number: string;
  initial: number;
  remaining: number;
  interest: number;
  fee: number;
  total: number;
  claimed: number;
  collected: number;
  outstanding: number;
  additional: number;
  waived: number;
  closed: boolean;
  review: boolean;
  reason: string;
  day: string;
  days: number;
  due: string;
  revision: string;
  canClaim: boolean;
  canWaive: boolean;
  canAdjust: boolean;
  canRegisterPayment: boolean;
  canResendClaim: boolean;
  canDownloadStatement: boolean;
  canExclude: boolean;
  periods: {
    from: string;
    to: string;
    base: number;
    days: number;
    bps: number;
  }[];
  entries: { day: string; kind: string; cents: number }[];
  history: {
    id: string;
    action: Action;
    cents: number;
    effectiveDay: string;
    reversible: boolean;
    note?: string;
    method?: string;
  }[];
};
export const settings = (id: string, bps?: number | null) =>
  apiClient<Settings>(
    "api/late-payment/settings/" + encodeURIComponent(id),
    bps === undefined ? {} : { method: "PUT", body: JSON.stringify({ bps }) },
  );
const path = (id: string) =>
  "api/late-payment/invoices/" + encodeURIComponent(id);
export const invoiceFees = (id: string, body?: object) =>
  apiClient<Summary>(
    path(id),
    body ? { method: "POST", body: JSON.stringify(body) } : {},
  );
export const download = (id: string, ref: string) =>
  buildApiUrl(
    process.env.NEXT_PUBLIC_API_URL,
    path(id) + "/" + encodeURIComponent(ref),
  );
export const btn =
  "min-h-10 rounded-ui-control border border-ui-border bg-ui-surface px-3 text-sm font-medium text-ui-primary hover:bg-ui-primary-soft disabled:opacity-50";
export const box =
  "mt-4 min-w-0 rounded-ui-card border border-ui-border bg-ui-surface p-4 text-sm text-ui-text shadow-ui-card";
export const money = (n: number) =>
  new Intl.NumberFormat("fr-FR", { style: "currency", currency: "EUR" }).format(
    n / 100,
  );
export function hundredths(value: string) {
  if (!/^\d{1,8}([.,]\d{1,2})?$/.test(value)) return 0;
  const [whole, fraction = ""] = value.split(/[.,]/);
  return Number(whole + fraction.padEnd(2, "0"));
}
