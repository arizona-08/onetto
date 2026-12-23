import type { Document } from "@/app/types";
import { money } from "./api";

export default function FeeIndicator({ document }: { document: Document }) {
  if (
    !document.lateTerms ||
    (!document.lateTotal && !document._count?.lateEvents)
  )
    return null;
  return (
    <span className="block text-xs text-ui-primary">
      {document._count?.lateEvents
        ? "Décompte · voir Suivi"
        : `Pénalités estimées · ${money(document.lateTotal ?? 0)}`}
    </span>
  );
}
