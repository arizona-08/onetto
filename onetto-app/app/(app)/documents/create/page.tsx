import DocumentCreator from "@/app/components/organisms/DocumentCreation/DocumentCreator";
import React from "react";
import Link from "next/link";

async function CreateDocumentPage({
  searchParams,
}: {
  searchParams: Promise<{ type?: string }>;
}) {
  const params = await searchParams;
  const isInvoice = params.type === "invoice";

  return (
    <div className="document-create-page mx-auto w-full max-w-[1600px] px-3 py-4 sm:px-5 sm:py-5 lg:px-8 lg:py-6">
      <div className="mb-4 flex flex-wrap items-center gap-3 lg:mb-6 lg:gap-6">
        <div>
          <p className="mb-1 text-sm font-medium text-ui-secondary">Ventes / Nouveau document</p>
          <h1 className="font-title text-xl font-semibold text-ui-text sm:text-2xl lg:text-3xl">
            {isInvoice ? "Nouvelle facture" : "Nouveau devis"}
          </h1>
          <p className="mt-1 text-xs text-ui-secondary sm:text-sm">
            Créez facilement vos {isInvoice ? "factures" : "devis"} à partir des services sélectionnés.
          </p>
        </div>
        <nav className="inline-flex items-center gap-1 rounded-ui-control sm:border sm:border-ui-border sm:bg-ui-surface sm:p-1" aria-label="Type de document">
          <Link href="/documents/create?type=invoice" aria-current={isInvoice ? "page" : undefined} className={`rounded-lg px-3 py-1.5 text-xs font-semibold transition-colors sm:px-4 sm:py-2 sm:text-sm ${isInvoice ? "bg-ui-primary-soft text-ui-primary sm:shadow-sm" : "text-ui-secondary hover:bg-ui-subtle"}`}>Facture</Link>
          <Link href="/documents/create?type=estimate" aria-current={!isInvoice ? "page" : undefined} className={`rounded-lg px-3 py-1.5 text-xs font-semibold transition-colors sm:px-4 sm:py-2 sm:text-sm ${!isInvoice ? "bg-ui-primary-soft text-ui-primary sm:shadow-sm" : "text-ui-secondary hover:bg-ui-subtle"}`}>Devis</Link>
        </nav>
      </div>

      <DocumentCreator
        mode="create"
        documentType={isInvoice ? "INVOICE" : "ESTIMATE"}
      />
    </div>
  );
}

export default CreateDocumentPage;
