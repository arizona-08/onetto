import { Injectable, UnauthorizedException } from '@nestjs/common';
import { Prisma } from '@prisma/client';
import {
  LIST_PAGE_SIZE,
  listPage,
  listPagination,
  listQuery,
} from 'src/common/list-pagination';
import { PrismaService } from 'src/prisma/prisma.service';

type ArchiveRow = {
  id: string;
  kind: 'ISSUED_FACTUR_X' | 'SUPPLIER_ORIGINAL';
  name: string | null;
  number: string | null;
  key: string | null;
  sha256: string | null;
  archivedAt: Date | null;
};

@Injectable()
export class ArchiveListService {
  constructor(private readonly prisma: PrismaService) {}

  async list(
    companyId: string,
    userId: string,
    search?: string,
    page?: string,
  ) {
    const company = await this.prisma.company.findFirst({
      where: {
        id: companyId,
        status: 'ACTIVE',
        OR: [{ ownerId: userId }, { companyUsers: { some: { userId } } }],
      },
      select: { id: true },
    });

    if (!company) {
      throw new UnauthorizedException('Accès non autorisé.');
    }

    const query = listQuery(search);
    const issuedWhere: Prisma.DocumentWhereInput = {
      companyId,
      facturXArchiveKey: { not: null },
      ...(query
        ? {
            OR: [
              { documentNumber: { contains: query, mode: 'insensitive' } },
              { clientName: { contains: query, mode: 'insensitive' } },
            ],
          }
        : {}),
    };
    const receivedWhere: Prisma.ReceivedElectronicInvoiceWhereInput = {
      companyId,
      originalArchiveKey: { not: null },
      ...(query
        ? {
            OR: [
              { invoiceNumber: { contains: query, mode: 'insensitive' } },
              { supplierName: { contains: query, mode: 'insensitive' } },
            ],
          }
        : {}),
    };
    const [issuedTotal, receivedTotal] = await Promise.all([
      this.prisma.document.count({ where: issuedWhere }),
      this.prisma.receivedElectronicInvoice.count({ where: receivedWhere }),
    ]);
    const pagination = listPagination(
      issuedTotal + receivedTotal,
      listPage(page),
    );

    // Let PostgreSQL order both archive sources before limiting the page.
    const items = await this.prisma.$queryRaw<ArchiveRow[]>(Prisma.sql`
      SELECT id, kind, name, number, key, sha256, "archivedAt"
      FROM (
        SELECT d.id, 'ISSUED_FACTUR_X' AS kind, d."clientName" AS name,
          d."documentNumber" AS number, d."facturXArchiveKey" AS key,
          d."facturXContentSha256" AS sha256, d."facturXArchivedAt" AS "archivedAt"
        FROM "Document" d
        WHERE d."companyId" = ${companyId} AND d."facturXArchiveKey" IS NOT NULL
          AND (${query} = '' OR strpos(lower(coalesce(d."documentNumber", '')), lower(${query})) > 0
            OR strpos(lower(coalesce(d."clientName", '')), lower(${query})) > 0)
        UNION ALL
        SELECT r.id, 'SUPPLIER_ORIGINAL' AS kind, r."supplierName" AS name,
          r."invoiceNumber" AS number, r."originalArchiveKey" AS key,
          r."originalSha256" AS sha256, r."originalArchivedAt" AS "archivedAt"
        FROM "ReceivedElectronicInvoice" r
        WHERE r."companyId" = ${companyId} AND r."originalArchiveKey" IS NOT NULL
          AND (${query} = '' OR strpos(lower(coalesce(r."invoiceNumber", '')), lower(${query})) > 0
            OR strpos(lower(coalesce(r."supplierName", '')), lower(${query})) > 0)
      ) archives
      ORDER BY "archivedAt" DESC NULLS LAST, kind, id
      LIMIT ${LIST_PAGE_SIZE} OFFSET ${(pagination.page - 1) * LIST_PAGE_SIZE}
    `);
    return { items, pagination };
  }
}
