import {
  Injectable,
  NotFoundException,
  ConflictException,
  BadRequestException,
} from '@nestjs/common';
import { Prisma } from '@prisma/client';
import { randomUUID } from 'node:crypto';
import { PrismaService } from 'src/prisma/prisma.service';
import { ProjectAccessService } from 'src/projects/shared/project-access.service';
import type { User } from 'src/types/extended-request.types';
import { MailService } from 'src/mail/mail.service';
import { include } from '../calculation/principal';
import { today } from '../calculation/calendar';
import { summary, Summary } from './summary';
import { ActionDto } from './dto/action.dto';
import { statement, render } from '../statements/statement';
@Injectable()
export class PenaltyService {
  constructor(
    private db: PrismaService,
    private access: ProjectAccessService,
    private mail: MailService,
  ) {}
  private async read(
    tx: Prisma.TransactionClient,
    id: string,
    companyId: string,
    manage: boolean,
  ) {
    const d = await tx.document.findFirst({
      where: {
        id,
        companyId,
        type: 'INVOICE',
        sentAt: { not: null },
        clientType: 'BUSINESS',
      },
      include,
    });
    if (!d) throw new NotFoundException();
    return { d, s: summary(d, await tx.lateRate.findMany(), manage) };
  }
  async get(id: string, user: User) {
    const c = await this.access.activeCompany(user);
    return (
      await this.read(this.db, id, c.id, c.canManage && c.status === 'ACTIVE')
    ).s;
  }
  async act(id: string, user: User, a: ActionDto) {
    const c = await this.access.activeCompany(user, true);
    const email = await this.db
      .$transaction(
        async (tx) => {
          await tx.$queryRaw`SELECT id FROM "Document" WHERE id=${id} AND "companyId"=${c.id} FOR UPDATE`;
          const { d, s } = await this.read(tx, id, c.id, true);
          if (a.revision !== s.revision || a.confirmed !== true)
            throw new ConflictException(
              'Données modifiées. Vérifiez le nouveau calcul et confirmez à nouveau.',
            );
          const target = ['REVERSE', 'EMAIL'].includes(a.action)
            ? d.lateEvents.find((e) => e.id === a.reference)
            : undefined;
          const date = a.day ?? s.day;
          const cents = actionAmount(a, s);
          if (
            date > s.day ||
            date < today(d.sentAt!) ||
            (a.action === 'SETTLE' &&
              date <
                [...s.history].reverse().find((e) => e.action === 'CLAIM')!
                  .effectiveDay)
          )
            throw new BadRequestException('Date de règlement invalide.');
          const key = randomUUID();
          const seller =
            a.action === 'CLAIM'
              ? await tx.company.findUniqueOrThrow({
                  where: { id: c.id },
                  select: { name: true },
                })
              : null;
          await tx.lateEvent.create({
            data: {
              id: key,
              invoiceId: id,
              actorId: user.id,
              action: a.action,
              cents,
              revision: s.revision,
              effectiveDay: ['SETTLE', 'CREDIT', 'PARTIAL'].includes(a.action)
                ? date
                : s.day,
              note: a.note,
              method: a.method,
              reference: target?.id,
              statement: seller ? statement(s, key, seller.name) : undefined,
            },
          });
          if (a.action === 'EMAIL' && target)
            return {
              key,
              to: d.clientEmail,
              lines: (target.statement as { lines: string[] }).lines,
            };
        },
        { isolationLevel: 'Serializable' },
      )
      .catch((error: unknown) => {
        if (
          error instanceof Prisma.PrismaClientKnownRequestError &&
          ['P2002', 'P2034'].includes(error.code)
        ) {
          throw new ConflictException(
            'Une autre opération vient de modifier les données. Actualisez le calcul.',
          );
        }
        throw error;
      });
    if (email) {
      try {
        await this.mail.sendPenaltyStatement(
          email.to,
          await render(email.lines),
        );
      } catch {
        await this.db.lateEvent.update({
          where: { id: email.key },
          data: { note: 'Échec de l’envoi' },
        });
        throw new BadRequestException(
          'Envoi échoué. Réessayez depuis la réclamation existante.',
        );
      }
    }
    return this.get(id, user);
  }
  async download(id: string, ref: string, user: User) {
    const c = await this.access.activeCompany(user);
    const e = await this.db.lateEvent.findFirst({
      where: {
        invoiceId: id,
        id: ref,
        action: 'CLAIM',
        invoice: { companyId: c.id },
      },
      select: { statement: true },
    });
    if (!e) throw new NotFoundException();
    return render((e.statement as { lines: string[] }).lines);
  }
}
export function actionAmount(a: ActionDto, s: Summary) {
  const ref = s.history.find((e) => e.id === a.reference);
  switch (a.action) {
    case 'CLAIM':
      if (s.canClaim) return s.additional;
      break;
    case 'EMAIL':
      if (s.canResendClaim && ref?.action === 'CLAIM') return ref.cents;
      break;
    case 'WAIVE':
      if (s.canWaive) return Math.max(s.claimed, s.total) - s.collected;
      break;
    case 'EXCLUDE':
      if (s.canExclude) return 0;
      break;
    case 'SETTLE':
      if (
        s.canRegisterPayment &&
        a.day &&
        a.cents &&
        a.cents > 0 &&
        a.cents <= s.outstanding
      )
        return a.cents;
      break;
    case 'REVERSE':
      if (ref?.reversible) return ref.cents;
      break;
    case 'CREDIT':
    case 'PARTIAL':
      if (
        s.canAdjust &&
        a.day &&
        a.cents &&
        a.cents > 0 &&
        a.cents <= s.remaining
      )
        return a.cents;
  }
  throw new BadRequestException('Action ou montant non autorisé.');
}
