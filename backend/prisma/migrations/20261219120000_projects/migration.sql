ALTER TABLE "ContractPaymentStage"
  ADD COLUMN "completedAt" TIMESTAMP(3),
  ADD COLUMN "completedByUserId" TEXT;

CREATE TABLE "Project" (
  "id" TEXT NOT NULL,
  "companyId" TEXT NOT NULL,
  "planId" TEXT NOT NULL,
  "title" TEXT NOT NULL,
  "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "cancelledAt" TIMESTAMP(3),
  CONSTRAINT "Project_pkey" PRIMARY KEY ("id")
);

CREATE UNIQUE INDEX "Project_planId_key" ON "Project"("planId");
CREATE INDEX "Project_companyId_createdAt_idx" ON "Project"("companyId", "createdAt");

ALTER TABLE "Project" ADD CONSTRAINT "Project_companyId_fkey"
  FOREIGN KEY ("companyId") REFERENCES "Company"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
ALTER TABLE "Project" ADD CONSTRAINT "Project_planId_fkey"
  FOREIGN KEY ("planId") REFERENCES "ContractPaymentPlan"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
