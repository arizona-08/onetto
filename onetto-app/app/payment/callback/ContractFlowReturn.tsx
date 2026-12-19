'use client';

import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { useEffect, useState } from 'react';
import { apiClient } from '@/lib/api';
import { PENDING_CONTRACT_NEGOTIATION_KEY } from './contract-flow-storage';

type FlowResult = {
  handled: boolean;
  accepted?: boolean;
  matchedNegotiation?: boolean;
};

export default function ContractFlowReturn({ billingRequestId, billingRequestFlowId }: {
  billingRequestId: string;
  billingRequestFlowId: string;
}) {
  const router = useRouter();
  const [state, setState] = useState<'checking' | 'pending' | 'error' | 'other' | 'accepted'>('checking');
  const [negotiationToken, setNegotiationToken] = useState<string | null>(null);
  const [retry, setRetry] = useState(0);

  useEffect(() => {
    const controller = new AbortController();
    let cancelled = false;

    async function check() {
      setState('checking');
      const savedToken = sessionStorage.getItem(PENDING_CONTRACT_NEGOTIATION_KEY);
      for (let attempt = 0; attempt < 15; attempt += 1) {
        const response = await apiClient<FlowResult>('api/public/contracts/flow-return', {
          method: 'POST',
          body: JSON.stringify({ billingRequestId, billingRequestFlowId, ...(savedToken ? { negotiationToken: savedToken } : {}) }),
          signal: controller.signal,
        });
        if (cancelled) return;
        if (!response.ok) {
          setState('error');
          return;
        }
        if (!response.data.handled) {
          setState('other');
          return;
        }
        const token = response.data.matchedNegotiation ? savedToken : null;
        setNegotiationToken(token);
        if (response.data.accepted) {
          if (token) {
            sessionStorage.removeItem(PENDING_CONTRACT_NEGOTIATION_KEY);
            router.replace(`/negociations?token=${encodeURIComponent(token)}`);
          } else {
            setState('accepted');
          }
          return;
        }
        if (attempt < 14) await new Promise((resolve) => setTimeout(resolve, 2000));
        if (cancelled) return;
      }
      setState('pending');
    }

    void check();
    return () => { cancelled = true; controller.abort(); };
  }, [billingRequestId, billingRequestFlowId, retry, router]);

  const isOtherPayment = state === 'other';
  return (
    <main className="grid min-h-screen place-items-center bg-ui-background px-4 py-8 text-ui-text">
      <section className="w-full max-w-md rounded-ui-card border border-ui-border bg-ui-surface p-6 text-center shadow-ui-card sm:p-8" role="status" aria-live="polite">
        <h1 className="font-title text-xl font-semibold sm:text-2xl">
          {isOtherPayment ? 'Paiement en cours de confirmation' : state === 'accepted' ? 'Devis accepté' : state === 'error' ? 'Vérification indisponible' : state === 'pending' ? 'Autorisation en cours' : 'Vérification de votre devis'}
        </h1>
        <p className="mt-3 text-sm leading-6 text-ui-secondary">
          {isOtherPayment
            ? 'Si votre paiement a abouti, vous recevrez prochainement un e-mail de confirmation.'
            : state === 'accepted'
              ? 'Votre mandat SEPA a été autorisé et votre acceptation du devis a été enregistrée. Aucun prélèvement n’a été déclenché.'
            : state === 'error'
              ? 'Nous ne pouvons pas vérifier votre autorisation pour le moment. Vous pouvez réessayer sans recommencer le parcours bancaire.'
              : state === 'pending'
                ? 'GoCardless n’a pas encore confirmé le mandat. Vérifiez à nouveau dans quelques instants ; aucun prélèvement n’a été déclenché.'
                : 'Nous vérifions le mandat auprès de GoCardless. Vous serez redirigé vers le devis dès que son acceptation sera enregistrée.'}
        </p>
        {(state === 'pending' || state === 'error') && (
          <div className="mt-6 flex flex-col gap-3">
            <button type="button" onClick={() => setRetry((value) => value + 1)} className="min-h-11 rounded-ui-control bg-ui-primary px-4 text-sm font-semibold text-white">Vérifier à nouveau</button>
            {negotiationToken && <Link href={`/negociations?token=${encodeURIComponent(negotiationToken)}`} className="inline-flex min-h-11 items-center justify-center rounded-ui-control border border-ui-border px-4 text-sm font-semibold text-ui-primary">Retour au devis</Link>}
          </div>
        )}
      </section>
    </main>
  );
}
