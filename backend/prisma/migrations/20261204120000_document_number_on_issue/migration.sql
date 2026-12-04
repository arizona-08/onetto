BEGIN;

-- Stop rather than erase a draft reference that might already have escaped to a client or provider.
DO $$
BEGIN
  IF EXISTS (
    SELECT 1 FROM "Document" d
    WHERE d."documentNumber" IS NOT NULL
      AND ((d.type = 'INVOICE' AND d."invoiceStatus" = 'DRAFT')
        OR (d.type = 'ESTIMATE' AND d."estimateStatus" = 'DRAFT'))
      AND (d."sentAt" IS NOT NULL OR d."urlDocumentPdf" IS NOT NULL
        OR d."facturXGeneratedAt" IS NOT NULL
        OR EXISTS (SELECT 1 FROM "ElectronicInvoiceTransmission" t WHERE t."documentId" = d.id))
  ) THEN
    RAISE EXCEPTION 'Ambiguous numbered drafts exist; audit them before this migration';
  END IF;
  IF EXISTS (
    SELECT 1 FROM "Document" d
    WHERE ((d.type = 'INVOICE' AND d."invoiceStatus" <> 'DRAFT')
      OR (d.type = 'ESTIMATE' AND d."estimateStatus" <> 'DRAFT'))
      AND (d."documentNumber" IS NULL
        OR (d.type = 'INVOICE' AND d."documentNumber" !~ '^#FACT-[0-9]{4}-[0-9]+$')
        OR (d.type = 'ESTIMATE' AND d."documentNumber" !~ '^#DEV-[0-9]{4}-[0-9]+$'))
  ) THEN
    RAISE EXCEPTION 'Issued documents without a standard number exist; audit them before this migration';
  END IF;
END $$;

ALTER TABLE "Document" ADD COLUMN "versionGroupId" TEXT;
CREATE TYPE "DocumentDeliveryState" AS ENUM ('NOT_STARTED', 'IN_PROGRESS', 'FAILED', 'UNCERTAIN', 'DELIVERED');
ALTER TABLE "Document" ADD COLUMN "deliveryState" "DocumentDeliveryState" NOT NULL DEFAULT 'NOT_STARTED';
UPDATE "Document" SET "deliveryState" = 'DELIVERED'
WHERE "sentAt" IS NOT NULL AND ((type = 'INVOICE' AND "invoiceStatus" <> 'DRAFT')
  OR (type = 'ESTIMATE' AND "estimateStatus" <> 'DRAFT'));

UPDATE "Document" d SET "versionGroupId" = root.id
FROM (
  SELECT DISTINCT ON ("companyId", type, "documentNumber")
    id, "companyId", type, "documentNumber"
  FROM "Document"
  WHERE "documentNumber" IS NOT NULL
  ORDER BY "companyId", type, "documentNumber", "versionNumber", "createdAt", id
) root
WHERE d."companyId" = root."companyId" AND d.type = root.type
  AND d."documentNumber" = root."documentNumber";

UPDATE "Document" SET "versionGroupId" = id WHERE "versionGroupId" IS NULL;

-- Historical issued numbers are immutable. Only unequivocally unsent drafts lose their number.
UPDATE "Document" SET "documentNumber" = NULL
WHERE "documentNumber" IS NOT NULL
  AND "sentAt" IS NULL AND "urlDocumentPdf" IS NULL AND "facturXGeneratedAt" IS NULL
  AND ((type = 'INVOICE' AND "invoiceStatus" = 'DRAFT')
    OR (type = 'ESTIMATE' AND "estimateStatus" = 'DRAFT'));

CREATE UNIQUE INDEX "Document_versionGroupId_versionNumber_key"
  ON "Document"("versionGroupId", "versionNumber");
CREATE UNIQUE INDEX "Document_issued_invoice_number_key"
  ON "Document"("companyId", "documentNumber")
  WHERE type = 'INVOICE' AND "documentNumber" IS NOT NULL;

CREATE TABLE "DocumentNumberCounter" (
  "companyId" TEXT NOT NULL,
  "type" "DocumentType" NOT NULL,
  "year" INTEGER NOT NULL,
  "lastNumber" INTEGER NOT NULL DEFAULT 0,
  CONSTRAINT "DocumentNumberCounter_positive_check" CHECK ("lastNumber" >= 0),
  CONSTRAINT "DocumentNumberCounter_pkey" PRIMARY KEY ("companyId", "type", "year"),
  CONSTRAINT "DocumentNumberCounter_companyId_fkey" FOREIGN KEY ("companyId") REFERENCES "Company"(id) ON DELETE RESTRICT ON UPDATE CASCADE
);

INSERT INTO "DocumentNumberCounter"("companyId", "type", "year", "lastNumber")
SELECT "companyId", type,
  substring("documentNumber" from '^#(?:FACT|DEV)-([0-9]{4})-[0-9]+$')::integer,
  max(substring("documentNumber" from '^#(?:FACT|DEV)-[0-9]{4}-([0-9]+)$')::integer)
FROM "Document"
WHERE "documentNumber" ~ '^#(FACT|DEV)-[0-9]{4}-[0-9]+$'
GROUP BY "companyId", type, substring("documentNumber" from '^#(?:FACT|DEV)-([0-9]{4})-[0-9]+$')::integer;

COMMIT;
