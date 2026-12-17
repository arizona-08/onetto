import { $Enums } from '@prisma/client';

export type CreatePaymentLinkInput = {
  description?: string;
  companyId: string;
  invoiceId: string;
  amount: number;
  currency: string;
  customer: {
    firstName?: string;
    lastName?: string;
    companyName?: string;
    email: string;
    addressLine1?: string;
    city?: string;
    postalCode?: string;
    countryCode?: string;
  };
  paymentMode: 'ONE_TIME' | 'INSTALMENTS';
  instalments_details?: {
    frequency: $Enums.PaymentModeFrequency;
    numberOfInstalments: number;
    amountPerInstalmentInCents: number;
  };
};
