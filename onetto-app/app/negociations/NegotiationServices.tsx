import type { PublicNegociation } from "@/app/types";
import { formatCurrency } from "@/shared/utils";

type Props = {
  services: PublicNegociation["document"]["services"];
};

export default function NegotiationServices({ services }: Props) {
  return (
    <>
      <ul className="mt-6 grid gap-3 md:grid-cols-2 xl:hidden">
        {services.map((service) => (
          <li key={service.id} className="min-w-0 rounded-ui-control border border-ui-border p-4">
            <p className="break-words font-semibold text-ui-text">{service.description}</p>
            <dl className="mt-4 grid grid-cols-2 gap-x-4 gap-y-3 border-t border-ui-border pt-4 text-sm">
              <div>
                <dt className="text-ui-secondary">Quantité</dt>
                <dd className="mt-1 break-words font-medium">{service.quantity} {service.unit}</dd>
              </div>
              <div>
                <dt className="text-ui-secondary">Prix HT</dt>
                <dd className="mt-1 font-medium">{formatCurrency(service.unitPrice)}</dd>
              </div>
              <div>
                <dt className="text-ui-secondary">TVA</dt>
                <dd className="mt-1 font-medium">{service.taxRate ?? 0} %</dd>
              </div>
              <div>
                <dt className="text-ui-secondary">Total TTC</dt>
                <dd className="mt-1 font-semibold text-ui-text">{formatCurrency(service.totalPrice)}</dd>
              </div>
            </dl>
          </li>
        ))}
      </ul>
      <div className="mt-7 hidden overflow-x-auto xl:block">
        <table className="w-full min-w-[590px] text-left text-sm">
          <thead className="bg-ui-subtle text-xs uppercase tracking-wide text-ui-secondary">
            <tr>
              <th className="rounded-l-lg px-3 py-3">Description</th>
              <th className="px-3 py-3">Qté</th>
              <th className="px-3 py-3">Prix HT</th>
              <th className="px-3 py-3">TVA</th>
              <th className="rounded-r-lg px-3 py-3 text-right">Total TTC</th>
            </tr>
          </thead>
          <tbody>
            {services.map((service) => (
              <tr key={service.id} className="border-b border-ui-border">
                <td className="break-words px-3 py-4 font-medium">{service.description}</td>
                <td className="px-3 py-4">{service.quantity} {service.unit}</td>
                <td className="px-3 py-4">{formatCurrency(service.unitPrice)}</td>
                <td className="px-3 py-4">{service.taxRate ?? 0} %</td>
                <td className="px-3 py-4 text-right font-semibold">{formatCurrency(service.totalPrice)}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </>
  );
}
