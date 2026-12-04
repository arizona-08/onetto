"use client";

import Link from "next/link";
import { FormEvent, useState } from "react";
import { Mail } from "lucide-react";
import AuthShell from "../AuthShell";
import { AuthFeedback, AuthInput, AuthSubmitButton } from "../AuthFormUI";
import { requestPasswordReset } from "@/lib/auth/auth";
import { ApiError } from "@/lib/api";

function getErrorMessage(error: ApiError): string {
  return Array.isArray(error.message) ? error.message.join(" ") : error.message;
}

export default function ForgotPasswordPage() {
  const [email, setEmail] = useState("");
  const [message, setMessage] = useState("");
  const [error, setError] = useState("");
  const [isLoading, setIsLoading] = useState(false);

  async function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setIsLoading(true);
    setError("");
    setMessage("");
    const result = await requestPasswordReset(email);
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
      title="Mot de passe oublié"
      subtitle="Saisissez votre adresse e-mail pour recevoir un lien de réinitialisation."
    >
      <form className="space-y-4" onSubmit={handleSubmit}>
        <AuthInput
          id="email"
          name="email"
          label="Email"
          icon={Mail}
          type="email"
          required
          autoComplete="email"
          value={email}
          onChange={(event) => setEmail(event.target.value)}
          placeholder="votre@email.com"
        />
        <AuthSubmitButton loading={isLoading}>
          {isLoading ? "Envoi en cours..." : "Envoyer le lien"}
        </AuthSubmitButton>
        {message && <AuthFeedback kind="success">{message}</AuthFeedback>}
        {error && <AuthFeedback kind="error">{error}</AuthFeedback>}
      </form>
      <p className="mt-6 text-sm">
        <Link
          href="/auth/login"
          className="font-semibold text-ui-primary hover:text-ui-primary-hover focus-visible:outline-2 focus-visible:outline-ui-primary"
        >
          Retour à la connexion
        </Link>
      </p>
    </AuthShell>
  );
}
