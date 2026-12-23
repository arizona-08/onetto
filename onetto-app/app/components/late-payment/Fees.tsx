"use client";
import { useState } from "react";
import {
  Action,
  Summary,
  invoiceFees,
  download,
  labels,
  btn,
  box,
  money,
} from "./api";
import FeeDialog from "./FeeDialog";
import FeeBreakdown from "./FeeBreakdown";
import { useToast } from "../context/ToastContext";
export default function Fees({ id }: { id: string }) {
  const [s, set] = useState<Summary>();
  const [busy, wait] = useState(false);
  const [choice, choose] = useState<{ action: Action; reference?: string }>();
  const { showToast } = useToast();
  async function run(data?: object) {
    if (busy) return;
    wait(true);
    try {
      const result = await invoiceFees(
        id,
        data ? { ...data, ...choice, revision: s?.revision } : undefined,
      );
      if (!result.ok)
        throw Error(
          typeof result.error.message === "string"
            ? result.error.message
            : "Actualisez le calcul.",
        );
      set(result.data);
      if (data) showToast("Opération enregistrée.", "success");
    } catch (error) {
      set(undefined);
      showToast(
        error instanceof Error ? error.message : "Calcul indisponible.",
        "error",
      );
    } finally {
      choose(undefined);
      wait(false);
    }
  }
  function button(action: Action, reference?: string) {
    return (
      <button
        type="button"
        className={btn}
        disabled={busy}
        onClick={() => choose({ action, reference })}
      >
        {labels[action]}
      </button>
    );
  }
  return (
    <section className={box}>
      <button
        type="button"
        disabled={busy}
        aria-expanded={!!s}
        className="font-semibold text-ui-primary"
        onClick={() => (s ? set(undefined) : void run())}
      >
        Pénalités de retard {busy ? "…" : s ? "−" : "+"}
      </button>
      {s && (
        <div className="mt-4 space-y-3">
          {s.reason && <p role="status">{s.reason}</p>}
          {s.review && (
            <p role="alert" className="text-ui-danger">
              Régularisation nécessaire. Vérifiez les réclamations précédentes.
            </p>
          )}
          {!s.reason && (
            <p className="font-medium">
              {s.closed ? "Renonciation définitive" : s.state}
            </p>
          )}
          {s.due && (!s.reason || s.claimed > 0) && <FeeBreakdown s={s} />}
          <div className="flex flex-wrap gap-2">
            {s.canClaim && button("CLAIM")}
            {s.canRegisterPayment && button("SETTLE")}
            {s.canWaive && button("WAIVE")}
          </div>
          {(s.canAdjust || s.canExclude) && (
            <details>
              <summary className="cursor-pointer">
                Ajuster ou exclure du calcul
              </summary>
              <div className="mt-2 flex flex-wrap gap-2">
                {s.canAdjust && (
                  <>
                    {button("PARTIAL")}
                    {button("CREDIT")}
                  </>
                )}
                {s.canExclude && button("EXCLUDE")}
              </div>
            </details>
          )}
          {s.history.length > 0 && (
            <h3 className="font-semibold">Historique</h3>
          )}
          {s.history.map((e) => (
            <div
              key={e.id}
              className="space-y-1 break-words border-t border-ui-border pt-2 text-xs"
            >
              <p>
                {e.effectiveDay} · {labels[e.action]} · {money(e.cents)}
              </p>
              <p>
                {e.method} {e.note}
              </p>
              {e.action === "CLAIM" && (
                <div className="flex flex-wrap items-center gap-2">
                  <a
                    className="text-ui-primary underline"
                    href={download(id, e.id)}
                  >
                    Télécharger le décompte
                  </a>
                  {s.canResendClaim && button("EMAIL", e.id)}
                </div>
              )}
              {e.reversible && button("REVERSE", e.id)}
            </div>
          ))}
          {choice && (
            <FeeDialog
              s={s}
              busy={busy}
              action={choice.action}
              close={() => choose(undefined)}
              save={run}
            />
          )}
        </div>
      )}
    </section>
  );
}
