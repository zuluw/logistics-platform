import { prisma } from '../../config/prisma.js';
import { env } from '../../config/env.js';

export class AuditService {
  async log({
    actor = null,
    userId = null,
    actorEmail = null,
    actorName = null,
    actorRole = null,
    action,
    entityType,
    entityId = null,
    details = null,
  }) {
    if (env.NODE_ENV === 'test' && !prisma.auditLog?.create?.mock) {
      return null;
    }

    const resolvedUserId = userId ?? actor?.id ?? null;
    const resolvedEmail = actorEmail ?? actor?.email ?? null;
    const resolvedName = actorName ?? actor?.fullName ?? null;
    const resolvedRole = actorRole ?? actor?.role ?? null;

    try {
      return await prisma.auditLog.create({
        data: {
          userId: resolvedUserId,
          actorEmail: resolvedEmail,
          actorName: resolvedName,
          actorRole: resolvedRole,
          action,
          entityType,
          entityId: entityId ? String(entityId) : null,
          details: details ?? undefined,
        },
      });
    } catch {
      return null;
    }
  }

  async getLogs({ page = 1, limit = 15, entityType, action, search } = {}) {
    const skip = (page - 1) * limit;
    const where = {};

    if (entityType) {
      where.entityType = entityType;
    }

    if (action && action.trim()) {
      where.action = action.trim();
    }

    if (search && search.trim()) {
      const term = search.trim();
      where.OR = [
        { actorEmail: { contains: term, mode: 'insensitive' } },
        { actorName: { contains: term, mode: 'insensitive' } },
        { action: { contains: term, mode: 'insensitive' } },
        { entityId: { contains: term, mode: 'insensitive' } },
        { user: { fullName: { contains: term, mode: 'insensitive' } } },
        { user: { email: { contains: term, mode: 'insensitive' } } },
      ];
    }

    const [logs, total] = await Promise.all([
      prisma.auditLog.findMany({
        where,
        skip,
        take: limit,
        orderBy: { createdAt: 'desc' },
        include: {
          user: {
            select: {
              id: true,
              fullName: true,
              email: true,
              role: true,
            },
          },
        },
      }),
      prisma.auditLog.count({ where }),
    ]);

    return {
      data: logs,
      meta: {
        total,
        page,
        limit,
        totalPages: Math.ceil(total / limit) || 1,
      },
    };
  }
}

export const auditService = new AuditService();
