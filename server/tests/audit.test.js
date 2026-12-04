import { describe, it, expect, vi, afterEach } from 'vitest';
import request from 'supertest';
import jwt from 'jsonwebtoken';
import app from '../src/app.js';
import { prisma } from '../src/config/prisma.js';
import { env } from '../src/config/env.js';

describe('Audit Module API', () => {
  const adminToken = jwt.sign(
    { id: 'admin-user-id', email: 'admin@logistics.by', role: 'ADMIN' },
    env.JWT_SECRET,
    { expiresIn: '1h' }
  );

  const dispatcherToken = jwt.sign(
    { id: 'dispatcher-user-id', email: 'dispatcher@logistics.by', role: 'DISPATCHER' },
    env.JWT_SECRET,
    { expiresIn: '1h' }
  );

  afterEach(() => {
    vi.restoreAllMocks();
  });

  it('GET /api/audit returns 401 Unauthorized without token', async () => {
    const res = await request(app).get('/api/audit');

    expect(res.status).toBe(401);
    expect(res.body.success).toBe(false);
  });

  it('GET /api/audit returns 403 Forbidden for non-admin user', async () => {
    const res = await request(app)
      .get('/api/audit')
      .set('Authorization', `Bearer ${dispatcherToken}`);

    expect(res.status).toBe(403);
    expect(res.body.success).toBe(false);
  });

  it('GET /api/audit returns 200 with paginated audit logs for admin', async () => {
    const mockLogs = [
      {
        id: 'log-1',
        userId: 'admin-user-id',
        actorEmail: 'admin@logistics.by',
        actorName: 'Alexander Mikhalkov',
        actorRole: 'ADMIN',
        action: 'USER_CREATED',
        entityType: 'USER',
        entityId: 'user-123',
        details: { email: 'driver3@logistics.by', role: 'DRIVER' },
        createdAt: new Date().toISOString(),
        user: {
          id: 'admin-user-id',
          fullName: 'Alexander Mikhalkov',
          email: 'admin@logistics.by',
          role: 'ADMIN',
        },
      },
    ];

    vi.spyOn(prisma.auditLog, 'findMany').mockResolvedValue(mockLogs);
    vi.spyOn(prisma.auditLog, 'count').mockResolvedValue(1);

    const res = await request(app)
      .get('/api/audit?page=1&limit=15')
      .set('Authorization', `Bearer ${adminToken}`);

    expect(res.status).toBe(200);
    expect(res.body.success).toBe(true);
    expect(res.body.data.data).toHaveLength(1);
    expect(res.body.data.meta).toEqual({
      total: 1,
      page: 1,
      limit: 15,
      totalPages: 1,
    });
  });

  it('GET /api/audit filters logs by entityType and search query', async () => {
    const findManySpy = vi.spyOn(prisma.auditLog, 'findMany').mockResolvedValue([]);
    vi.spyOn(prisma.auditLog, 'count').mockResolvedValue(0);

    const res = await request(app)
      .get('/api/audit?entityType=ROUTE&search=ROUTE_CREATED')
      .set('Authorization', `Bearer ${adminToken}`);

    expect(res.status).toBe(200);
    expect(res.body.success).toBe(true);
    expect(findManySpy).toHaveBeenCalledWith(
      expect.objectContaining({
        where: expect.objectContaining({
          entityType: 'ROUTE',
          OR: expect.any(Array),
        }),
      })
    );
  });
});
