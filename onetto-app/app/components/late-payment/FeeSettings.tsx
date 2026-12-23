"use client";
import { useEffect, useState } from "react";
import { settings, Settings, btn, box, hundredths, money } from "./api";
import { Input } from "../ui/Field";
import { useToast } from "../context/ToastContext";
function useSettings(id: string) {
  const [value, set] = useState<Settings>();
  const [failed, fail] = useState(false);
  useEffect(() => {
    let active = true;
    settings(id)
      .then((r) => {
        if (active) {
          if (r.ok) set(r.data);
          else fail(true);
        }
      })
      .catch(() => {
        if (active) fail(true);
      });
    return () => {
      active = false;
    };
  }, [id]);
  return { value, failed };
}
export function FeePreview({ id }: { id: string }) {
  const { value } = useSettings(id);
  return (
    <p className="mt-4 text-xs text-ui-secondary">
      {value?.terms ?? "Conditions de retard à vérifier avant émission."}
    </p>
  );
}
export default function FeeSettings({ id }: { id: string }) {
  const { value, failed } = useSettings(id);
  if (!value)
    return (
      <p role="status">
        {failed
          ? "Conditions de retard indisponibles."
          : "Chargement des conditions…"}
      </p>
    );
  return <Editor id={id} value={value} />;
}
function Editor({ id, value }: { id: string; value: Settings }) {
  const [custom, choose] = useState(value.custom !== null);
  const [rate, set] = useState(
    value.custom === null ? "" : String(value.custom / 100),
  );
  const [busy, wait] = useState(false);
  const { showToast } = useToast();
  const bps = custom ? hundredths(rate) : value.indexed;
  const invalid = custom && (!bps || !value.minimum || bps < value.minimum);
  return (
    <section className={box}>
      <h2 className="font-title text-lg font-semibold">Pénalités de retard</h2>
      <p className="my-2 text-ui-secondary">
        Factures B2B françaises · Réclamation manuelle · Aucun envoi automatique
      </p>
      <fieldset disabled={busy || !value.canManage} className="space-y-3">
        <label className="block">
          Taux annuel
          <select
            className={btn + " mt-1 block w-full"}
            value={custom ? "custom" : "ecb"}
            onChange={(e) => choose(e.target.value === "custom")}
          >
            <option value="ecb">BCE + 10 points</option>
            <option value="custom">Taux personnalisé</option>
          </select>
        </label>
        {custom && (
          <label className="block">
            Taux en % · minimum{" "}
            {value.minimum === null ? "inconnu" : value.minimum / 100 + " %"}
            <Input
              type="number"
              step="0.01"
              value={rate}
              onChange={(e) => set(e.target.value)}
            />
          </label>
        )}
        {invalid ? (
          <p role="alert">
            Vérifiez le minimum légal et les deux décimales maximum.
          </p>
        ) : bps ? (
          <p>
            {bps / 100} % par an · Pour 2 000 € dus pendant 30 jours,{" "}
            {money(Math.round((600 * bps) / 365))} d’intérêts et 40 €
            d’indemnité.
          </p>
        ) : (
          <p>Taux du semestre indisponible.</p>
        )}
        {value.canManage && (
          <button
            type="button"
            className={btn}
            disabled={invalid || busy}
            onClick={async () => {
              wait(true);
              try {
                const r = await settings(id, custom ? bps : null);
                if (!r.ok) throw Error();
                showToast("Conditions enregistrées.", "success");
              } catch {
                showToast("Impossible de modifier le taux.", "error");
              } finally {
                wait(false);
              }
            }}
          >
            Enregistrer les conditions
          </button>
        )}
      </fieldset>
    </section>
  );
}
