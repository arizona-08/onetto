import { ConfigService } from '@nestjs/config';
import { PrismaService } from 'src/prisma/prisma.service';
import { ensureProjectForAcceptedPlan } from './project-creation.service';

async function run() {
  const apply = process.argv.includes('--apply');
  if (!process.env.DATABASE_URL) process.loadEnvFile('.env');
  const config = new ConfigService();
  const prisma = new PrismaService(config);
  let cursor: string | undefined;
  let eligible = 0;
  let created = 0;
  let ambiguous = 0;

  try {
    await prisma.$connect();
    while (true) {
      const plans = await prisma.contractPaymentPlan.findMany({
        where: {
          acceptedAt: { not: null },
          project: { is: null },
          estimate: { type: 'ESTIMATE', estimateStatus: 'ACCEPTED' },
          ...(cursor ? { id: { gt: cursor } } : {}),
        },
        select: {
          id: true,
          totalAmountInCents: true,
          stages: {
            select: {
              amountInCents: true,
              invoice: { select: { companyId: true, sourceDocumentId: true } },
            },
          },
          estimate: { select: { id: true, companyId: true } },
        },
        orderBy: { id: 'asc' },
        take: 100,
      });
      if (!plans.length) break;

      for (const plan of plans) {
        cursor = plan.id;
        if (
          plan.stages.reduce((sum, stage) => sum + stage.amountInCents, 0) !==
            plan.totalAmountInCents ||
          plan.stages.some(
            (stage) =>
              stage.invoice &&
              (stage.invoice.companyId !== plan.estimate.companyId ||
                stage.invoice.sourceDocumentId !== plan.estimate.id),
          )
        ) {
          ambiguous += 1;
          console.warn(
            `Plan ${plan.id} ignoré : montants ou factures incohérents.`,
          );
          continue;
        }
        eligible += 1;
        if (apply) {
          try {
            await prisma.$transaction((tx) =>
              ensureProjectForAcceptedPlan(tx, plan.id),
            );
            created += 1;
          } catch (error) {
            ambiguous += 1;
            console.warn(
              `Plan ${plan.id} à vérifier : ${error instanceof Error ? error.message : 'erreur inconnue'}`,
            );
          }
        }
      }
    }
    console.log(
      `${eligible} plan(s) éligible(s), ${created} projet(s) créé(s), ${ambiguous} plan(s) à vérifier.${apply ? '' : ' Mode aperçu : ajoutez --apply pour créer les projets.'}`,
    );
  } finally {
    await prisma.$disconnect();
  }
}

void run().catch((error) => {
  console.error('Backfill des projets interrompu.', error);
  process.exitCode = 1;
});
