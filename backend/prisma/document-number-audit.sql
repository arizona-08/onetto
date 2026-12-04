-- Run read-only before deploying the numbering migration. Review every returned row.
-- Numbered drafts with a PDF, transmission, or sentAt block the migration.
SELECT d.id, d."companyId", d.type, d."documentNumber", d."sentAt",
       d."invoiceStatus", d."estimateStatus", d."urlDocumentPdf",
       EXISTS (SELECT 1 FROM "ElectronicInvoiceTransmission" t WHERE t."documentId" = d.id) AS transmitted
FROM "Document" d
WHERE d."documentNumber" IS NOT NULL
  AND ((d.type = 'INVOICE' AND d."invoiceStatus" = 'DRAFT')
    OR (d.type = 'ESTIMATE' AND d."estimateStatus" = 'DRAFT'))
ORDER BY d."companyId", d.type, d."createdAt";

-- Historical identifiers outside the current #FACT/#DEV-yyyy-nnnn convention need manual review.
SELECT id, "companyId", type, "documentNumber", "sentAt"
FROM "Document"
WHERE "documentNumber" IS NOT NULL
  AND ((type = 'INVOICE' AND "documentNumber" !~ '^#FACT-[0-9]{4}-[0-9]+$')
    OR (type = 'ESTIMATE' AND "documentNumber" !~ '^#DEV-[0-9]{4}-[0-9]+$'));

-- Emitted documents without a number cannot be repaired automatically.
SELECT id, "companyId", type, "sentAt", "invoiceStatus", "estimateStatus"
FROM "Document"
WHERE "documentNumber" IS NULL
  AND ((type = 'INVOICE' AND "invoiceStatus" <> 'DRAFT')
    OR (type = 'ESTIMATE' AND "estimateStatus" <> 'DRAFT'));

-- Issued documents with no issue timestamp need manual review before chronology can be certified.
SELECT id, "companyId", type, "documentNumber", "invoiceStatus", "estimateStatus"
FROM "Document"
WHERE "sentAt" IS NULL
  AND ((type = 'INVOICE' AND "invoiceStatus" <> 'DRAFT')
    OR (type = 'ESTIMATE' AND "estimateStatus" <> 'DRAFT'));

-- Duplicate invoice numbers would block the new partial unique index.
SELECT "companyId", "documentNumber", count(*)
FROM "Document"
WHERE type = 'INVOICE' AND "documentNumber" IS NOT NULL
GROUP BY "companyId", "documentNumber"
HAVING count(*) > 1;

-- Gaps in already-issued documents are historical; never renumber them automatically.
WITH numbers AS (
  SELECT "companyId", type,
    substring("documentNumber" from '^#(?:FACT|DEV)-([0-9]{4})-[0-9]+$')::int AS year,
    substring("documentNumber" from '^#(?:FACT|DEV)-[0-9]{4}-([0-9]+)$')::int AS sequence
  FROM "Document"
  WHERE "documentNumber" ~ '^#(FACT|DEV)-[0-9]{4}-[0-9]+$'
    AND ((type = 'INVOICE' AND "invoiceStatus" <> 'DRAFT')
      OR (type = 'ESTIMATE' AND "estimateStatus" <> 'DRAFT'))
)
SELECT "companyId", type, year, min(sequence) AS first_number,
       max(sequence) AS last_number, count(DISTINCT sequence) AS documented_numbers,
       max(sequence) - min(sequence) + 1 - count(DISTINCT sequence) AS gaps_within_range
FROM numbers
GROUP BY "companyId", type, year
HAVING max(sequence) - min(sequence) + 1 <> count(DISTINCT sequence);

-- Issued invoice dates that run backwards relative to their sequence.
WITH issued AS (
  SELECT id, "companyId", "documentNumber", "sentAt",
    substring("documentNumber" from '^#FACT-([0-9]{4})-[0-9]+$')::int AS year,
    substring("documentNumber" from '^#FACT-[0-9]{4}-([0-9]+)$')::int AS sequence
  FROM "Document"
  WHERE type = 'INVOICE' AND "invoiceStatus" <> 'DRAFT'
    AND "documentNumber" ~ '^#FACT-[0-9]{4}-[0-9]+$'
)
SELECT * FROM (
  SELECT *, lag("sentAt") OVER (PARTITION BY "companyId", year ORDER BY sequence) AS previous_issued_at
  FROM issued
) ordered
WHERE "sentAt" < previous_issued_at;
