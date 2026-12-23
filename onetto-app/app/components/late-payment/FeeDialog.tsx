import { useEffect, useRef, useState } from "react";
import { Input } from "../ui/Field";
import { Action, Summary, labels, btn, hundredths } from "./api";
import FeeBreakdown from "./FeeBreakdown";
export default function FeeDialog({
  s,
  action,
  close,
  save,
  busy,
}: {
  s: Summary;
  action: Action;
  close: () => void;
  save: (data: object) => void;
  busy: boolean;
}) {
  const ref = useRef<HTMLDialogElement>(null);
  useEffect(() => {
    ref.current?.showModal();
  }, []);
  const [amount, set] = useState("");
  const payment = ["PARTIAL", "CREDIT", "SETTLE"].includes(action);
  const cents = hundredths(amount);
  return (
    <dialog
      ref={ref}
      aria-labelledby="fees-heading"
      onCancel={(e) => {
        e.preventDefault();
        if (!busy) close();
      }}
      className="m-auto max-h-[90dvh] w-[min(94vw,32rem)] overflow-auto rounded-ui-card bg-ui-surface p-5 text-ui-text backdrop:bg-black/30 backdrop:backdrop-blur-sm"
    >
      <h2 id="fees-heading" className="mb-3 text-lg font-semibold">
        {labels[action]}
      </h2>
      <form
        className="space-y-3 text-sm"
        onSubmit={(e) => {
          e.preventDefault();
          if (!busy)
            save({
              ...Object.fromEntries(new FormData(e.currentTarget)),
              cents: payment ? cents : undefined,
              confirmed: true,
            });
        }}
      >
        {action === "CLAIM" && (
          <>
            <FeeBreakdown s={s} />
            <p>
              Le décompte sera visible sur le lien client. L’envoi par email est
              séparé.
            </p>
          </>
        )}
        {action === "WAIVE" && (
          <p>
            Vous abandonnez définitivement les frais restants et futurs. Les
            règlements enregistrés sont conservés.
          </p>
        )}
        {action === "EMAIL" && (
          <p>Envoyer le décompte daté par email à {s.client} ?</p>
        )}
        {action === "EXCLUDE" && (
          <p>
            Exclusion définitive du calcul pour régime particulier, annulation
            ou procédure collective. Les réclamations existantes restent à
            vérifier.
          </p>
        )}
        {payment && (
          <>
            {action !== "SETTLE" && (
              <p>
                Ajustement du calcul uniquement. Ne saisissez pas un règlement
                déjà synchronisé.
              </p>
            )}
            <label className="block">
              Montant (€)
              <Input
                type="number"
                step="0.01"
                min="0.01"
                required
                value={amount}
                onChange={(e) => set(e.target.value)}
              />
            </label>
            <label className="block">
              Date effective
              <Input
                type="date"
                name="day"
                required
                defaultValue={s.day}
                max={s.day}
              />
            </label>
            <label className="block">
              Mode ou référence
              <Input name="method" maxLength={80} />
            </label>
          </>
        )}
        {action !== "EMAIL" && (
          <label className="block">
            Note interne
            <Input name="note" maxLength={500} />
          </label>
        )}
        {action === "CLAIM" && (
          <label className="flex items-start gap-2">
            <input type="checkbox" required />
            Je confirme le régime général B2B privé français, la validité des
            dates et du solde, et l’absence de procédure interdisant le
            paiement.
          </label>
        )}
        <div className="flex flex-wrap justify-end gap-2">
          <button type="button" className={btn} disabled={busy} onClick={close}>
            Annuler
          </button>
          <button
            className="rounded-ui-control bg-ui-primary px-4 py-2 text-white disabled:opacity-50"
            disabled={
              busy ||
              (payment &&
                (!cents ||
                  cents > (action === "SETTLE" ? s.outstanding : s.remaining)))
            }
          >
            Confirmer
          </button>
        </div>
      </form>
    </dialog>
  );
}
