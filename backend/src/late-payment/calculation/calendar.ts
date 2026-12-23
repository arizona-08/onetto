const paris = new Intl.DateTimeFormat('sv-SE', { timeZone: 'Europe/Paris' });
export const today = (now = new Date()) => paris.format(now);
export const iso = (date: Date) => date.toISOString().slice(0, 10);
export const semester = (day: string) =>
  day.slice(0, 4) + (day.slice(5, 7) < '07' ? '-01-01' : '-07-01');
export const nextSemester = (day: string) =>
  semester(day).endsWith('01-01')
    ? day.slice(0, 4) + '-07-01'
    : Number(day.slice(0, 4)) + 1 + '-01-01';
export const shift = (day: string, n: number) =>
  iso(new Date(Date.parse(day) + n * 86400000));
