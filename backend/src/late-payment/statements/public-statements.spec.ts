import { publicStatements } from './public-statements';
const claim = {
  action: 'CLAIM',
  id: 'internal',
  cents: 4020,
  statement: { lines: ['décompte'] },
  reference: null,
  note: 'secret',
} as const;
const payment = { ...claim, action: 'SETTLE', cents: 100, id: 'pay' } as const;
it('ne publie que les montants confirmés et le décompte', () => {
  const data = { ...claim, statement: { lines: ['décompte'] } };
  const paid = { ...payment, statement: null };
  expect(publicStatements([paid])).toBeUndefined();
  expect(publicStatements([data, paid])).toEqual({
    claimed: 4020,
    received: 100,
    outstanding: 3920,
    statements: [['décompte']],
  });
  expect(
    publicStatements([
      data,
      paid,
      { ...paid, action: 'REVERSE', reference: 'pay' },
    ])?.received,
  ).toBe(0);
});
