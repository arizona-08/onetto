"use client";

import { useEffect, useRef, useState } from "react";
import { apiClient } from "@/lib/api";
import AdminRevenueChart from "./AdminRevenueChart";

export type RevenuePeriod = "week" | "month" | "year";

export type Revenue = {
  period: RevenuePeriod;
  currency: "EUR";
  totalCents: number;
  points: Array<{ label: string; amountCents: number }>;
};

const periods: Array<{ value: RevenuePeriod; label: string }> = [
  { value: "week", label: "Semaine" },
  { value: "month", label: "Mois" },
  { value: "year", label: "Année" },
];

const descriptions: Record<RevenuePeriod, string> = {
  week: "depuis lundi",
  month: "depuis le début du mois",
  year: "depuis le début de l’année",
};

const CACHE_DURATION_MS = 5 * 60 * 1000;

type CachedRevenue = { data: Revenue; fetchedAt: number };

function isFresh(entry: CachedRevenue | false | undefined) {
  return Boolean(entry && Date.now() - entry.fetchedAt < CACHE_DURATION_MS);
}

function toCacheEntry(data: Revenue): CachedRevenue {
  return { data, fetchedAt: Date.now() };
}

function updatePeriodInUrl(period: RevenuePeriod) {
  const url = new URL(window.location.href);
  url.searchParams.set("period", period);
  window.history.replaceState(null, "", url);
}

export default function AdminRevenuePanel({
  initialPeriod,
  initialRevenue,
}: {
  initialPeriod: RevenuePeriod;
  initialRevenue: Revenue | null;
}) {
  const [selectedPeriod, setSelectedPeriod] = useState(initialPeriod);
  const [revenue, setRevenue] = useState(initialRevenue);
  const [isLoading, setIsLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const requestId = useRef(0);
  const cache = useRef<
    Partial<Record<RevenuePeriod, CachedRevenue>>
  >({});

  useEffect(() => {
    if (initialRevenue) {
      cache.current[initialPeriod] = toCacheEntry(initialRevenue);
    }
    return () => {
      requestId.current += 1;
    };
  }, [initialPeriod, initialRevenue]);

  async function selectPeriod(period: RevenuePeriod, force = false) {
    if (period === selectedPeriod && !force) return;

    const currentRequest = ++requestId.current;
    setSelectedPeriod(period);
    setError(null);

    const cachedRevenue = !force && cache.current[period];
    if (isFresh(cachedRevenue) && cachedRevenue) {
      setRevenue(cachedRevenue.data);
      setIsLoading(false);
      updatePeriodInUrl(period);
      return;
    }

    setIsLoading(true);
    const result = await apiClient<Revenue>(
      `api/admin/dashboard/revenue?period=${period}`,
    );
    if (currentRequest !== requestId.current) return;

    setIsLoading(false);
    if (!result.ok) {
      setSelectedPeriod(revenue?.period ?? initialPeriod);
      setError(
        "Le chiffre d’affaires est temporairement indisponible. Réessayez dans quelques instants.",
      );
      return;
    }

    cache.current[period] = toCacheEntry(result.data);
    setRevenue(result.data);
    updatePeriodInUrl(period);
  }

  return (
    <section className="min-w-0 rounded-ui-card border border-ui-border bg-ui-surface p-4 sm:p-6">
      <div className="flex flex-col gap-4 sm:flex-row sm:items-start sm:justify-between">
        <div>
          <h2 className="font-title text-lg font-semibold text-ui-text">
            Chiffre d’affaires des abonnements
          </h2>
          <p className="mt-1 text-sm text-ui-secondary">
            Factures d’abonnement payées via Stripe, en EUR.
          </p>
        </div>
        <div
          role="group"
          aria-label="Période du chiffre d’affaires"
          className="flex w-full rounded-xl bg-ui-subtle p-1 sm:w-auto"
        >
          {periods.map((item) => (
            <button
              key={item.value}
              type="button"
              aria-pressed={selectedPeriod === item.value}
              onClick={() => selectPeriod(item.value)}
              className={`flex-1 rounded-lg px-3 py-2 text-center text-sm font-medium transition-colors focus-visible:outline-2 focus-visible:outline-primary sm:flex-none ${
                selectedPeriod === item.value
                  ? "bg-ui-surface text-primary shadow-sm"
                  : "text-ui-secondary hover:text-ui-text"
              }`}
            >
              {item.label}
            </button>
          ))}
        </div>
      </div>

      {error && (
        <p role="alert" className="mt-5 rounded-xl bg-amber-50 p-4 text-sm text-amber-900">
          {error}
        </p>
      )}
      {revenue ? (
        <div aria-busy={isLoading}>
          <div className="mt-6 flex flex-wrap items-baseline gap-x-3 gap-y-1">
            <p className="min-w-0 break-words font-title text-2xl font-semibold text-ui-text sm:text-4xl">
              {new Intl.NumberFormat("fr-FR", {
                style: "currency",
                currency: revenue.currency,
              }).format(revenue.totalCents / 100)}
            </p>
            <span className="text-sm text-ui-secondary">
              {descriptions[revenue.period]}
            </span>
          </div>
          <div
            className={`relative mt-6 h-64 min-w-0 transition-opacity sm:h-80 ${isLoading ? "opacity-60" : "opacity-100"}`}
          >
            <AdminRevenueChart points={revenue.points} />
            {isLoading && (
              <span
                role="status"
                className="absolute right-2 top-2 rounded-lg bg-ui-surface px-2 py-1 text-xs text-ui-secondary shadow-sm"
              >
                Actualisation…
              </span>
            )}
          </div>
          {revenue.totalCents === 0 && (
            <p className="mt-3 text-center text-sm text-ui-secondary">
              Aucun abonnement encaissé sur cette période.
            </p>
          )}
        </div>
      ) : (
        <div className="mt-6 rounded-xl bg-ui-subtle p-4 text-sm text-ui-secondary">
          <p>Le chiffre d’affaires est temporairement indisponible.</p>
          <button
            type="button"
            onClick={() => selectPeriod(selectedPeriod, true)}
            disabled={isLoading}
            className="mt-2 font-semibold text-primary disabled:opacity-50"
          >
            {isLoading ? "Chargement…" : "Réessayer"}
          </button>
        </div>
      )}
      <p className="mt-4 text-xs text-ui-secondary">
        Montants TTC encaissés, hors remboursements. Dates en UTC. Données
        actualisées toutes les 5 minutes.
      </p>
    </section>
  );
}
