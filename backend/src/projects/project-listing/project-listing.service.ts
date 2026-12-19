import { Injectable } from '@nestjs/common';
import { $Enums, Prisma } from '@prisma/client';
import { PrismaService } from 'src/prisma/prisma.service';
import type { User } from 'src/types/extended-request.types';
import { ProjectAccessService } from '../shared/project-access.service';
import { projectInclude, projectView } from '../shared/project-view';
import { ListProjectsQueryDto } from './dto/list-projects-query.dto';

@Injectable()
export class ProjectListingService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly access: ProjectAccessService,
  ) {}

  async list(user: User, query: ListProjectsQueryDto) {
    const company = await this.access.activeCompany(user);
    const search = query.search?.trim().slice(0, 100);
    const completedStages = {
      every: {
        completedAt: { not: null },
        invoice: {
          is: {
            invoiceStatus: {
              in: [
                $Enums.InvoiceStatus.PAID,
                $Enums.InvoiceStatus.PAID_MANUALLY,
              ],
            },
          },
        },
      },
    };
    const complete: Prisma.ProjectWhereInput = {
      cancelledAt: null,
      plan: {
        cancelledAt: null,
        estimate: { estimateStatus: 'ACCEPTED' },
        stages: completedStages,
      },
    };
    const where: Prisma.ProjectWhereInput = {
      companyId: company.id,
      ...(search
        ? {
            OR: [
              { title: { contains: search, mode: 'insensitive' } },
              {
                plan: {
                  estimate: {
                    clientName: { contains: search, mode: 'insensitive' },
                  },
                },
              },
              {
                plan: {
                  estimate: {
                    documentNumber: { contains: search, mode: 'insensitive' },
                  },
                },
              },
            ],
          }
        : {}),
      ...(query.status === 'CANCELLED'
        ? {
            AND: [
              {
                OR: [
                  { cancelledAt: { not: null } },
                  { plan: { cancelledAt: { not: null } } },
                  {
                    plan: { estimate: { estimateStatus: { not: 'ACCEPTED' } } },
                  },
                ],
              },
            ],
          }
        : query.status === 'COMPLETED'
          ? { AND: [complete] }
          : query.status === 'ACTIVE'
            ? {
                AND: [
                  {
                    cancelledAt: null,
                    plan: {
                      cancelledAt: null,
                      estimate: { estimateStatus: 'ACCEPTED' },
                    },
                  },
                  { NOT: complete },
                ],
              }
            : {}),
    };
    const page = query.page ?? 1;
    const pageSize = query.pageSize ?? 10;
    const orderBy: Prisma.ProjectOrderByWithRelationInput[] =
      query.sort === 'name'
        ? [{ title: 'asc' }, { id: 'asc' }]
        : [
            { createdAt: query.sort === 'oldest' ? 'asc' : 'desc' },
            { id: 'asc' },
          ];
    const [total, projects] = await this.prisma.$transaction([
      this.prisma.project.count({ where }),
      this.prisma.project.findMany({
        where,
        include: projectInclude,
        orderBy,
        skip: (page - 1) * pageSize,
        take: pageSize,
      }),
    ]);
    return {
      items: projects.map(projectView),
      pagination: {
        page,
        pageSize,
        total,
        totalPages: Math.max(1, Math.ceil(total / pageSize)),
      },
    };
  }
}
