"use client";

import Link from "next/link";
import { FormEvent, Suspense, useState } from "react";
import { useSearchParams } from "next/navigation";
import { LockKeyhole, ShieldCheck } from "lucide-react";
import AuthShell from "../AuthShell";
import { AuthFeedback, AuthInput, AuthSubmitButton } from "../AuthFormUI";
import { resetPassword } from "@/lib/auth/auth";
import { ApiError } from "@/lib/api";

function getErrorMessage(error: ApiError): string {
  return Array.isArray(error.message) ? error.message.join(" ") : error.message;
}

function ResetPasswordContent() {
  const token = useSearchParams().get("token");
  const [message, setMessage] = useState("");
  const [error, setError] = useState("");
  const [isLoading, setIsLoading] = useState(false);

  async function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!token) {
      setError("Ce lien de réinitialisation est incomplet.");
      return;
    }

    const formData = new FormData(event.currentTarget);
    setIsLoading(true);
    setError("");
    const result = await resetPassword(
      token,
      String(formData.get("password") ?? ""),
      String(formData.get("confirmationPassword") ?? ""),
    );
    setIsLoading(false);

    if (!result.ok) {
      setError(getErrorMessage(result.error));
      return;
    }

    setMessage(result.data.message);
  }

  return (
    <AuthShell
      appearance="minimal"
      title="Nouveau mot de passe"
      subtitle="Choisissez un mot de passe sécurisé d’au moins 8 caractères."
    >
      {message ? (
        <div className="space-y-4">
          <AuthFeedback kind="success">{message}</AuthFeedback>
          <Link
            href="/auth/login"
            className="flex h-11 w-full items-center justify-center rounded-ui-control bg-ui-primary px-4 text-sm font-semibold text-white shadow-ui-card transition-colors hover:bg-ui-primary-hover focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ui-primary"
          >
            Se connecter
          </Link>
        </div>
      ) : (
        <form className="space-y-4" onSubmit={handleSubmit}>
          <AuthInput
            id="password"
            name="password"
            label="Nouveau mot de passe"
            icon={LockKeyhole}
            type="password"
            minLength={8}
            required
            autoComplete="new-password"
          />
          <AuthInput
            id="confirmationPassword"
            name="confirmationPassword"
            label="Confirmer le mot de passe"
            icon={ShieldCheck}
            type="password"
            minLength={8}
            required
            autoComplete="new-password"
          />
          <AuthSubmitButton loading={isLoading} disabled={!token}>
            {isLoading
              ? "Réinitialisation..."
              : "Réinitialiser le mot de passe"}
          </AuthSubmitButton>
          {!token && <AuthFeedback kind="error">Ce lien de réinitialisation est incomplet.</AuthFeedback>}
          {error && <AuthFeedback kind="error">{error}</AuthFeedback>}
        </form>
      )}
    </AuthShell>
  );
}

export default function ResetPasswordPage() {
  return (
    <Suspense fallback={null}>
      <ResetPasswordContent />
    </Suspense>
  );
}
