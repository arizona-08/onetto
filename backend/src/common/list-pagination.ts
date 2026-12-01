export const LIST_PAGE_SIZE = 10;

export function listPage(value?: string) {
  const parsed = Number(value);
  return Number.isSafeInteger(parsed) && parsed > 0 ? parsed : 1;
}

export function listQuery(value?: string) {
  return value?.trim().slice(0, 100) ?? '';
}

export function listPagination(total: number, requestedPage: number) {
  const totalPages = Math.max(1, Math.ceil(total / LIST_PAGE_SIZE));
  const page = Math.min(requestedPage, totalPages);
  return {
    page,
    pageSize: LIST_PAGE_SIZE,
    total,
    totalPages,
  };
}
