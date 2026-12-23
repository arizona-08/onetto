-- CreateEnum
CREATE TYPE "LateAction" AS ENUM ('CLAIM', 'WAIVE', 'SETTLE', 'REVERSE', 'CREDIT', 'PARTIAL', 'EXCLUDE', 'EMAIL');

-- AlterTable
ALTER TABLE "Company" ADD COLUMN     "lateCustomBps" INTEGER;

-- AlterTable
ALTER TABLE "Document" ADD COLUMN     "lateBps" INTEGER,
ADD COLUMN     "lateDue" TIMESTAMP(3),
ADD COLUMN     "lateFee" INTEGER,
ADD COLUMN     "lateTerms" TEXT,
ADD COLUMN     "manualPaidAt" TIMESTAMP(3);

-- AlterTable
ALTER TABLE "PayByBankPaymentAttempt" ADD COLUMN     "effectiveDate" TIMESTAMP(3);

-- AlterTable
ALTER TABLE "InvoicePaymentInstalment" ADD COLUMN     "effectiveDate" TIMESTAMP(3);

-- CreateTable
CREATE TABLE "LateRate" (
    "semester" DATE NOT NULL,
    "ecbBps" INTEGER NOT NULL,
    "legalBps" INTEGER NOT NULL,
    "ecbSource" TEXT NOT NULL,
    "legalSource" TEXT NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "LateRate_pkey" PRIMARY KEY ("semester")
);

-- CreateTable
CREATE TABLE "LateEvent" (
    "id" TEXT NOT NULL,
    "invoiceId" TEXT NOT NULL,
    "actorId" TEXT NOT NULL,
    "action" "LateAction" NOT NULL,
    "cents" INTEGER NOT NULL,
    "effectiveDay" TEXT NOT NULL,
    "note" TEXT,
    "method" TEXT,
    "reference" TEXT,
    "revision" TEXT NOT NULL,
    "statement" JSONB,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "LateEvent_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "LateEvent_invoiceId_createdAt_idx" ON "LateEvent"("invoiceId", "createdAt");

-- CreateIndex
CREATE UNIQUE INDEX "LateEvent_invoiceId_revision_key" ON "LateEvent"("invoiceId", "revision");

-- AddForeignKey
ALTER TABLE "LateEvent" ADD CONSTRAINT "LateEvent_invoiceId_fkey" FOREIGN KEY ("invoiceId") REFERENCES "Document"("id") ON DELETE RESTRICT ON UPDATE CASCADE;


ALTER TABLE "LateRate" ADD CHECK (extract(day from semester)=1 AND extract(month from semester) IN (1,7) AND "ecbBps">-1000 AND "legalBps">=0);
ALTER TABLE "LateEvent" ADD CHECK (cents >= 0);
INSERT INTO "LateRate" ("semester","ecbBps","legalBps","ecbSource","legalSource") VALUES
('2026-01-01',215,262,'https://www.ecb.europa.eu/stats/policy_and_exchange_rates/key_ecb_interest_rates/html/index.en.html','https://www.legifrance.gouv.fr/loda/id/JORFTEXT000053165408'),
('2026-07-01',240,275,'https://www.ecb.europa.eu/stats/policy_and_exchange_rates/key_ecb_interest_rates/html/index.en.html','https://www.legifrance.gouv.fr/loda/article_lc/LEGIARTI000054352292')
ON CONFLICT ("semester") DO NOTHING;
