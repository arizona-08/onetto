"use client";

import { useCallback, useEffect, useState } from "react";
import type { ApiError } from "@/lib/api";
import type { PaginatedList, Pagination } from "@/lib/paginated-list";
import type { Result } from "@/shared/result";

const emptyPagination: Pagination = {
  page: 1,
  pageSize: 10,
  total: 0,
  totalPages: 1,
};

export function usePaginatedList<T>(
  load: (query: string, page: number, signal: AbortSignal) => Promise<Result<PaginatedList<T>, ApiError>>,
  enabled = true,
  scopeKey = "",
) {
  const [query, setQueryValue] = useState("");
  const [page, setPageValue] = useState(1);
  const [items, setItems] = useState<T[]>([]);
  const [pagination, setPagination] = useState(emptyPagination);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [reloadKey, setReloadKey] = useState(0);
  const [loadedScope, setLoadedScope] = useState<string | null>(null);

  const setQuery = useCallback((value: string) => {
    setLoading(true);
    setError(null);
    setQueryValue(value);
    setPageValue(1);
  }, []);
  const setPage = useCallback((value: number) => {
    setLoading(true);
    setError(null);
    setPageValue(value);
  }, []);
  const reload = useCallback(() => {
    setLoading(true);
    setError(null);
    setReloadKey((key) => key + 1);
  }, []);

  useEffect(() => {
    if (!enabled) return;
    const controller = new AbortController();
    const timer = window.setTimeout(async () => {
      const response = await load(query.trim(), page, controller.signal);
      if (controller.signal.aborted) return;
      if (response.ok) {
        setItems(response.data.items);
        setPagination(response.data.pagination);
        setLoadedScope(scopeKey);
        if (response.data.pagination.page !== page) setPage(response.data.pagination.page);
      } else {
        setLoadedScope(scopeKey);
        setError(typeof response.error.message === "string" ? response.error.message : "Impossible de charger la liste.");
      }
      setLoading(false);
    }, query ? 250 : 0);
    return () => {
      window.clearTimeout(timer);
      controller.abort();
    };
  }, [enabled, load, page, query, reloadKey, scopeKey, setPage]);

  const currentScope = loadedScope === scopeKey;

  return {
    query,
    setQuery,
    page,
    setPage,
    items: enabled && currentScope ? items : [],
    setItems,
    pagination: enabled && currentScope ? pagination : emptyPagination,
    loading: enabled && (loading || !currentScope),
    error: enabled && currentScope ? error : null,
    reload,
  };
}
