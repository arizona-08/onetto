import type { PublicPayment } from "@/app/types";
import { formatCurrency } from "@/shared/utils";

export default function PublicFees({
  fees,
}: {
  fees: NonNullable<PublicPayment["fees"]>;
}) {
  return (
    <section className="mt-5 space-y-2 rounded-ui-control bg-ui-subtle p-4 text-sm">
      <h2 className="font-semibold">Frais de retard hors TVA</h2>
      <p>
        Réclamés {formatCurrency(fees.claimed / 100)} · Réglés{" "}
        {formatCurrency(fees.received / 100)}
      </p>
      <p>
        Reste à régler séparément : {formatCurrency(fees.outstanding / 100)}
      </p>
      {fees.statements.map(([title, ...lines]) => (
        <details key={title}>
          <summary className="cursor-pointer break-all text-ui-primary">
            {title}
          </summary>
          {lines.map((l, i) => (
            <p key={i} className="mt-1 break-words">
              {l}
            </p>
          ))}
        </details>
      ))}
    </section>
  );
}
