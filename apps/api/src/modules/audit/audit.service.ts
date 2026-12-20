import { Injectable } from '@nestjs/common';
import { AuditSeverity, Prisma } from '@prisma/client';
import { PrismaService } from '../../database/prisma.service';

export interface RecordAuditParams {
  organizationId: string;
  actorId?: string | null;
  actorEmail?: string | null;
  action: string;
  resourceType: string;
  resourceId: string;
  severity?: AuditSeverity;
  ipAddress?: string | null;
  userAgent?: string | null;
  beforeState?: Prisma.InputJsonValue | null;
  afterState?: Prisma.InputJsonValue | null;
  metadata?: Prisma.InputJsonValue | null;
}

@Injectable()
export class AuditService {
  constructor(private readonly prisma: PrismaService) {}

  async record(params: RecordAuditParams) {
    return this.prisma.auditLog.create({
      data: {
        organizationId: params.organizationId,
        actorId: params.actorId ?? null,
        actorEmail: params.actorEmail ?? null,
        action: params.action,
        resourceType: params.resourceType,
        resourceId: params.resourceId,
        severity: params.severity ?? AuditSeverity.INFO,
        ipAddress: params.ipAddress ?? null,
        userAgent: params.userAgent ?? null,
        beforeState: params.beforeState ?? Prisma.JsonNull,
        afterState: params.afterState ?? Prisma.JsonNull,
        metadata: params.metadata ?? Prisma.JsonNull,
      },
    });
  }

  async list(
    organizationId: string,
    query: {
      page?: number;
      pageSize?: number;
      severity?: AuditSeverity;
      resourceType?: string;
      search?: string;
    } = {},
  ) {
    const page = query.page ?? 1;
    const pageSize = query.pageSize ?? 25;
    const where: Prisma.AuditLogWhereInput = {
      organizationId,
      ...(query.severity ? { severity: query.severity } : {}),
      ...(query.resourceType ? { resourceType: query.resourceType } : {}),
      ...(query.search
        ? {
            OR: [
              { action: { contains: query.search, mode: 'insensitive' } },
              { actorEmail: { contains: query.search, mode: 'insensitive' } },
              { resourceType: { contains: query.search, mode: 'insensitive' } },
              { resourceId: { contains: query.search, mode: 'insensitive' } },
            ],
          }
        : {}),
    };

    const [items, total] = await this.prisma.$transaction([
      this.prisma.auditLog.findMany({
        where,
        include: {
          actor: { select: { id: true, fullName: true, email: true } },
        },
        orderBy: { createdAt: 'desc' },
        skip: (page - 1) * pageSize,
        take: pageSize,
      }),
      this.prisma.auditLog.count({ where }),
    ]);

    return {
      items,
      total,
      page,
      pageSize,
      totalPages: Math.max(1, Math.ceil(total / pageSize)),
    };
  }

  async exportCsv(organizationId: string): Promise<string> {
    const rows = await this.prisma.auditLog.findMany({
      where: { organizationId },
      include: { actor: { select: { fullName: true, email: true } } },
      orderBy: { createdAt: 'desc' },
      take: 1000,
    });

    const esc = (val: unknown) => {
      const s = String(val ?? '').replace(/"/g, '""');
      return `"${s}"`;
    };

    const header = [
      'Timestamp',
      'Severity',
      'Actor Name',
      'Actor Email',
      'Action',
      'Resource Type',
      'Resource ID',
      'IP Address',
    ].join(',');

    const lines = rows.map((r) =>
      [
        esc(r.createdAt.toISOString()),
        esc(r.severity),
        esc(r.actor?.fullName ?? 'System'),
        esc(r.actorEmail ?? r.actor?.email ?? ''),
        esc(r.action),
        esc(r.resourceType),
        esc(r.resourceId),
        esc(r.ipAddress ?? ''),
      ].join(','),
    );

    return [header, ...lines].join('\n');
  }
}
