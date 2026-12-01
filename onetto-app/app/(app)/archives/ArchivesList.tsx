import type { ArchiveItem } from "@/lib/archives";

function archiveType(item: ArchiveItem) {
  return item.kind === "ISSUED_FACTUR_X" ? "Factur-X émis" : "Facture fournisseur";
}

export default function ArchivesList({ items }: { items: ArchiveItem[] }) {
  return (
    <>
      <div className="divide-y divide-ui-border sm:hidden">
        {items.map((item) => (
          <article key={`${item.kind}-${item.id}`} className="space-y-2 p-4">
            <p className="text-xs font-medium text-primary">{archiveType(item)}</p>
            <p className="font-semibold text-ui-text">{item.number ?? "—"}</p>
            <p className="text-sm text-ui-secondary">{item.name ?? "—"}</p>
            <p className="text-xs text-ui-secondary">Archivé le {item.archivedAt ? new Date(item.archivedAt).toLocaleString("fr-FR") : "—"}</p>
          </article>
        ))}
      </div>
      <table className="hidden w-full table-fixed text-left text-sm sm:table">
        <thead className="bg-ui-subtle text-ui-secondary">
          <tr>
            <th className="p-3 font-medium">Type</th>
            <th className="p-3 font-medium">Document</th>
            <th className="p-3 font-medium">Tiers</th>
            <th className="p-3 font-medium">Archivé le</th>
          </tr>
        </thead>
        <tbody>
          {items.map((item) => (
            <tr key={`${item.kind}-${item.id}`} className="border-t border-ui-border">
              <td className="p-3">{archiveType(item)}</td>
              <td className="break-words p-3 font-medium text-ui-text">{item.number ?? "—"}</td>
              <td className="break-words p-3">{item.name ?? "—"}</td>
              <td className="p-3">{item.archivedAt ? new Date(item.archivedAt).toLocaleString("fr-FR") : "—"}</td>
            </tr>
          ))}
        </tbody>
      </table>
    </>
  );
}
