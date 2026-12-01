export type Pagination = {
  page: number;
  pageSize: number;
  total: number;
  totalPages: number;
};

export type PaginatedList<T> = {
  items: T[];
  pagination: Pagination;
};

export function listParams(query: string, page: number) {
  const params = new URLSearchParams({ page: String(page) });
  if (query.trim()) params.set("q", query.trim());
  return params;
}
