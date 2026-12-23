import { annual, calculate } from './calculator';
import { today } from './calendar';

const rates = ['2023-07-01', '2024-01-01', '2024-07-01'].map((day, i) => ({
  semester: new Date(day),
  ecbBps: 100 * i,
  legalBps: 250,
}));
function run(
  day: string,
  asOf: string,
  extra: [string, number][] = [],
  custom: number | null = null,
) {
  const entries = [[day, 365000] as [string, number], ...extra].map(
    ([day, cents]) => ({ day, cents, kind: 'test' }),
  );
  return calculate(entries, asOf, custom, rates, 4000);
}
describe('Intérêts simples', () => {
  it.each(['2024-02-01', '2024-02-02'])('rien avant J+1 %s', (date) =>
    expect(run('2024-02-02', date).total).toBe(0),
  );
  it('inclut le 29 février et le jour du paiement', () =>
    expect(
      run('2024-02-28', '2024-03-10', [['2024-02-29', -365000]]),
    ).toMatchObject({ days: 1, interest: 110, total: 4110 }));
  it('isole années et semestres sans capitalisation', () => {
    const calc = run('2023-12-30', '2024-07-02');
    expect(calc.interest).toBe(100 + 182 * 110 + 2 * 120);
    expect(calc.fee).toBe(4000);
    expect(calc).toEqual(run('2023-12-30', '2024-07-02'));
  });
  it('compte les jours civils français', () => {
    expect(today(new Date('2024-03-31T22:01Z'))).toBe('2024-04-01');
    expect(run('2024-03-30', '2024-04-01').days).toBe(2);
  });
  it('isole les bases successives', () => {
    expect(
      run('2024-03-01', '2024-03-04', [
        ['2024-02-20', -36500],
        ['2024-03-02', -73000],
        ['2024-03-03', -73000],
      ]).interest,
    ).toBe(99 + 77 + 55);
    expect(
      run('2024-03-01', '2024-03-04', [['2024-02-20', -365000]]).total,
    ).toBe(0);
  });
  it('ne fait qu’un arrondi', () => {
    expect(
      run('2024-01-01', '2024-01-03', [
        ['2024-01-01', -364000],
        ['2024-01-02', -1],
      ]).interest,
    ).toBe(1);
  });
  it('respecte le plancher et refuse les données manquantes', () => {
    expect(run('2024-01-01', '2024-01-02', [], 750).interest).toBe(75);
    expect(() => annual('2024-02-01', 749, rates)).toThrow(/minimum/);
    expect(() => run('2024-12-31', '2025-01-01')).toThrow(/indisponibles/);
  });
});
