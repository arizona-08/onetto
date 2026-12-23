export function terms(bps: number | null) {
  const rate =
    bps === null
      ? 'au taux de refinancement de la BCE au 1er janvier ou au 1er juillet majoré de 10 points'
      : 'de ' + (bps / 100).toFixed(2).replace('.', ',') + ' % par an';
  return (
    'Dès le lendemain de chaque échéance impayée, sans relance : pénalités ' +
    rate +
    ' et indemnité forfaitaire de 40 € pour frais de recouvrement par facture. Pas d’escompte pour paiement anticipé.'
  );
}
export function domestic(clientType: string | null, country: string) {
  return (
    clientType === 'BUSINESS' &&
    ['FR', 'FRA', 'FRANCE'].includes(country?.trim().toUpperCase())
  );
}
