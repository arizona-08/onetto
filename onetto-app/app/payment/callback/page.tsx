import ContractFlowReturn from './ContractFlowReturn';

async function PaymentCallbackPage({
  searchParams,
}: {
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}) {
  const params = await searchParams;
  const billingRequestId = typeof params.billing_request_id === 'string' ? params.billing_request_id : null;
  const billingRequestFlowId = typeof params.billing_request_flow_id === 'string' ? params.billing_request_flow_id : null;

  if (billingRequestId && billingRequestFlowId) {
    return <ContractFlowReturn billingRequestId={billingRequestId} billingRequestFlowId={billingRequestFlowId} />;
  }

  return (
    <main className="grid min-h-screen place-items-center bg-zinc-50 p-6">
      <section className="max-w-md rounded-2xl border border-zinc-200 bg-white p-7 text-center">
        <h1 className="font-title text-xl font-semibold text-zinc-900">
          Paiement en cours de confirmation
        </h1>
        <p className="mt-3 text-sm leading-6 text-zinc-600">
          Si votre paiement a abouti, vous recevrez prochainement un email de
          confirmation.
        </p>
      </section>
    </main>
  );
}

export default PaymentCallbackPage;
