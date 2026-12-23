import type { LateEvent } from '@prisma/client';
type PublicEntry = Pick<
  LateEvent,
  'id' | 'action' | 'statement' | 'reference' | 'cents'
>;

export function publicStatements(events: PublicEntry[]) {
  const claims = events.filter((e) => e.action === 'CLAIM');
  if (!claims.length) return;
  const reversed = new Set(
    events.filter((e) => e.action === 'REVERSE').map((e) => e.reference),
  );
  const received = events.reduce(
    (sum, e) =>
      sum + (e.action === 'SETTLE' && !reversed.has(e.id) ? e.cents : 0),
    0,
  );
  const claimed = claims.reduce((sum, e) => sum + e.cents, 0);
  return {
    claimed,
    received,
    outstanding: events.some((e) => e.action === 'WAIVE')
      ? 0
      : claimed - received,
    statements: claims.map((e) => (e.statement as { lines: string[] }).lines),
  };
}
