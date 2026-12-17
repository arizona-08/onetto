import type { ElectronicInvoiceClientType } from '@prisma/client';
import type { CreatePaymentLinkInput } from '../Types/InputTypes/CreatePaymentLinkInput.types';

type PayerDocument = {
  clientType: ElectronicInvoiceClientType | null;
  clientName: string;
  clientAddress: string;
  clientCity: string;
  clientPostalCode: string;
  clientCountry: string;
};

export function customerDetailsFromDocument(
  document: PayerDocument,
): Omit<CreatePaymentLinkInput['customer'], 'email'> {
  const name = document.clientName.trim();
  const [firstName, ...otherNames] = name.split(/\s+/);
  const country = document.clientCountry.trim().toUpperCase();
  const countryCode = ['FRANCE', 'FRA', 'FR'].includes(country)
    ? 'FR'
    : /^[A-Z]{2}$/.test(country)
      ? country
      : undefined;

  const identity =
    document.clientType && document.clientType !== 'INDIVIDUAL'
      ? { companyName: name || undefined }
      : {
          firstName: firstName || undefined,
          lastName: otherNames.join(' ') || undefined,
        };

  return {
    ...identity,
    addressLine1: document.clientAddress || undefined,
    city: document.clientCity || undefined,
    postalCode: document.clientPostalCode || undefined,
    countryCode,
  };
}

export function buildPrefilledCustomer(
  customer: CreatePaymentLinkInput['customer'],
) {
  return {
    email: customer.email,
    ...(customer.companyName
      ? { company_name: customer.companyName }
      : {
          ...(customer.firstName ? { given_name: customer.firstName } : {}),
          ...(customer.lastName ? { family_name: customer.lastName } : {}),
        }),
    ...(customer.addressLine1 ? { address_line1: customer.addressLine1 } : {}),
    ...(customer.city ? { city: customer.city } : {}),
    ...(customer.postalCode ? { postal_code: customer.postalCode } : {}),
    ...(customer.countryCode ? { country_code: customer.countryCode } : {}),
  };
}
