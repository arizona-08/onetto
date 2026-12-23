import { MailerService } from '@nestjs-modules/mailer';
import { Injectable } from '@nestjs/common';
import {
  AppNotificationType,
  ReminderType,
  SubscriptionPlan,
} from '@prisma/client';

type Attachment = {
  filename: string;
  content: Buffer;
  contentType: string;
};

type MailOptions = {
  to: string;
  subject: string;
  text: string;
  html?: string;
  attachments?: Attachment[];
};

type InvoiceMailInput = {
  clientName: string;
  documentNumber: string | null;
  totalPrice: number;
  paymentDueAt: Date;
  companyName: string;
  companyEmail: string;
  paymentLink: string;
};

type ContractStageInvoiceMailInput = {
  kind: 'DEPOSIT' | 'BALANCE';
  clientName: string;
  documentNumber: string | null;
  estimateNumber: string | null;
  totalPrice: number;
  paymentDueAt: Date;
  companyName: string;
  companyEmail: string;
};

type EstimateMailInput = {
  clientName: string;
  documentNumber: string | null;
  totalPrice: number;
  paymentDueAt: Date;
  senderName: string;
  documentUrl: string;
};

type PaymentConfirmationMailInput = {
  clientName: string;
  documentNumber: string | null;
  totalPrice: number;
  companyName: string;
  companyEmail: string;
};

type PaymentReceiptMailInput = {
  clientName: string;
  documentNumber: string | null;
  amount: number;
  companyName: string;
  companyEmail: string;
};

type AppNotificationMailInput = {
  type?: AppNotificationType;
  title: string;
  message: string;
  href?: string;
};

type EmailVerificationMailInput = {
  verificationUrl: string;
};

type PasswordResetMailInput = {
  resetUrl: string;
};

type ReminderMailInput = {
  clientName: string;
  documentNumber: string | null;
  dueAt: Date | null;
  action?: { label: string; url: string };
  instalmentNumber?: number;
  instalmentAmount?: number;
};

type AdminCheckoutMailInput = {
  firstname: string;
  targetPlan: SubscriptionPlan;
  checkoutUrl: string;
};

type AdminPlanChangeMailInput = {
  firstname: string;
  targetPlan: SubscriptionPlan;
  effectiveAt: Date | null;
};

type AdminUpgradeSuccessMailInput = {
  firstname: string;
  previousPlan: SubscriptionPlan;
  targetPlan: SubscriptionPlan;
  invoiceNumber: string | null;
  totalInCents: number;
  currency: string;
  invoicePdfUrl: string;
};

type AdminUserInvitationMailInput = {
  email: string;
  plan: SubscriptionPlan;
  discountPercent: number;
  invitationUrl: string;
};

const planLabels: Record<SubscriptionPlan, string> = {
  FREE: 'Gratuit',
  STARTER_MONTHLY: 'Starter — Mensuel',
  STARTER_YEARLY: 'Starter — Annuel',
  PRO_MONTHLY: 'Pro — Mensuel',
  PRO_YEARLY: 'Pro — Annuel',
};

const notificationStyles: Record<
  AppNotificationType,
  { badge: string; actionLabel: string; note: string }
> = {
  COMPANY_CLOSED: {
    badge: 'ESPACE ENTREPRISE FERMÉ',
    actionLabel: 'Voir dans Onetto',
    note: 'Votre accès opérationnel à cette entreprise est terminé.',
  },
  SUPPLIER_INVOICE_RECEIVED: {
    badge: 'FACTURE FOURNISSEUR',
    actionLabel: 'Voir la facture fournisseur',
    note: 'Retrouvez cette facture dans le centre de notifications de votre espace Onetto.',
  },
  PAYMENT_SUBMITTED: {
    badge: 'PAIEMENT EN COURS',
    actionLabel: 'Suivre le paiement',
    note: 'Le paiement est en cours de traitement. Suivez son statut depuis votre espace Onetto.',
  },
  PAYMENT_SUCCEEDED: {
    badge: 'RÈGLEMENT REÇU',
    actionLabel: 'Voir la facture',
    note: 'Retrouvez les détails du règlement dans votre espace Onetto.',
  },
  PAYMENT_FAILED: {
    badge: 'PAIEMENT ÉCHOUÉ',
    actionLabel: 'Voir la facture',
    note: 'Consultez la facture et son statut de paiement dans votre espace Onetto.',
  },
  ESTIMATE_ACCEPTED: {
    badge: 'DEVIS ACCEPTÉ',
    actionLabel: 'Consulter le devis',
    note: 'Retrouvez les détails du devis et préparez la suite depuis votre espace Onetto.',
  },
  ESTIMATE_RENEGOTIATED: {
    badge: 'DEVIS À RÉVISER',
    actionLabel: 'Consulter le devis',
    note: 'Retrouvez la demande du client dans votre espace Onetto.',
  },
  ESTIMATE_REJECTED: {
    badge: 'DEVIS REFUSÉ',
    actionLabel: 'Consulter le devis',
    note: 'Retrouvez les détails du devis dans votre espace Onetto.',
  },
  CONTRACT_MANDATE_ACTIVE: {
    badge: 'MANDAT AUTORISÉ',
    actionLabel: 'Consulter le devis',
    note: 'Retrouvez les étapes du projet dans votre espace Onetto.',
  },
};

const formatAmount = (amount: number) => `${amount.toFixed(2)} €`;
const formatDate = (date: Date) => date.toLocaleDateString('fr-FR');

@Injectable()
export class MailService {
  constructor(private readonly mailerService: MailerService) {}

  async sendMail({ to, subject, text, html, attachments }: MailOptions) {
    await this.mailerService.sendMail({
      to,
      subject,
      text,
      html,
      attachments,
    });
  }

  createAppNotificationMail(
    input: AppNotificationMailInput,
  ): Pick<MailOptions, 'subject' | 'text' | 'html'> {
    const link = input.href
      ? `${process.env.FRONTEND_URL}${input.href}`
      : undefined;
    const style = input.type ? notificationStyles[input.type] : undefined;
    return {
      subject: `Onetto — ${input.title}`,
      text: `${input.title}\n\n${input.message}${link ? `\n\nVoir dans Onetto : ${link}` : ''}`,
      html: this.createEmailLayout({
        badge: style?.badge ?? 'NOTIFICATION ONETTO',
        title: this.escapeHtml(input.title),
        greeting: 'Bonjour,',
        message: this.escapeHtml(input.message),
        details:
          input.type === 'ESTIMATE_ACCEPTED'
            ? this.createDetailsTable([['Statut du devis', 'Accepté']])
            : '',
        action: link
          ? {
              label: style?.actionLabel ?? 'Voir dans Onetto',
              url: this.escapeHtml(link),
            }
          : undefined,
        footer: 'Onetto · Votre espace documentaire',
        note: style?.note ?? 'Retrouvez les détails dans votre espace Onetto.',
      }),
    };
  }

  createEmailVerificationMail(
    input: EmailVerificationMailInput,
  ): Pick<MailOptions, 'subject' | 'text' | 'html'> {
    return {
      subject: 'Confirmez votre adresse e-mail — Onetto',
      text: [
        'Bienvenue sur Onetto,',
        '',
        'Confirmez votre adresse e-mail pour activer votre compte :',
        input.verificationUrl,
        '',
        'Ce lien expire dans 24 heures. Si vous n’avez pas créé de compte, vous pouvez ignorer cet e-mail.',
      ].join('\n'),
      html: this.createAuthenticationTemplate({
        eyebrow: 'ACTIVATION DU COMPTE',
        title: 'Bienvenue sur Onetto',
        message:
          'Confirmez votre adresse e-mail pour activer votre compte et accéder à votre espace de gestion.',
        actionLabel: 'Confirmer mon adresse e-mail',
        actionUrl: input.verificationUrl,
        expiry: 'Ce lien expire dans 24 heures.',
        notice:
          'Vous n’avez pas créé de compte ? Vous pouvez ignorer cet e-mail.',
      }),
    };
  }

  createPasswordResetMail(
    input: PasswordResetMailInput,
  ): Pick<MailOptions, 'subject' | 'text' | 'html'> {
    return {
      subject: 'Réinitialisez votre mot de passe — Onetto',
      text: [
        'Bonjour,',
        '',
        'Vous avez demandé la réinitialisation de votre mot de passe Onetto.',
        'Choisissez un nouveau mot de passe ici :',
        input.resetUrl,
        '',
        'Ce lien expire dans une heure. Si vous n’êtes pas à l’origine de cette demande, ignorez cet e-mail.',
      ].join('\n'),
      html: this.createAuthenticationTemplate({
        eyebrow: 'SÉCURITÉ DU COMPTE',
        title: 'Réinitialisez votre mot de passe',
        message:
          'Une demande de réinitialisation de votre mot de passe Onetto a été reçue.',
        actionLabel: 'Choisir un nouveau mot de passe',
        actionUrl: input.resetUrl,
        expiry: 'Ce lien expire dans une heure.',
        notice:
          'Vous n’êtes pas à l’origine de cette demande ? Vous pouvez ignorer cet e-mail : votre mot de passe actuel reste inchangé.',
      }),
    };
  }

  createAdminCheckoutMail(
    input: AdminCheckoutMailInput,
  ): Pick<MailOptions, 'subject' | 'text' | 'html'> {
    const plan = planLabels[input.targetPlan];
    const greeting = `Bonjour ${input.firstname},`;
    return {
      subject: `Finalisez votre abonnement ${plan} — Onetto`,
      text: [
        greeting,
        '',
        `L’équipe Onetto a préparé votre passage à l’offre ${plan}.`,
        'Pour l’activer, finalisez votre paiement sécurisé sur Stripe :',
        input.checkoutUrl,
        '',
        'Votre nouvelle offre ne sera active qu’après confirmation du paiement.',
        'Si vous n’attendiez pas ce changement, contactez notre équipe.',
      ].join('\n'),
      html: this.createEmailLayout({
        badge: 'ABONNEMENT ONETTO',
        title: 'Votre nouvelle offre vous attend',
        greeting: this.escapeHtml(greeting),
        message: `L’équipe Onetto a préparé votre passage à l’offre <strong>${this.escapeHtml(plan)}</strong>. Finalisez votre paiement sécurisé pour l’activer.`,
        details: this.createDetailsTable([
          ['Nouvelle offre', this.escapeHtml(plan)],
        ]),
        action: {
          label: 'Finaliser mon abonnement',
          url: this.escapeHtml(input.checkoutUrl),
        },
        footer: 'Onetto · Votre espace professionnel',
        note: 'Votre nouvelle offre sera activée après confirmation du paiement. Si vous n’attendiez pas ce changement, contactez notre équipe.',
      }),
    };
  }

  createAdminUserInvitationMail(
    input: AdminUserInvitationMailInput,
  ): Pick<MailOptions, 'subject' | 'text' | 'html'> {
    const plan = planLabels[input.plan];
    const isFree = input.plan === 'FREE';
    const discount = `${input.discountPercent} %`;
    const details: Array<[string, string]> = [
      ['Offre invitée', this.escapeHtml(plan)],
    ];

    if (!isFree) {
      details.push(['Remise récurrente', this.escapeHtml(discount)]);
    }

    details.push(['Adresse invitée', this.escapeHtml(input.email)]);
    return {
      subject: isFree
        ? 'Votre invitation Onetto — offre gratuite'
        : `Votre invitation Onetto ${plan} — ${discount} de remise`,
      text: [
        'Bonjour,',
        '',
        `L’équipe Onetto vous invite à découvrir l’offre ${plan}.`,
        isFree
          ? 'Cette offre est gratuite et ne nécessite aucun paiement.'
          : `Une remise de ${discount} s’appliquera à chaque facture de cet abonnement.`,
        `Créez votre compte avec ${input.email} pour en profiter :`,
        input.invitationUrl,
        '',
        isFree
          ? 'Cette invitation est valable 30 jours.'
          : 'Cette invitation est valable 30 jours. Votre abonnement ne sera activé qu’après votre paiement sécurisé sur Stripe.',
        'Si vous n’attendiez pas cette invitation, vous pouvez ignorer ce message.',
      ].join('\n'),
      html: this.createEmailLayout({
        badge: 'INVITATION ONETTO',
        title: isFree
          ? 'Votre accès gratuit vous attend'
          : 'Votre offre à tarif réduit vous attend',
        greeting: 'Bonjour,',
        message: isFree
          ? `L’équipe Onetto vous invite à découvrir <strong>${this.escapeHtml(plan)}</strong>. Créez votre compte pour commencer, sans paiement.`
          : `L’équipe Onetto vous invite à découvrir <strong>${this.escapeHtml(plan)}</strong>. Profitez de <strong>${this.escapeHtml(discount)} de remise</strong> sur chaque facture de cet abonnement.`,
        details: this.createDetailsTable(details),
        action: {
          label: 'Créer mon compte',
          url: this.escapeHtml(input.invitationUrl),
        },
        footer: 'Onetto · Votre espace professionnel',
        note: isFree
          ? 'Invitation valable 30 jours. Aucun paiement n’est nécessaire. Si vous n’attendiez pas cette invitation, ignorez ce message.'
          : 'Invitation valable 30 jours. Aucun abonnement payant ne sera activé avant votre paiement sécurisé sur Stripe. Si vous n’attendiez pas cette invitation, ignorez ce message.',
      }),
    };
  }

  createAdminPlanChangeMail(
    input: AdminPlanChangeMailInput,
  ): Pick<MailOptions, 'subject' | 'text' | 'html'> {
    const plan = planLabels[input.targetPlan];
    const effectiveDate = input.effectiveAt
      ? formatDate(input.effectiveAt)
      : null;
    const timing = effectiveDate
      ? `Votre offre actuelle reste disponible jusqu’au ${effectiveDate}. La nouvelle offre prendra effet à cette date.`
      : 'Cette offre est effective dès maintenant.';
    return {
      subject: `Modification de votre abonnement Onetto — ${plan}`,
      text: [
        `Bonjour ${input.firstname},`,
        '',
        `Votre abonnement Onetto évolue vers l’offre ${plan}.`,
        timing,
        '',
        'Aucune action ni paiement immédiat n’est requis de votre part.',
      ].join('\n'),
      html: this.createEmailLayout({
        badge: 'ÉVOLUTION DE VOTRE OFFRE',
        title: effectiveDate
          ? 'Votre changement d’offre est programmé'
          : 'Votre offre a été mise à jour',
        greeting: this.escapeHtml(`Bonjour ${input.firstname},`),
        message: `Votre abonnement Onetto évolue vers l’offre <strong>${this.escapeHtml(plan)}</strong>. ${this.escapeHtml(timing)}`,
        details: this.createDetailsTable([
          ['Nouvelle offre', this.escapeHtml(plan)],
          ['Date d’effet', effectiveDate ?? 'Dès maintenant'],
        ]),
        footer: 'Onetto · Votre espace professionnel',
        note: 'Aucune action ni paiement immédiat n’est requis de votre part.',
      }),
    };
  }

  createAdminUpgradeSuccessMail(
    input: AdminUpgradeSuccessMailInput,
  ): Pick<MailOptions, 'subject' | 'text' | 'html'> {
    const previousPlan = planLabels[input.previousPlan];
    const targetPlan = planLabels[input.targetPlan];
    const amount = new Intl.NumberFormat('fr-FR', {
      style: 'currency',
      currency: input.currency.toUpperCase(),
    }).format(input.totalInCents / 100);
    const invoiceNumber = input.invoiceNumber ?? 'Stripe';
    return {
      subject: `Votre offre ${targetPlan} est active — facture Onetto`,
      text: [
        `Bonjour ${input.firstname},`,
        '',
        `Votre passage de ${previousPlan} à ${targetPlan} est confirmé.`,
        `Montant réglé : ${amount}.`,
        `Votre facture ${invoiceNumber}, détaillant le prorata, est jointe à ce message.`,
        `Vous pouvez aussi la télécharger ici : ${input.invoicePdfUrl}`,
        '',
        'Merci pour votre confiance.',
      ].join('\n'),
      html: this.createEmailLayout({
        badge: 'PAIEMENT CONFIRMÉ',
        title: 'Votre nouvelle offre est active',
        greeting: this.escapeHtml(`Bonjour ${input.firstname},`),
        message: `Votre passage de <strong>${this.escapeHtml(previousPlan)}</strong> à <strong>${this.escapeHtml(targetPlan)}</strong> est confirmé. La facture détaillant le prorata est jointe à ce message.`,
        details: this.createDetailsTable([
          ['Nouvelle offre', this.escapeHtml(targetPlan)],
          ['Montant réglé', this.escapeHtml(amount)],
          ['Facture', this.escapeHtml(invoiceNumber)],
        ]),
        action: {
          label: 'Télécharger ma facture',
          url: this.escapeHtml(input.invoicePdfUrl),
        },
        footer: 'Onetto · Votre espace professionnel',
        note: 'Merci pour votre confiance. Votre nouvelle offre est disponible dans votre espace Onetto.',
      }),
    };
  }

  private createAuthenticationTemplate(input: {
    eyebrow: string;
    title: string;
    message: string;
    actionLabel: string;
    actionUrl: string;
    expiry: string;
    notice: string;
  }): string {
    const actionUrl = this.escapeHtml(input.actionUrl);

    return `<!doctype html>
<html lang="fr">
  <head>
    <meta charset="utf-8">
    <meta name="viewport" content="width=device-width, initial-scale=1">
    <meta name="x-apple-disable-message-reformatting">
    <title>${this.escapeHtml(input.title)} — Onetto</title>
  </head>
  <body style="margin:0;padding:0;background:#F9F9FB;color:#231942;font-family:Arial,sans-serif;">
    <table role="presentation" width="100%" cellspacing="0" cellpadding="0" border="0" style="width:100%;background:#F9F9FB;">
      <tr>
        <td align="center" style="padding:36px 16px;">
          <table role="presentation" width="100%" cellspacing="0" cellpadding="0" border="0" style="width:100%;max-width:600px;">
            <tr>
              <td style="padding:0 8px 18px;color:#454ADE;font-family:Arial,sans-serif;font-size:26px;font-weight:800;letter-spacing:1.5px;">ONETTO</td>
            </tr>
            <tr>
              <td style="overflow:hidden;border:1px solid #E6E6F2;border-radius:16px;background:#FFFFFF;">
                <table role="presentation" width="100%" cellspacing="0" cellpadding="0" border="0">
                  <tr>
                    <td style="height:6px;background:#454ADE;font-size:0;line-height:0;">&nbsp;</td>
                  </tr>
                  <tr>
                    <td style="padding:40px 40px 16px;">
                      <p style="margin:0 0 18px;color:#454ADE;font-size:11px;font-weight:700;letter-spacing:1.2px;">${this.escapeHtml(input.eyebrow)}</p>
                      <h1 style="margin:0;color:#231942;font-size:28px;line-height:36px;font-weight:700;letter-spacing:-0.4px;">${this.escapeHtml(input.title)}</h1>
                      <p style="margin:18px 0 0;color:#5B5870;font-size:16px;line-height:25px;">${this.escapeHtml(input.message)}</p>
                    </td>
                  </tr>
                  <tr>
                    <td style="padding:16px 40px 28px;">
                      <a href="${actionUrl}" style="display:inline-block;border-radius:8px;background:#454ADE;color:#FFFFFF;font-size:15px;font-weight:700;line-height:20px;padding:14px 20px;text-decoration:none;">${this.escapeHtml(input.actionLabel)}</a>
                    </td>
                  </tr>
                  <tr>
                    <td style="padding:0 40px 32px;">
                      <table role="presentation" width="100%" cellspacing="0" cellpadding="0" border="0" style="border-radius:8px;background:#F2F2FE;">
                        <tr>
                          <td style="padding:14px 16px;color:#454ADE;font-size:13px;line-height:20px;">${this.escapeHtml(input.expiry)}</td>
                        </tr>
                      </table>
                      <p style="margin:20px 0 0;color:#77738C;font-size:13px;line-height:20px;">${this.escapeHtml(input.notice)}</p>
                    </td>
                  </tr>
                </table>
              </td>
            </tr>
            <tr>
              <td style="padding:20px 16px 0;color:#918EA1;font-size:12px;line-height:18px;text-align:center;">Si le bouton ne fonctionne pas, copiez ce lien dans votre navigateur :<br><a href="${actionUrl}" style="color:#454ADE;word-break:break-all;">${actionUrl}</a></td>
            </tr>
            <tr>
              <td style="padding:18px 16px 0;color:#AAA7B5;font-size:12px;text-align:center;">© ${new Date().getFullYear()} Onetto</td>
            </tr>
          </table>
        </td>
      </tr>
    </table>
  </body>
</html>`;
  }

  private escapeHtml(value: string): string {
    return value.replace(
      /[&<>'"]/g,
      (character) =>
        ({
          '&': '&amp;',
          '<': '&lt;',
          '>': '&gt;',
          "'": '&#39;',
          '"': '&quot;',
        })[character] ?? character,
    );
  }

  createInvoiceMail(
    input: InvoiceMailInput,
  ): Pick<MailOptions, 'subject' | 'text' | 'html'> {
    return {
      subject: `Votre facture ${input.documentNumber}`,
      text: this.createInvoiceText(input),
      html: this.createInvoiceTemplate(input),
    };
  }

  createContractStageInvoiceMail(
    input: ContractStageInvoiceMailInput,
  ): Pick<MailOptions, 'subject' | 'text' | 'html'> {
    const label =
      input.kind === 'DEPOSIT' ? 'facture d’acompte' : 'facture finale';
    const subject = `${input.kind === 'DEPOSIT' ? 'Facture d’acompte' : 'Facture finale'} ${input.documentNumber}`;
    const notice =
      'Aucun prélèvement n’est déclenché par cet envoi. Vous serez informé avant tout prélèvement SEPA.';

    return {
      subject,
      text: [
        `Bonjour ${input.clientName},`,
        '',
        `Veuillez trouver ci-joint la ${label} ${input.documentNumber} relative au devis ${input.estimateNumber}.`,
        `Montant à régler : ${formatAmount(input.totalPrice)}.`,
        `Date d’échéance : ${formatDate(input.paymentDueAt)}.`,
        notice,
        '',
        input.companyName,
      ].join('\n'),
      html: this.createEmailLayout({
        badge:
          input.kind === 'DEPOSIT' ? 'FACTURE D’ACOMPTE' : 'FACTURE FINALE',
        title:
          input.kind === 'DEPOSIT'
            ? 'Votre facture d’acompte est prête'
            : 'Votre facture finale est prête',
        greeting: `Bonjour ${this.escapeHtml(input.clientName)},`,
        message: `Veuillez trouver en pièce jointe votre ${label} <strong>${this.escapeHtml(input.documentNumber ?? '')}</strong> relative au devis <strong>${this.escapeHtml(input.estimateNumber ?? '')}</strong>.`,
        details: this.createDetailsTable([
          ['Montant à régler', formatAmount(input.totalPrice)],
          ['Date d’échéance', formatDate(input.paymentDueAt)],
        ]),
        footer: `${this.escapeHtml(input.companyName)} · ${this.escapeHtml(input.companyEmail)}`,
        note: notice,
      }),
    };
  }

  createEstimateMail(
    input: EstimateMailInput,
  ): Pick<MailOptions, 'subject' | 'text' | 'html'> {
    return {
      subject: `Votre devis ${input.documentNumber}`,
      text: this.createEstimateText(input),
      html: this.createEstimateTemplate(input),
    };
  }

  createInvoicePaymentRetryMail(
    input: InvoiceMailInput,
  ): Pick<MailOptions, 'subject' | 'text' | 'html'> {
    return {
      subject: `Nouveau lien de paiement — facture ${input.documentNumber}`,
      text: this.createInvoicePaymentRetryText(input),
      html: this.createInvoicePaymentRetryTemplate(input),
    };
  }

  createInvoicePaymentLinkResendMail(
    input: InvoiceMailInput,
  ): Pick<MailOptions, 'subject' | 'text' | 'html'> {
    return {
      subject: `Lien de paiement — facture ${input.documentNumber}`,
      text: [
        `Bonjour ${input.clientName},`,
        '',
        `${input.companyName} vous renvoie le lien de paiement de la facture ${input.documentNumber}.`,
        `Montant total : ${formatAmount(input.totalPrice)}`,
        `Date d'échéance : ${formatDate(input.paymentDueAt)}`,
        '',
        'Payer la facture :',
        input.paymentLink,
        '',
        `Pour toute question, contactez ${input.companyName} à ${input.companyEmail}.`,
      ].join('\n'),
      html: this.createInvoicePaymentLinkResendTemplate(input),
    };
  }

  createInstalmentMandateRenewalMail(
    input: InvoiceMailInput,
  ): Pick<MailOptions, 'subject' | 'text' | 'html'> {
    return {
      subject: `Nouvelle autorisation de prélèvement — facture ${input.documentNumber}`,
      text: [
        `Bonjour ${input.clientName},`,
        '',
        `Le mandat de prélèvement associé à votre facture ${input.documentNumber} n’est plus valide.`,
        'Une nouvelle autorisation est nécessaire pour régler les échéances restantes.',
        '',
        'Autoriser le prélèvement sécurisé :',
        input.paymentLink,
        '',
        'Merci.',
      ].join('\n'),
      html: this.createInvoiceTemplate({
        ...input,
        paymentLink: input.paymentLink,
      }),
    };
  }

  createPaymentConfirmationMail(
    input: PaymentConfirmationMailInput,
  ): Pick<MailOptions, 'subject' | 'text' | 'html'> {
    return {
      subject: `Paiement confirmé — facture ${input.documentNumber}`,
      text: this.createPaymentConfirmationText(input),
      html: this.createPaymentConfirmationTemplate(input),
    };
  }

  createPaymentReceiptMail(
    input: PaymentReceiptMailInput,
  ): Pick<MailOptions, 'subject' | 'text' | 'html'> {
    return {
      subject: `Règlement reçu — facture ${input.documentNumber}`,
      text: [
        `Bonjour ${input.clientName},`,
        '',
        `Nous confirmons la réception de votre règlement de ${formatAmount(input.amount)} pour la facture ${input.documentNumber}.`,
        '',
        'Merci pour votre paiement.',
      ].join('\n'),
      html: this.createPaymentReceiptTemplate(input),
    };
  }

  createPaymentSubmittedMail(
    input: PaymentReceiptMailInput,
  ): Pick<MailOptions, 'subject' | 'text' | 'html'> {
    return {
      subject: `Prélèvement en cours — facture ${input.documentNumber}`,
      text: [
        `Bonjour ${input.clientName},`,
        '',
        `Votre prélèvement de ${formatAmount(input.amount)} pour la facture ${input.documentNumber} a été transmis à votre banque.`,
        'Le règlement sera confirmé dès que GoCardless nous en aura confirmé la réception.',
        '',
        'Nous vous tiendrons informé(e).',
      ].join('\n'),
      html: this.createPaymentSubmittedTemplate(input),
    };
  }

  createReminderMail(
    input: ReminderMailInput,
    reminderType: ReminderType,
  ): Pick<MailOptions, 'subject' | 'text' | 'html'> {
    const content = this.getReminderContent(reminderType, input);
    const dueDate = input.dueAt ? formatDate(input.dueAt) : null;

    return {
      subject: content.subject,
      text: [
        `Bonjour ${input.clientName},`,
        '',
        content.text,
        dueDate ? `${content.dueDateLabel} : ${dueDate}` : null,
        '',
        content.closing,
      ]
        .filter((line): line is string => line !== null)
        .join('\n'),
      html: this.createReminderTemplate(input, content),
    };
  }

  private createInvoiceText(input: InvoiceMailInput): string {
    return [
      `Bonjour ${input.clientName},`,
      '',
      `Veuillez trouver en pièce jointe votre facture ${input.documentNumber}, émise par ${input.companyName}.`,
      `Montant total : ${formatAmount(input.totalPrice)}`,
      `Date d'échéance : ${formatDate(input.paymentDueAt)}`,
      '',
      'Vous pouvez également payer votre facture en ligne :',
      input.paymentLink,
      '',
      'Merci.',
    ].join('\n');
  }

  private createEstimateText(input: EstimateMailInput): string {
    return [
      `Bonjour ${input.clientName},`,
      '',
      `${input.senderName} vous a envoyé le devis ${input.documentNumber}.`,
      `Montant proposé : ${formatAmount(input.totalPrice)}`,
      `Valable jusqu'au : ${formatDate(input.paymentDueAt)}`,
      'Une copie PDF du devis est jointe à ce message.',
      '',
      'Consultez le devis et répondez depuis votre espace dédié :',
      input.documentUrl,
      '',
      'Merci.',
    ].join('\n');
  }

  private createInvoicePaymentRetryText(input: InvoiceMailInput): string {
    return [
      `Bonjour ${input.clientName},`,
      '',
      `Le règlement de votre facture ${input.documentNumber} n'a pas pu aboutir.`,
      `Montant total : ${formatAmount(input.totalPrice)}`,
      `Date d'échéance : ${formatDate(input.paymentDueAt)}`,
      '',
      'Un nouveau lien de paiement sécurisé a été généré. Vous pouvez réessayer ici :',
      input.paymentLink,
      '',
      'Merci.',
    ].join('\n');
  }

  private createPaymentConfirmationText(
    input: PaymentConfirmationMailInput,
  ): string {
    return [
      `Bonjour ${input.clientName},`,
      '',
      `Nous vous confirmons la bonne réception du règlement de votre facture ${input.documentNumber}.`,
      `Montant réglé : ${formatAmount(input.totalPrice)}`,
      '',
      'Merci pour votre paiement.',
    ].join('\n');
  }

  private getReminderContent(
    reminderType: ReminderType,
    input: ReminderMailInput,
  ): {
    badge: string;
    title: string;
    subject: string;
    text: string;
    html: string;
    dueDateLabel: string;
    closing: string;
  } {
    const document = input.documentNumber ?? 'concerné';

    switch (reminderType) {
      case 'ESTIMATE_PENDING':
        return {
          badge: 'RELANCE DEVIS',
          title: 'Votre réponse est attendue',
          subject: `Relance — devis ${document}`,
          text: `Nous n'avons pas encore reçu votre réponse concernant le devis ${document}.`,
          html: `Nous n'avons pas encore reçu votre réponse concernant le devis <strong>${document}</strong>.`,
          dueDateLabel: 'Date limite de réponse',
          closing: 'Merci de nous faire part de votre décision.',
        };
      case 'ESTIMATE_PENDING_BEFORE_DUE_DATE':
        return {
          badge: 'DEVIS BIENTÔT EXPIRÉ',
          title: 'Votre devis arrive à échéance',
          subject: `Votre devis ${document} arrive bientôt à échéance`,
          text: `Le devis ${document} arrive prochainement à échéance.`,
          html: `Le devis <strong>${document}</strong> arrive prochainement à échéance.`,
          dueDateLabel: 'Date d’échéance',
          closing: 'Merci de nous transmettre votre réponse avant cette date.',
        };
      case 'INVOICE_BEFORE_DUE_DATE':
        return {
          badge: 'ÉCHÉANCE PROCHE',
          title: 'Votre facture arrive à échéance',
          subject: `Votre facture ${document} arrive bientôt à échéance`,
          text: `La facture ${document} arrive prochainement à échéance.`,
          html: `La facture <strong>${document}</strong> arrive prochainement à échéance.`,
          dueDateLabel: 'Date d’échéance',
          closing: 'Merci de prévoir son règlement avant cette date.',
        };
      case 'INVOICE_OVERDUE_FIRST':
        return {
          badge: 'FACTURE EN RETARD',
          title: 'Votre facture est arrivée à échéance',
          subject: `Relance de paiement — facture ${document}`,
          text: `Sauf erreur de notre part, la facture ${document} n'a pas encore été réglée.`,
          html: `Sauf erreur de notre part, la facture <strong>${document}</strong> n'a pas encore été réglée.`,
          dueDateLabel: 'Échéance dépassée depuis le',
          closing:
            'Nous vous remercions de régulariser la situation dès que possible.',
        };
      case 'INVOICE_OVERDUE_SECOND':
        return {
          badge: 'DEUXIÈME RELANCE',
          title: 'Votre facture reste impayée',
          subject: `Deuxième relance de paiement — facture ${document}`,
          text: `Malgré notre précédent rappel, la facture ${document} reste impayée.`,
          html: `Malgré notre précédent rappel, la facture <strong>${document}</strong> reste impayée.`,
          dueDateLabel: 'Échéance dépassée depuis le',
          closing:
            'Merci de procéder à son règlement dans les meilleurs délais.',
        };
      case 'INSTALMENT_MANDATE_AFTER_ISSUE':
        return {
          badge: 'AUTORISATION REQUISE',
          title: 'Finalisez votre paiement en plusieurs fois',
          subject: `Autorisation de prélèvement requise — facture ${document}`,
          text: `Pour mettre en place le paiement en plusieurs fois de la facture ${document}, vous devez encore autoriser le prélèvement.`,
          html: `Pour mettre en place le paiement en plusieurs fois de la facture <strong>${document}</strong>, vous devez encore autoriser le prélèvement.`,
          dueDateLabel: 'Autorisation attendue avant le',
          closing: 'Merci de finaliser cette autorisation dès que possible.',
        };
      case 'INSTALMENT_MANDATE_BEFORE_AUTHORIZATION_DEADLINE':
        return {
          badge: 'AUTORISATION BIENTÔT ÉCHUE',
          title: 'Votre autorisation de prélèvement est attendue',
          subject: `Autorisez votre échéancier avant le délai — facture ${document}`,
          text: `L’autorisation du prélèvement pour la facture ${document} doit être finalisée prochainement afin que votre échéancier puisse démarrer.`,
          html: `L’autorisation du prélèvement pour la facture <strong>${document}</strong> doit être finalisée prochainement afin que votre échéancier puisse démarrer.`,
          dueDateLabel: 'Date limite d’autorisation',
          closing: 'Merci de finaliser cette autorisation avant cette date.',
        };

      case 'INSTALMENT_PAYMENT_OVERDUE': {
        const instalment = input.instalmentNumber
          ? `n°${input.instalmentNumber}`
          : '';
        const amount = input.instalmentAmount
          ? ` de ${formatAmount(input.instalmentAmount)}`
          : '';
        return {
          badge: 'ÉCHÉANCE IMPAYÉE',
          title: 'Une échéance reste impayée',
          subject: `Relance d’échéance ${instalment} — facture ${document}`,
          text: `L’échéance ${instalment}${amount} de la facture ${document} n’a pas été réglée.`,
          html: `L’échéance <strong>${instalment}${amount}</strong> de la facture <strong>${document}</strong> n’a pas été réglée.`,
          dueDateLabel: 'Date prévue de règlement',
          closing: 'Merci de régulariser cette échéance dès que possible.',
        };
      }
    }
  }

  async sendPenaltyStatement(to: string, content: Buffer) {
    const text =
      'Vous trouverez en pièce jointe le décompte daté des frais de retard. Le règlement de ces frais est distinct de celui de la facture. Tenez compte des versements effectués depuis cette date.';
    await this.sendMail({
      to,
      subject: 'Décompte des pénalités de retard',
      text,
      html: this.createEmailLayout({
        badge: 'DÉCOMPTE',
        title: 'Frais de retard',
        greeting: 'Bonjour,',
        message: text,
        details: '',
        footer: 'Onetto',
        note: 'Contactez votre fournisseur pour les modalités de règlement.',
      }),
      attachments: [
        { filename: 'decompte.pdf', content, contentType: 'application/pdf' },
      ],
    });
  }

  private createReminderTemplate(
    input: ReminderMailInput,
    content: ReturnType<MailService['getReminderContent']>,
  ): string {
    const details = input.dueAt
      ? this.createDetailsTable([
          [content.dueDateLabel, formatDate(input.dueAt)],
        ])
      : '';

    return this.createEmailLayout({
      badge: content.badge,
      title: content.title,
      greeting: `Bonjour ${input.clientName},`,
      message: content.html,
      details,
      action: input.action,
      footer: 'Onetto · Votre espace documentaire',
      note: content.closing,
    });
  }

  private createInvoiceTemplate(input: InvoiceMailInput): string {
    const details = this.createDetailsTable([
      ['Montant total', formatAmount(input.totalPrice)],
      ['Date d’échéance', formatDate(input.paymentDueAt)],
    ]);

    return this.createEmailLayout({
      badge: 'FACTURE',
      title: 'Votre facture est prête',
      greeting: `Bonjour ${input.clientName},`,
      message: `Veuillez trouver en pièce jointe votre facture <strong>${input.documentNumber}</strong>.`,
      details,
      action: { label: 'Payer la facture', url: input.paymentLink },
      footer: `${input.companyName} · ${input.companyEmail}`,
      note: `Pour toute question, vous pouvez contacter ${input.companyName} à ${input.companyEmail}.`,
    });
  }

  private createEstimateTemplate(input: EstimateMailInput): string {
    const details = this.createDetailsTable([
      ['Montant proposé', formatAmount(input.totalPrice)],
      ['Valable jusqu’au', formatDate(input.paymentDueAt)],
    ]);

    return this.createEmailLayout({
      badge: 'DEVIS',
      title: 'Un devis vous attend',
      greeting: `Bonjour ${input.clientName},`,
      message: `${input.senderName} vous a envoyé le devis <strong>${input.documentNumber}</strong>. Consultez-le, puis acceptez-le, refusez-le ou demandez des ajustements depuis votre espace dédié.`,
      details,
      action: { label: 'Consulter le devis', url: input.documentUrl },
      footer: 'Onetto · Votre espace documentaire',
      note: 'Une copie PDF du devis est jointe à ce message. Ce lien est personnel et vous permet d’échanger directement au sujet du devis.',
    });
  }

  private createInvoicePaymentRetryTemplate(input: InvoiceMailInput): string {
    const details = this.createDetailsTable([
      ['Montant total', formatAmount(input.totalPrice)],
      ['Date d’échéance', formatDate(input.paymentDueAt)],
    ]);

    return this.createEmailLayout({
      badge: 'PAIEMENT À RÉESSAYER',
      title: 'Un nouveau lien de paiement est disponible',
      greeting: `Bonjour ${input.clientName},`,
      message: `Le règlement de votre facture <strong>${input.documentNumber}</strong> n’a pas pu aboutir. Un nouveau lien de paiement sécurisé a été généré afin de vous permettre de réessayer.`,
      details,
      action: { label: 'Payer la facture', url: input.paymentLink },
      footer: `${input.companyName} · ${input.companyEmail}`,
      note: `Pour toute question, vous pouvez contacter ${input.companyName} à ${input.companyEmail}.`,
    });
  }

  private createInvoicePaymentLinkResendTemplate(
    input: InvoiceMailInput,
  ): string {
    return this.createEmailLayout({
      badge: 'FACTURE',
      title: 'Votre lien de paiement',
      greeting: `Bonjour ${input.clientName},`,
      message: `${input.companyName} vous renvoie le lien de paiement de votre facture <strong>${input.documentNumber}</strong>.`,
      details: this.createDetailsTable([
        ['Montant total', formatAmount(input.totalPrice)],
        ['Date d’échéance', formatDate(input.paymentDueAt)],
      ]),
      action: { label: 'Payer la facture', url: input.paymentLink },
      footer: `${input.companyName} · ${input.companyEmail}`,
      note: `Pour toute question, vous pouvez contacter ${input.companyName} à ${input.companyEmail}.`,
    });
  }

  private createPaymentConfirmationTemplate(
    input: PaymentConfirmationMailInput,
  ): string {
    const details = this.createDetailsTable([
      ['Montant réglé', formatAmount(input.totalPrice)],
      ['Statut', 'Paiement confirmé'],
    ]);

    return this.createEmailLayout({
      badge: 'PAIEMENT CONFIRMÉ',
      title: 'Votre paiement a bien été reçu',
      greeting: `Bonjour ${input.clientName},`,
      message: `Nous vous confirmons la bonne réception du règlement de votre facture <strong>${input.documentNumber}</strong>.`,
      details,
      footer: `${input.companyName} · ${input.companyEmail}`,
      note: 'Merci pour votre confiance.',
    });
  }

  private createPaymentReceiptTemplate(input: PaymentReceiptMailInput): string {
    const details = this.createDetailsTable([
      ['Montant reçu', formatAmount(input.amount)],
      ['Statut', 'Règlement reçu'],
    ]);

    return this.createEmailLayout({
      badge: 'RÈGLEMENT REÇU',
      title: 'Votre règlement a bien été reçu',
      greeting: `Bonjour ${input.clientName},`,
      message: `Nous confirmons la réception de votre règlement pour la facture <strong>${input.documentNumber}</strong>.`,
      details,
      footer: `${input.companyName} · ${input.companyEmail}`,
      note: 'Merci pour votre confiance.',
    });
  }

  private createPaymentSubmittedTemplate(
    input: PaymentReceiptMailInput,
  ): string {
    const details = this.createDetailsTable([
      ['Montant du prélèvement', formatAmount(input.amount)],
      ['Statut', 'Transmis à votre banque'],
    ]);

    return this.createEmailLayout({
      badge: 'PRÉLÈVEMENT EN COURS',
      title: 'Votre prélèvement est en cours de traitement',
      greeting: `Bonjour ${input.clientName},`,
      message: `Le prélèvement de votre facture <strong>${input.documentNumber}</strong> a été transmis à votre banque. Nous vous confirmerons la réception du règlement dès sa validation.`,
      details,
      footer: `${input.companyName} · ${input.companyEmail}`,
      note: 'Aucune action n’est requise de votre part.',
    });
  }

  private createDetailsTable(rows: Array<[string, string]>): string {
    const cells = rows
      .map(([label, value], index) => {
        const bottomPadding = index === rows.length - 1 ? '16px' : '0';
        return `<tr><td style="padding:16px 16px ${bottomPadding};color:#71717a">${label}</td><td style="padding:16px 16px ${bottomPadding};text-align:right;font-weight:700;color:#635bff">${value}</td></tr>`;
      })
      .join('');

    return `<table role="presentation" style="width:100%;margin:24px 0;background:#fafafa;border-radius:10px">${cells}</table>`;
  }

  private createEmailLayout({
    badge,
    title,
    greeting,
    message,
    details,
    action,
    footer,
    note,
  }: {
    badge: string;
    title: string;
    greeting: string;
    message: string;
    details: string;
    action?: { label: string; url: string };
    footer: string;
    note: string;
  }): string {
    return `
      <div style="margin:0;padding:32px 16px;background:#f6f6f8;font-family:Arial,sans-serif;color:#18181b">
        <table role="presentation" style="max-width:600px;margin:auto;background:#fff;border-radius:14px;overflow:hidden;border-collapse:collapse">
          <tr><td style="padding:32px">
            <div style="display:inline-block;padding:7px 11px;border-radius:999px;background:#eeedff;color:#635bff;font-size:12px;font-weight:700">${badge}</div>
            <h1 style="margin:20px 0 8px;font-size:28px;letter-spacing:-.5px">${title}</h1>
            <p style="margin:0;color:#71717a;line-height:1.6">${greeting}</p>
            <p style="margin:20px 0;color:#52525b;line-height:1.6">${message}</p>
            ${details}
            ${action ? `<a href="${action.url}" style="display:inline-block;border-radius:8px;background:#635bff;padding:13px 20px;color:#fff;font-size:14px;font-weight:700;text-decoration:none">${action.label}</a>` : ''}
            <p style="margin:24px 0 0;color:#71717a;font-size:13px;line-height:1.6">${note}</p>
          </td></tr>
          <tr><td style="padding:18px 32px;background:#635bff;color:#fff;font-size:12px">${footer}</td></tr>
        </table>
      </div>`;
  }
}
