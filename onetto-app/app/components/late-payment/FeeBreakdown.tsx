import { money, Summary } from "./api";
export default function FeeBreakdown({ s }: { s: Summary }) {
  return (
    <div className="space-y-2 text-sm">
      <p className="break-words font-semibold">
        {s.number} · {s.client}
      </p>
      <p className="text-xs text-ui-secondary">
        Échéance {s.due} · {s.days} j de retard · calcul au {s.asOf}
      </p>
      {(
        [
          ["TTC initial", s.initial],
          ["Principal restant", s.remaining],
          ["Intérêts", s.interest],
          ["Indemnité", s.fee],
          ["Frais hors TVA", s.total],
          ["Déjà réclamé", s.claimed],
          ["Frais encaissés", s.collected],
          ["Abandonné", s.waived],
          ["Frais restant à régler", s.outstanding],
          ["Supplément réclamable", s.additional],
          [
            "Principal et frais réclamés restant dus",
            s.remaining + s.outstanding,
          ],
        ] as const
      ).map(([label, n]) => (
        <div key={label} className="flex flex-wrap justify-between gap-1">
          <span>{label}</span>
          <strong>{money(n)}</strong>
        </div>
      ))}
      {s.periods.map((p) => (
        <p key={p.from} className="rounded-ui-control bg-ui-subtle p-2 text-xs">
          {p.from} au {p.to} · {money(p.base)} × {p.bps / 100} % × {p.days} j /
          365
        </p>
      ))}
      {s.entries.map((e, i) => (
        <p key={i} className="text-xs text-ui-secondary">
          {e.day} · {e.kind} · {money(e.cents)}
        </p>
      ))}
    </div>
  );
}
