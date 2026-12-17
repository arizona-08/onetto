import {
  buildPrefilledCustomer,
  customerDetailsFromDocument,
} from './gocardless-customer-prefill';

const document = {
  clientType: 'INDIVIDUAL' as 'INDIVIDUAL' | 'BUSINESS' | null,
  clientName: 'Bryan ASSI',
  clientAddress: '18 avenue Parmentier',
  clientCity: 'Paris',
  clientPostalCode: '75011',
  clientCountry: 'France',
};

describe('GoCardless Billing Request customer prefill', () => {
  it('préremplit une personne avec son prénom et son nom', () => {
    expect(
      buildPrefilledCustomer({
        email: 'bryan@example.test',
        ...customerDetailsFromDocument(document),
      }),
    ).toEqual({
      email: 'bryan@example.test',
      given_name: 'Bryan',
      family_name: 'ASSI',
      address_line1: '18 avenue Parmentier',
      city: 'Paris',
      postal_code: '75011',
      country_code: 'FR',
    });
  });

  it('préremplit une entreprise avec sa raison sociale, sans identité de particulier', () => {
    const prefill = buildPrefilledCustomer({
      email: 'contact@tricatel.test',
      ...customerDetailsFromDocument({
        ...document,
        clientType: 'BUSINESS',
        clientName: 'Tricatel SARL',
      }),
    });

    expect(prefill).toMatchObject({
      email: 'contact@tricatel.test',
      company_name: 'Tricatel SARL',
      address_line1: '18 avenue Parmentier',
      country_code: 'FR',
    });
    expect(prefill).not.toHaveProperty('given_name');
    expect(prefill).not.toHaveProperty('family_name');
  });

  it('conserve le préremplissage historique pour un document sans type client', () => {
    expect(
      customerDetailsFromDocument({ ...document, clientType: null }),
    ).toMatchObject({ firstName: 'Bryan', lastName: 'ASSI' });
  });
});
