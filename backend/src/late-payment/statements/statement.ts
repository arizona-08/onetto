import PDFDocument from 'pdfkit';
import type { Summary } from '../penalties/summary';
export const money = (cents: number) =>
  (cents / 100).toFixed(2).replace('.', ',') + ' EUR';
export function statement(s: Summary, id: string, seller: string) {
  return {
    total: s.total,
    lines: [
      'Décompte du ' + s.day + ' · ' + id,
      seller + ' / ' + s.client,
      'Facture ' + s.number + ' · échéance ' + s.due,
      'Principal initial TTC ' +
        money(s.initial) +
        ' · restant ' +
        money(s.remaining),
      ...s.entries.map((e) => e.day + ' · ' + e.kind + ' · ' + money(e.cents)),
      ...s.periods.map(
        (p) =>
          p.from +
          ' au ' +
          p.to +
          ' · ' +
          money(p.base) +
          ' x ' +
          p.bps / 100 +
          ' % x ' +
          p.days +
          ' j / 365',
      ),
      'Intérêts ' +
        money(s.interest) +
        ' · indemnité ' +
        money(s.fee) +
        ' · hors TVA',
      'Déjà réclamé ' +
        money(s.claimed) +
        ' · déjà réglé ' +
        money(s.collected),
      'Nouvelle réclamation ' + money(s.additional),
      'Total des frais restant à régler à cette date ' +
        money(s.additional + s.outstanding),
      'Ce décompte est distinct du règlement de la facture.',
    ],
  };
}
export function render(lines: string[]): Promise<Buffer> {
  return new Promise((resolve, reject) => {
    const pdf = new PDFDocument({ size: 'A4', margin: 44 });
    const chunks: Buffer[] = [];
    pdf
      .on('data', (chunk: Buffer) => chunks.push(chunk))
      .on('error', reject)
      .on('end', () => resolve(Buffer.concat(chunks)));
    pdf
      .font('Helvetica-Bold')
      .fillColor('#454ADE')
      .fontSize(18)
      .text('Onetto · Pénalités de retard')
      .moveDown();
    pdf.font('Helvetica').fillColor('#171824').fontSize(10);
    for (const line of lines)
      pdf.text(line.replace(/[\u202f\u00a0]/g, ' ')).moveDown(0.6);
    pdf.end();
  });
}
