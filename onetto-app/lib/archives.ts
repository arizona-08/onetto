import { apiClient } from "./api";
import { listParams, PaginatedList } from "./paginated-list";

export type ArchiveItem = {
  id: string;
  kind: "ISSUED_FACTUR_X" | "SUPPLIER_ORIGINAL";
  name: string | null;
  number: string | null;
  sha256: string | null;
  archivedAt: string | null;
};
export const getArchives = (companyId: string, query = "", page = 1, signal?: AbortSignal) =>
  apiClient<PaginatedList<ArchiveItem>>(
    `api/archives?companyId=${encodeURIComponent(companyId)}&${listParams(query, page)}`,
    { signal },
  );
