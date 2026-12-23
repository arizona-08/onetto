import { BadRequestException } from '@nestjs/common';
import { iso, semester, nextSemester, shift } from './calendar';
export interface Rate {
  semester: Date;
  ecbBps: number;
  legalBps: number;
}
export interface Entry {
  day: string;
  cents: number;
  kind: string;
  // Un règlement anticipé affecté à une échéance future ne solde pas les précédentes.
  applies?: string;
}
export function annual(day: string, custom: number | null, rates: Rate[]) {
  const r = rates.find((rate) => iso(rate.semester) === semester(day));
  if (!r)
    throw new BadRequestException(
      'Taux indisponibles pour le semestre du ' + semester(day),
    );
  if (custom != null && custom < 3 * r.legalBps)
    throw new BadRequestException(
      'Taux contractuel inférieur au minimum légal pour le semestre du ' +
        semester(day),
    );
  return custom ?? r.ecbBps + 1000;
}
export function calculate(
  entries: Entry[],
  asOf: string,
  custom: number | null,
  rates: Rate[],
  fee: number,
) {
  const changes = new Map<string, number>();
  for (const e of entries) {
    const day = e.applies ?? e.day;
    if (day <= asOf) changes.set(day, (changes.get(day) ?? 0) + e.cents);
  }
  const periods: {
    from: string;
    to: string;
    base: number;
    days: number;
    bps: number;
  }[] = [];
  let balance = 0,
    days = 0,
    weighted = 0n;
  const dates = [...changes.keys()].sort();
  for (const [index, date] of dates.entries()) {
    balance += changes.get(date)!;
    if (balance <= 0) continue;
    let from = shift(date, 1);
    const end = dates[index + 1] ?? asOf;
    while (from <= end) {
      const bps = annual(from, custom, rates);
      const boundary = nextSemester(from);
      const to = boundary <= end ? shift(boundary, -1) : end;
      const count = (Date.parse(to) - Date.parse(from)) / 86400000 + 1;
      weighted += BigInt(balance) * BigInt(bps) * BigInt(count);
      days += count;
      periods.push({ from, to, base: balance, days: count, bps });
      from = boundary;
    }
  }
  // Base en centimes, taux en points de base, arrondi commercial unique.
  const interest = Number((weighted + 1825000n) / 3650000n);
  if (!Number.isSafeInteger(interest) || interest + fee > 2147483647)
    throw new BadRequestException('Montant supérieur à la limite du décompte.');
  return {
    periods,
    days,
    interest,
    fee: days ? fee : 0,
    total: interest + (days ? fee : 0),
  };
}
