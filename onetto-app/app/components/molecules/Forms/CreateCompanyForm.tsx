"use client";

import { CreateCompanyDto } from "@/lib/companies/dtos/create-company.dto";
import { Company } from "@/lib/companies/dtos/create-company.dto";
import {
  createCompany,
  configureSuperPdpSandbox,
  getCompanySuperPdpDirectoryEntries,
  getSuperPdpConnectionStatus,
  getSuperPdpEreportingOverview,
  retrySuperPdpB2CTransaction,
  verifySuperPdpConnection,
  startSuperPdpAuthorization,
  SuperPdpConnectionStatus,
  SuperPdpEreportingOverview,
  updateCompany,
} from "@/lib/companies/companies";
import { useRouter } from "next/navigation";
import { notifyCompanyUpdated } from "@/lib/companies/company-events";
import { useToast } from "../../context/ToastContext";
import { refreshAuthenticationCookies } from "@/lib/auth/auth";
import React, { useEffect, useState } from "react";
import { BadgePercent, Building2, FileText, Landmark, MapPin } from "lucide-react";
import CompanyFormSection from "./CompanyFormSection";

interface CreateCompanyFormProps {
  companyToEdit?: Company;
  onSuccess?: (company: Company) => void;
  onCancel?: () => void;
}

const emptyCompany: CreateCompanyDto = {
  name: "",
  email: "",
  phoneNumber: "",
  siren: "",
  siret: "",
  address: "",
  postalCode: "",
  city: "",
  country: "",
  subjectToVat: false,
  legalStatus: "MICRO_ENTERPRISE",
  vatRegime: "VAT_EXEMPTION",
  isVatExempt: true,
  vatExigibility: "UNKNOWN",
  electronicAddress: "",
  electronicAddressScheme: "SIREN",
  b2bInvoiceFormat: "UBL",
  vatNumber: "",
  bank: "",
  IBAN: "",
  BIC: "",
};

function CreateCompanyForm({
  companyToEdit,
  onSuccess,
  onCancel,
}: CreateCompanyFormProps) {
  const router = useRouter();
  const { showToast } = useToast();
  const [companyInfos, setCompanyInfos] = useState<CreateCompanyDto>(
    companyToEdit ? { ...emptyCompany, ...companyToEdit } : emptyCompany,
  );
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [isConnectingSuperPdp, setIsConnectingSuperPdp] = useState(false);
  const [isVerifyingSuperPdp, setIsVerifyingSuperPdp] = useState(false);
  const [sandboxCompanyNumber, setSandboxCompanyNumber] = useState("");
  const [directoryEntries, setDirectoryEntries] = useState<Array<{ identifier: string }>>([]);
  const [isLoadingDirectory, setIsLoadingDirectory] = useState(false);
  const [superPdpConnection, setSuperPdpConnection] =
    useState<SuperPdpConnectionStatus>(null);
  const [ereportingOverview, setEreportingOverview] =
    useState<SuperPdpEreportingOverview | null>(null);
  const [isLoadingEreporting, setIsLoadingEreporting] = useState(false);
  const [retryingSubmissionId, setRetryingSubmissionId] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  const inputClassName =
    "min-h-11 w-full rounded-ui-control border border-ui-border bg-ui-surface px-3.5 py-2 text-sm text-ui-text outline-none transition-colors placeholder:text-ui-secondary/70 focus:border-ui-primary focus:ring-2 focus:ring-ui-primary/15 disabled:cursor-not-allowed disabled:bg-ui-subtle disabled:text-ui-secondary";
  const labelClassName =
    "text-sm font-medium text-ui-text";

  useEffect(() => {
    if (!companyToEdit) return;
    void getSuperPdpConnectionStatus(companyToEdit.id).then((response) => {
      if (response.ok) {
        setSuperPdpConnection(response.data);
        setSandboxCompanyNumber(response.data?.superPdpSandboxCompanyNumber ?? "");
      }
    });
  }, [companyToEdit]);

  async function loadEreportingOverview() {
    if (!companyToEdit) return;
    setIsLoadingEreporting(true);
    const response = await getSuperPdpEreportingOverview(companyToEdit.id);
    setIsLoadingEreporting(false);
    if (response.ok) setEreportingOverview(response.data);
    else showToast("Impossible de synchroniser le suivi e-reporting.", "error");
  }

  async function handleVerifySuperPdp() {
    if (!companyToEdit) return;
    setIsVerifyingSuperPdp(true);
    const result = await verifySuperPdpConnection(companyToEdit.id);
    setIsVerifyingSuperPdp(false);
    const status = await getSuperPdpConnectionStatus(companyToEdit.id);
    if (status.ok) setSuperPdpConnection(status.data);
    showToast(result.ok ? "Configuration SuperPDP vérifiée." :
      typeof result.error.message === "string" ? result.error.message : "Impossible de vérifier SuperPDP.",
      result.ok ? "success" : "error");
  }

  async function handleRetryB2CTransaction(submissionId: string) {
    if (!companyToEdit) return;
    setRetryingSubmissionId(submissionId);
    const response = await retrySuperPdpB2CTransaction(companyToEdit.id, submissionId);
    setRetryingSubmissionId(null);
    if (!response.ok) {
      showToast(typeof response.error.message === "string" ? response.error.message : "Impossible de renvoyer la déclaration.", "error");
      return;
    }
    showToast("Déclaration B2C renvoyée à SuperPDP.", "success");
    await loadEreportingOverview();
  }

  function handleInputChange(
    event: React.ChangeEvent<HTMLInputElement | HTMLSelectElement>,
  ) {
    const { name, value, type } = event.target;
    const checked =
      event.target instanceof HTMLInputElement ? event.target.checked : false;
    const fieldName = name as keyof CreateCompanyDto;

    setCompanyInfos((prevState) => {
      if (fieldName === "subjectToVat") {
        return {
          ...prevState,
          subjectToVat: checked,
          vatNumber: checked ? prevState.vatNumber : "",
          vatExigibility: checked ? prevState.vatExigibility : "UNKNOWN",
        };
      }

      return {
        ...prevState,
        [fieldName]: type === "checkbox" ? checked : value,
      };
    });
  }

  const legalStatusLabels: Record<CreateCompanyDto["legalStatus"], string> = {
    MICRO_ENTERPRISE: "Micro-entreprise",
    INDIVIDUAL_ENTREPRENEUR: "Entrepreneur individuel",
    EIRL: "EIRL",
    EURL: "EURL",
    SARL: "SARL",
    SELARL: "SELARL",
    SASU: "SASU",
    SAS: "SAS",
    SELAS: "SELAS",
    SA: "SA",
    SELAFA: "SELAFA",
    SCA: "Société en commandite par actions",
    SELCA: "SELCA",
    SNC: "SNC",
    SCS: "Société en commandite simple",
    SLP: "Société de libre partenariat",
    SOCIETE_CIVILE: "Société civile",
    SCI: "SCI",
    SCM: "SCM",
    SCP: "SCP",
    EARL: "EARL",
    GAEC: "GAEC",
    SCEA: "SCEA",
    GIE: "GIE",
    ASSOCIATION: "Association",
    FONDATION: "Fondation",
    MUTUELLE: "Mutuelle",
    COOPERATIVE: "Coopérative",
    ETABLISSEMENT_PUBLIC: "Établissement public",
    COLLECTIVITE_TERRITORIALE: "Collectivité territoriale",
    SOCIETE_ETRANGERE: "Société étrangère",
    OTHER: "Autre forme juridique",
  };

  async function handleSubmit(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setIsSubmitting(true);
    setError(null);

    const companyPayload: CreateCompanyDto = {
      name: companyInfos.name,
      email: companyInfos.email,
      phoneNumber: companyInfos.phoneNumber,
      siren: companyInfos.siren,
      siret: companyInfos.siret,
      address: companyInfos.address,
      city: companyInfos.city,
      postalCode: companyInfos.postalCode,
      country: companyInfos.country,
      subjectToVat: companyInfos.subjectToVat,
      legalStatus: companyInfos.legalStatus,
      vatRegime: companyInfos.vatRegime,
      isVatExempt: companyInfos.isVatExempt,
      vatExigibility: companyInfos.vatExigibility,
      electronicAddress: companyInfos.electronicAddress,
      electronicAddressScheme: companyInfos.electronicAddressScheme,
      b2bInvoiceFormat: companyInfos.b2bInvoiceFormat,
      vatNumber: companyInfos.vatNumber,
      bank: companyInfos.bank?.trim() || null,
      IBAN: companyInfos.IBAN,
      BIC: companyInfos.BIC,
    };

    if (companyToEdit) {
      const response = await updateCompany(companyToEdit.id, companyPayload);
      setIsSubmitting(false);
      if (!response.ok) {
        const message =
          typeof response.error.message === "string"
            ? response.error.message
            : "Impossible d’enregistrer l’entreprise.";
        setError(message);
        showToast(message, "error");
        return;
      }
      notifyCompanyUpdated();
      showToast(
        "Les informations de l’entreprise ont été enregistrées.",
        "success",
      );
      onSuccess?.(response.data);
      return;
    }

    const response = await createCompany(companyPayload);
    setIsSubmitting(false);
    if (!response.ok) {
      const message =
        typeof response.error.message === "string"
          ? response.error.message
          : "Impossible d’enregistrer l’entreprise.";
      setError(message);
      showToast(message, "error");
      return;
    }
    notifyCompanyUpdated();
    showToast("L’entreprise a été créée et sélectionnée.", "success");
    if (onSuccess) {
      onSuccess(response.data.company);
      return;
    }
    router.push("/dashboard");
  }

  async function handleConnectSuperPdp() {
    if (!companyToEdit) return;
    setIsConnectingSuperPdp(true);
    const refreshResponse = await refreshAuthenticationCookies();
    if (!refreshResponse.ok) {
      setIsConnectingSuperPdp(false);
      showToast(
        "Votre session a expiré. Reconnectez-vous avant de connecter SuperPDP.",
        "error",
      );
      return;
    }
    if (superPdpConnection?.environment === "SANDBOX") {
      const configuration = await configureSuperPdpSandbox(companyToEdit.id, sandboxCompanyNumber.trim());
      if (!configuration.ok) {
        setIsConnectingSuperPdp(false);
        showToast(typeof configuration.error.message === "string" ? configuration.error.message : "Vérifiez le numéro d’entreprise de test.", "error");
        return;
      }
      setSuperPdpConnection(configuration.data);
    }
    const response = await startSuperPdpAuthorization(companyToEdit.id);
    setIsConnectingSuperPdp(false);
    if (!response.ok) {
      showToast(typeof response.error.message === "string" ? response.error.message : "Impossible de démarrer la connexion SuperPDP.", "error");
      return;
    }
    window.location.assign(response.data.url);
  }

  async function loadSuperPdpAddresses() {
    if (!companyToEdit) return;
    setIsLoadingDirectory(true);
    const response = await getCompanySuperPdpDirectoryEntries(companyToEdit.id);
    setIsLoadingDirectory(false);
    if (!response.ok) {
      showToast(typeof response.error.message === "string" ? response.error.message : "Impossible de charger les adresses SuperPDP.", "error");
      return;
    }
    setDirectoryEntries(response.data.data);
    if (response.data.data.length === 0) showToast("Aucune adresse de facturation disponible dans ce compte SuperPDP.", "error");
  }

  return (
    <form className="space-y-5" onSubmit={handleSubmit}>

      {companyToEdit && (
        <div className="rounded-ui-card border border-ui-primary/20 bg-ui-primary-soft p-5 shadow-ui-card">
          <p className="text-sm font-semibold text-zinc-800">
            Facturation électronique
          </p>
          <p className="mt-1 text-xs text-zinc-600">
            {superPdpConnection?.status === "ACTIVE"
              ? "SuperPDP est connecté pour cette entreprise."
              : superPdpConnection?.lastError
                ? superPdpConnection.lastError
                : "Connectez cette entreprise à SuperPDP avant d’envoyer vos déclarations B2C."}
          </p>
          {superPdpConnection?.status !== "ACTIVE" && (
            <p
              role="note"
              className="mt-3 rounded-md border border-amber-200 bg-amber-50 px-3 py-2 text-xs leading-5 text-amber-900"
            >
              Avant de connecter SuperPDP, vous devez déjà y avoir créé un
              compte et ajouté cette entreprise. Sinon, la connexion ne pourra
              pas aboutir.
            </p>
          )}
          {superPdpConnection?.environment === "SANDBOX" && (
            <div className="mt-3 flex max-w-md flex-col gap-2">
              <label htmlFor="superPdpSandboxCompanyNumber" className={labelClassName}>Numéro d’entreprise de test SuperPDP</label>
              <input id="superPdpSandboxCompanyNumber" type="text" inputMode="numeric" maxLength={9}
                value={sandboxCompanyNumber} onChange={(event) => setSandboxCompanyNumber(event.target.value)}
                placeholder="Ex. : 000000002" className={inputClassName} />
              <p className="text-xs text-zinc-600">Enregistré lors de la connexion. Ce numéro sélectionne le compte de test ; l’adresse de facturation se renseigne séparément ci-dessous.</p>
            </div>
          )}
          <button
            type="button"
            onClick={handleConnectSuperPdp}
            disabled={isConnectingSuperPdp || !superPdpConnection || (superPdpConnection.environment === "SANDBOX" && !/^\d{9}$/.test(sandboxCompanyNumber.trim()))}
            className="mt-3 w-full rounded-md bg-primary px-3 py-2 text-sm font-semibold text-white transition-colors hover:bg-primary/90 disabled:cursor-not-allowed disabled:opacity-60 sm:w-auto"
          >
            {isConnectingSuperPdp
              ? "Redirection…"
              : superPdpConnection?.environment === "SANDBOX" && sandboxCompanyNumber.trim() !== superPdpConnection.superPdpSandboxCompanyNumber
                ? "Enregistrer et connecter SuperPDP"
              : superPdpConnection?.status === "ACTIVE"
                ? "Reconnecter SuperPDP"
                : "Connecter SuperPDP"}
          </button>
          {superPdpConnection && ["ACTION_REQUIRED", "VERIFYING", "ACTIVE"].includes(superPdpConnection.status) && (
            <button
              type="button"
              onClick={() => void handleVerifySuperPdp()}
              disabled={isVerifyingSuperPdp}
              className="mt-3 w-full rounded-md border border-primary px-3 py-2 text-sm font-semibold text-primary transition-colors hover:bg-primary hover:text-white disabled:cursor-not-allowed disabled:opacity-60 sm:ml-2 sm:w-auto"
            >
              {isVerifyingSuperPdp ? "Vérification…" : "Vérifier la configuration"}
            </button>
          )}
          {superPdpConnection?.status === "ACTIVE" && (
            <button
              type="button"
              onClick={loadEreportingOverview}
              disabled={isLoadingEreporting}
              className="mt-3 w-full rounded-md border border-primary px-3 py-2 text-sm font-semibold text-primary transition-colors hover:bg-primary hover:text-white disabled:cursor-not-allowed disabled:opacity-60 sm:ml-2 sm:w-auto"
            >
              {isLoadingEreporting
                ? "Synchronisation…"
                : "Voir le suivi e-reporting"}
            </button>
          )}
          {ereportingOverview && (
            <div className="mt-4 space-y-4 text-xs text-zinc-700">
              <p>
                <strong>
                  {ereportingOverview.transactions.data?.length ?? 0}
                </strong>{" "}
                transaction(s) B2C ·{" "}
                <strong>{ereportingOverview.payments.data?.length ?? 0}</strong>{" "}
                paiement(s) ·{" "}
                <strong>
                  {ereportingOverview.ereportings.data?.length ?? 0}
                </strong>{" "}
                e-reporting(s) agrégé(s)
              </p>
              <div className="overflow-x-auto rounded-md border border-zinc-200 bg-white">
                <table className="min-w-full text-left">
                  <thead className="bg-zinc-50 text-zinc-500">
                    <tr>
                      <th className="px-3 py-2">Facture</th>
                      <th className="px-3 py-2">Type</th>
                      <th className="px-3 py-2">Statut</th>
                      <th className="px-3 py-2">Détail</th>
                      <th className="px-3 py-2">Créée le</th>
                      <th className="px-3 py-2">Action</th>
                    </tr>
                  </thead>
                  <tbody>
                    {ereportingOverview.submissions.map((submission) => (
                      <tr
                        key={submission.id}
                        className="border-t border-zinc-100"
                      >
                        <td className="px-3 py-2">
                          {submission.document?.documentNumber ?? "—"}
                        </td>
                        <td className="px-3 py-2">
                          {submission.kind === "PAYMENT"
                            ? "Paiement"
                            : "Transaction"}
                        </td>
                        <td className="px-3 py-2">
                          {getEreportingStatusLabel(submission.status)}
                        </td>
                        <td className="max-w-md whitespace-pre-wrap break-words px-3 py-2 text-rose-700">
                          {submission.status === "FAILED"
                            ? (submission.lastError ?? "Aucun détail fourni.")
                            : "—"}
                        </td>
                        <td className="px-3 py-2">
                          {new Date(submission.createdAt).toLocaleDateString(
                            "fr-FR",
                          )}
                        </td>
                        <td className="px-3 py-2">
                          {submission.kind === "TRANSACTION" && submission.status === "FAILED" &&
                            (submission.lastError?.startsWith("SuperPDP (400)") || submission.lastError?.startsWith("Préparation TVA :")) && (
                            <button
                              type="button"
                              onClick={() => void handleRetryB2CTransaction(submission.id)}
                              disabled={retryingSubmissionId !== null}
                              className="font-semibold text-primary hover:underline disabled:cursor-not-allowed disabled:opacity-50"
                            >
                              {retryingSubmissionId === submission.id ? "Envoi…" : "Réessayer"}
                            </button>
                          )}
                        </td>
                      </tr>
                    ))}
                    {!ereportingOverview.submissions.length && (
                      <tr>
                        <td colSpan={6} className="px-3 py-3 text-zinc-500">
                          Aucune déclaration transmise.
                        </td>
                      </tr>
                    )}
                  </tbody>
                </table>
              </div>
            </div>
          )}
        </div>
      )}

      {error && (
        <p
          role="alert"
          className="rounded-ui-control bg-ui-danger-soft p-3 text-sm text-ui-danger"
        >
          {error}
        </p>
      )}

      <CompanyFormSection title="Informations générales" description="Identité et coordonnées de votre entreprise." icon={Building2}>
      <div className="flex flex-col gap-2">
        <label htmlFor="name" className={labelClassName}>
          Nom de l&apos;entreprise
        </label>
        <input
          id="name"
          name="name"
          type="text"
          required
          value={companyInfos.name}
          onChange={handleInputChange}
          placeholder="Atelier Onetto"
          className={inputClassName}
        />
      </div>

      <div className="grid gap-4 sm:grid-cols-2">
        <div className="flex flex-col gap-2">
          <label htmlFor="email" className={labelClassName}>
            Email
          </label>
          <input
            id="email"
            name="email"
            type="email"
            required
            value={companyInfos.email}
            onChange={handleInputChange}
            placeholder="contact@entreprise.fr"
            className={inputClassName}
          />
        </div>

        <div className="flex flex-col gap-2">
          <label htmlFor="phoneNumber" className={labelClassName}>
            Téléphone
          </label>
          <input
            id="phoneNumber"
            name="phoneNumber"
            type="tel"
            required
            value={companyInfos.phoneNumber}
            onChange={handleInputChange}
            placeholder="06 12 34 56 78"
            className={inputClassName}
          />
        </div>
      </div>
      </CompanyFormSection>

      <CompanyFormSection title="Identifiants et facturation" description="Informations légales et adresse de facturation électronique." icon={FileText}>
      <div className="grid gap-4 sm:grid-cols-2">
        <div className="flex flex-col gap-2">
          <label htmlFor="electronicAddress" className={labelClassName}>
            Adresse électronique de facturation
          </label>
          <input
            id="electronicAddress"
            name="electronicAddress"
            type="text"
            required
            value={companyInfos.electronicAddress}
            onChange={handleInputChange}
            placeholder={companyInfos.electronicAddressScheme === "PEPPOL" ? "Ex. : 0225:123456789" : "Adresse enregistrée dans l’annuaire"}
            className={inputClassName}
          />
          <p className="text-xs leading-5 text-ui-secondary">Utilisez l’adresse de facturation de votre entreprise. Pour Peppol, conservez le schéma suivi de « : » et de l’identifiant.</p>
          {companyToEdit && superPdpConnection?.status === "ACTIVE" && (
            <button type="button" onClick={() => void loadSuperPdpAddresses()} disabled={isLoadingDirectory}
              className="text-left text-sm font-semibold text-ui-primary hover:text-ui-primary-hover disabled:opacity-60">
              {isLoadingDirectory ? "Chargement…" : "Charger mes adresses SuperPDP"}
            </button>
          )}
          {directoryEntries.length > 0 && (
            <select aria-label="Choisir une adresse de facturation SuperPDP" value="" className={inputClassName}
              onChange={(event) => {
                if (event.target.value) setCompanyInfos((previous) => ({ ...previous, electronicAddress: event.target.value, electronicAddressScheme: "PEPPOL" }));
              }}>
              <option value="">Choisir une adresse puis enregistrer l’entreprise</option>
              {directoryEntries.map(({ identifier }) => <option key={identifier} value={identifier}>{identifier}</option>)}
            </select>
          )}
        </div>
        <div className="flex flex-col gap-2">
          <label htmlFor="electronicAddressScheme" className={labelClassName}>
            Type d&apos;identifiant
          </label>
          <select
            id="electronicAddressScheme"
            name="electronicAddressScheme"
            required
            value={companyInfos.electronicAddressScheme}
            onChange={handleInputChange}
            className={inputClassName}
          >
            <option value="SIREN">SIREN</option>
            <option value="SIRET">SIRET</option>
            <option value="VAT">TVA intracommunautaire</option>
            <option value="GLN">GLN</option>
            <option value="PEPPOL">Peppol</option>
          </select>
        </div>
      </div>

      {companyToEdit && (
        <div className="mt-5 flex flex-col gap-2 border-t border-ui-border pt-5">
          <label htmlFor="b2bInvoiceFormat" className={labelClassName}>
            Format des factures B2B envoyées via SuperPDP
          </label>
          <select
            id="b2bInvoiceFormat"
            name="b2bInvoiceFormat"
            value={companyInfos.b2bInvoiceFormat}
            onChange={handleInputChange}
            className={inputClassName}
          >
            <option value="UBL">UBL (XML structuré)</option>
            <option value="FACTUR_X">Factur-X (PDF avec données XML)</option>
          </select>
          <p className="text-xs leading-5 text-ui-secondary">
            Ce choix s’applique aux nouvelles factures B2B. Les factures déjà transmises ou en cours de renvoi conservent leur format initial.
          </p>
        </div>
      )}

      <div className="grid gap-4 sm:grid-cols-2">
        <div className="flex flex-col gap-2">
          <label htmlFor="legalStatus" className={labelClassName}>
            Statut juridique
          </label>
          <select
            id="legalStatus"
            name="legalStatus"
            required
            value={companyInfos.legalStatus}
            onChange={handleInputChange}
            className={inputClassName}
          >
            {Object.entries(legalStatusLabels).map(([value, label]) => (
              <option key={value} value={value}>
                {label}
              </option>
            ))}
          </select>
        </div>
        <div className="flex flex-col gap-2">
          <label htmlFor="vatRegime" className={labelClassName}>
            Régime de TVA
          </label>
          <select
            id="vatRegime"
            name="vatRegime"
            required
            value={companyInfos.vatRegime}
            onChange={handleInputChange}
            className={inputClassName}
          >
            <option value="VAT_EXEMPTION">Franchise en base de TVA</option>
            <option value="MONTHLY">Régime réel normal mensuel</option>
            <option value="QUARTERLY">Régime réel normal trimestriel</option>
            <option value="SIMPLIFIED">Régime réel simplifié</option>
          </select>
        </div>
      </div>

      <div className="grid gap-4 sm:grid-cols-2">
        <div className="flex flex-col gap-2">
          <label htmlFor="siren" className={labelClassName}>
            SIREN
          </label>
          <input
            id="siren"
            name="siren"
            type="text"
            required
            value={companyInfos.siren}
            onChange={handleInputChange}
            placeholder="123 456 789"
            className={inputClassName}
          />
        </div>

        <div className="flex flex-col gap-2">
          <label htmlFor="siret" className={labelClassName}>
            SIRET
          </label>
          <input
            id="siret"
            name="siret"
            type="text"
            required
            value={companyInfos.siret}
            onChange={handleInputChange}
            placeholder="123 456 789 00012"
            className={inputClassName}
          />
        </div>
      </div>
      </CompanyFormSection>

      <CompanyFormSection title="Adresse de l’entreprise" description="Adresse affichée sur vos documents commerciaux." icon={MapPin}>
      <div className="flex flex-col gap-2">
        <label htmlFor="address" className={labelClassName}>
          Adresse
        </label>
        <input
          id="address"
          name="address"
          type="text"
          required
          value={companyInfos.address}
          onChange={handleInputChange}
          placeholder="10 rue de la Paix"
          className={inputClassName}
        />
      </div>

      <div className="grid gap-4 sm:grid-cols-3">
        <div className="flex flex-col gap-2">
          <label htmlFor="postalCode" className={labelClassName}>
            Code postal
          </label>
          <input
            id="postalCode"
            name="postalCode"
            type="text"
            required
            value={companyInfos.postalCode}
            onChange={handleInputChange}
            placeholder="75001"
            className={inputClassName}
          />
        </div>

        <div className="flex flex-col gap-2">
          <label htmlFor="city" className={labelClassName}>
            Ville
          </label>
          <input
            id="city"
            name="city"
            type="text"
            required
            value={companyInfos.city}
            onChange={handleInputChange}
            placeholder="Paris"
            className={inputClassName}
          />
        </div>

        <div className="flex flex-col gap-2">
          <label htmlFor="country" className={labelClassName}>
            Pays
          </label>
          <input
            id="country"
            name="country"
            type="text"
            required
            value={companyInfos.country}
            onChange={handleInputChange}
            placeholder="France"
            className={inputClassName}
          />
        </div>
      </div>
      </CompanyFormSection>

      <CompanyFormSection title="TVA" description="Précisez les règles applicables à votre entreprise." icon={BadgePercent}>
      <label className="flex w-fit max-w-full items-start gap-3 text-sm leading-5 text-ui-secondary">
        <input
          id="subjectToVat"
          name="subjectToVat"
          type="checkbox"
          checked={companyInfos.subjectToVat}
          onChange={handleInputChange}
          className="mt-0.5 h-4 w-4 shrink-0 rounded border-ui-border accent-ui-primary"
        />
        <span>Cette entreprise est assujettie à la TVA.</span>
      </label>

      <div className="grid gap-3 sm:grid-cols-2">
        <label className="flex w-fit max-w-full items-start gap-3 self-start justify-self-start text-sm leading-5 text-ui-secondary">
          <input
            id="isVatExempt"
            name="isVatExempt"
            type="checkbox"
            checked={companyInfos.isVatExempt}
            onChange={handleInputChange}
            className="mt-0.5 h-4 w-4 shrink-0 rounded border-ui-border accent-ui-primary"
          />
          <span>Cette entreprise bénéficie d&apos;une exonération de TVA.</span>
        </label>
        <div className="flex flex-col gap-2">
          <label htmlFor="vatExigibility" className={labelClassName}>
            Exigibilité de la TVA
          </label>
          <select
            id="vatExigibility"
            name="vatExigibility"
            value={companyInfos.vatExigibility}
            onChange={handleInputChange}
            disabled={!companyInfos.subjectToVat}
            className={inputClassName}
          >
            <option value="UNKNOWN">Je ne sais pas</option>
            <option value="ON_COLLECTION">À l’encaissement</option>
            <option value="ON_DEBITS">Sur les débits / à la facturation</option>
          </select>
          <p className="text-xs leading-5 text-ui-secondary">
            Ce choix sert uniquement à savoir si les paiements doivent être
            déclarés. En cas de doute, vérifiez auprès de votre
            expert-comptable.
          </p>
        </div>
      </div>

      {companyInfos.subjectToVat && (
        <div className="flex flex-col gap-2">
          <label htmlFor="vatNumber" className={labelClassName}>
            Numéro de TVA intracommunautaire
          </label>
          <input
            id="vatNumber"
            name="vatNumber"
            type="text"
            required
            value={companyInfos.vatNumber || ""}
            onChange={handleInputChange}
            placeholder="FR 12 123456789"
            className={inputClassName}
          />
        </div>
      )}
      </CompanyFormSection>

      <CompanyFormSection title="Coordonnées bancaires" description="Utilisées pour les règlements et les documents de facturation." icon={Landmark}>
      <div className="grid gap-4 sm:grid-cols-2">
        <div className="flex flex-col gap-2">
          <label htmlFor="bank" className={labelClassName}>
            Nom de la banque (facultatif)
          </label>
          <input
            id="bank"
            name="bank"
            type="text"
            maxLength={120}
            value={companyInfos.bank ?? ""}
            onChange={handleInputChange}
            className={inputClassName}
          />
        </div>
        <div className="flex flex-col gap-2">
          <label htmlFor="IBAN" className={labelClassName}>
            IBAN
          </label>
          <input
            id="IBAN"
            name="IBAN"
            type="text"
            required
            value={companyInfos.IBAN}
            onChange={handleInputChange}
            placeholder="FR76 3000 1007 9412 3456 7890 123"
            className={inputClassName}
          />
        </div>

        <div className="flex flex-col gap-2">
          <label htmlFor="BIC" className={labelClassName}>
            BIC
          </label>
          <input
            id="BIC"
            name="BIC"
            type="text"
            required
            value={companyInfos.BIC}
            onChange={handleInputChange}
            placeholder="SOGEFRPP"
            className={inputClassName}
          />
        </div>
      </div>
      </CompanyFormSection>

      <div className="flex flex-col-reverse gap-3 rounded-ui-card border border-ui-border bg-ui-surface p-5 shadow-ui-card sm:flex-row sm:justify-end">
        {onCancel && (
          <button
            type="button"
            onClick={onCancel}
            className="min-h-11 rounded-ui-control border border-ui-border px-4 py-2 text-sm font-semibold text-ui-text transition-colors hover:bg-ui-subtle focus-visible:outline-2 focus-visible:outline-ui-primary"
          >
            Annuler
          </button>
        )}
        <button
          type="submit"
          disabled={isSubmitting}
          className="min-h-11 rounded-ui-control bg-ui-primary px-5 py-2 text-sm font-semibold text-white transition-colors hover:bg-ui-primary-hover focus-visible:outline-2 focus-visible:outline-ui-primary disabled:cursor-not-allowed disabled:opacity-60"
        >
          {isSubmitting
            ? "Enregistrement…"
            : companyToEdit
              ? "Enregistrer les modifications"
              : "Créer mon entreprise"}
        </button>
      </div>
    </form>
  );
}

export default CreateCompanyForm;

function getEreportingStatusLabel(status: string) {
  return (
    {
      PENDING: "En attente",
      SUBMITTING: "Transmission en cours",
      SUBMITTED: "Transmis à SuperPDP",
      ACCEPTED: "Accepté",
      REJECTED: "Rejeté",
      FAILED: "Échec de transmission",
    }[status] ?? status
  );
}
