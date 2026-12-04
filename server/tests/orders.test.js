import { describe, it, expect, vi, afterEach } from 'vitest';
import request from 'supertest';
import jwt from 'jsonwebtoken';
import app from '../src/app.js';
import { prisma } from '../src/config/prisma.js';
import { env } from '../src/config/env.js';
import { geocodingService } from '../src/services/geocoding.service.js';

describe('Orders Module API', () => {
  const dispatcherToken = jwt.sign(
    { id: 'mock-dispatcher-id', email: 'dispatcher@logistics.by', role: 'DISPATCHER' },
    env.JWT_SECRET,
    { expiresIn: '1h' }
  );

  afterEach(() => {
    vi.restoreAllMocks();
  });

  it('GET /api/orders returns 401 Unauthorized without token', async () => {
    const res = await request(app).get('/api/orders');

    expect(res.status).toBe(401);
    expect(res.body.success).toBe(false);
  });

  it('GET /api/orders returns 200 and paginated orders array with dispatcher token', async () => {
    const mockOrders = [
      {
        id: '123e4567-e89b-12d3-a456-426614174000',
        customerName: 'TechnoSphere LLC',
        customerPhone: '+375293330011',
        deliveryAddress: '4 Independence Ave, Minsk',
        latitude: 53.8961,
        longitude: 27.5503,
        weightKg: 120,
        volumeM3: 0.8,
        status: 'PENDING',
        createdAt: new Date(),
      },
    ];

    vi.spyOn(prisma.order, 'findMany').mockResolvedValue(mockOrders);
    vi.spyOn(prisma.order, 'count').mockResolvedValue(1);

    const res = await request(app)
      .get('/api/orders')
      .set('Authorization', `Bearer ${dispatcherToken}`);

    expect(res.status).toBe(200);
    expect(res.body.success).toBe(true);
    expect(res.body.data.data).toHaveLength(1);
    expect(res.body.data.meta).toBeDefined();
    expect(res.body.data.meta.total).toBe(1);
  });

  it('GET /api/orders?page=1&limit=100 returns more than 10 orders when requested', async () => {
    const mockOrders = Array.from({ length: 15 }, (_, index) => ({
      id: `123e4567-e89b-12d3-a456-4266141741${String(index).padStart(2, '0')}`,
      customerName: `Customer ${index + 1}`,
      customerPhone: '+375293330011',
      deliveryAddress: `${index + 1} Independence Ave, Minsk`,
      latitude: 53.8961,
      longitude: 27.5503,
      weightKg: 120,
      volumeM3: 0.8,
      status: 'PENDING',
      createdAt: new Date(),
    }));

    const findManySpy = vi.spyOn(prisma.order, 'findMany').mockResolvedValue(mockOrders);
    vi.spyOn(prisma.order, 'count').mockResolvedValue(15);

    const res = await request(app)
      .get('/api/orders?page=1&limit=100')
      .set('Authorization', `Bearer ${dispatcherToken}`);

    expect(res.status).toBe(200);
    expect(res.body.success).toBe(true);
    expect(res.body.data.data).toHaveLength(15);
    expect(res.body.data.meta.total).toBe(15);
    expect(res.body.data.meta.limit).toBe(100);
    expect(findManySpy).toHaveBeenCalledWith(
      expect.objectContaining({
        skip: 0,
        take: 100,
      })
    );
  });

  it('POST /api/orders returns 400 Bad Request when weightKg is negative', async () => {
    const res = await request(app)
      .post('/api/orders')
      .set('Authorization', `Bearer ${dispatcherToken}`)
      .send({
        customerName: 'TechnoSphere LLC',
        customerPhone: '+375293330011',
        deliveryAddress: '4 Independence Ave, Minsk',
        latitude: 53.8961,
        longitude: 27.5503,
        weightKg: -5,
        volumeM3: 1.0,
      });

    expect(res.status).toBe(400);
    expect(res.body.success).toBe(false);
    expect(res.body.errors).toBeDefined();
  });

  it('POST /api/orders returns 400 Bad Request when customerPhone is invalid', async () => {
    const res = await request(app)
      .post('/api/orders')
      .set('Authorization', `Bearer ${dispatcherToken}`)
      .send({
        customerName: 'TechnoSphere LLC',
        customerPhone: 'prikol',
        deliveryAddress: '4 Independence Ave, Minsk',
        latitude: 53.8961,
        longitude: 27.5503,
        weightKg: 120,
        volumeM3: 1.0,
      });

    expect(res.status).toBe(400);
    expect(res.body.success).toBe(false);
    expect(res.body.message).toContain('Phone number');
    expect(res.body.errors).toBeDefined();
  });

  it('POST /api/orders returns 400 Bad Request when customerEmail is invalid', async () => {
    const res = await request(app)
      .post('/api/orders')
      .set('Authorization', `Bearer ${dispatcherToken}`)
      .send({
        customerName: 'TechnoSphere LLC',
        customerPhone: '+375293330011',
        customerEmail: 'prikol',
        deliveryAddress: '4 Independence Ave, Minsk',
        latitude: 53.8961,
        longitude: 27.5503,
        weightKg: 120,
        volumeM3: 1.0,
      });

    expect(res.status).toBe(400);
    expect(res.body.success).toBe(false);
    expect(res.body.message).toContain('Invalid customer email address');
    expect(res.body.errors).toBeDefined();
  });

  it('POST /api/orders returns 201 Created with valid payload', async () => {
    const newOrderData = {
      customerName: 'Smirnov Sole Proprietorship',
      customerPhone: '+375295550022',
      customerEmail: 'retail@smirnov.by',
      deliveryAddress: '5 Nemiga St, Minsk',
      latitude: 53.9031,
      longitude: 27.5518,
      weightKg: 250,
      volumeM3: 1.5,
    };

    vi.spyOn(prisma.order, 'create').mockResolvedValue({
      id: '123e4567-e89b-12d3-a456-426614174001',
      ...newOrderData,
      status: 'PENDING',
      createdAt: new Date(),
    });

    const res = await request(app)
      .post('/api/orders')
      .set('Authorization', `Bearer ${dispatcherToken}`)
      .send(newOrderData);

    expect(res.status).toBe(201);
    expect(res.body.success).toBe(true);
    expect(res.body.data.id).toBeDefined();
    expect(res.body.data.status).toBe('PENDING');
  });

  it('PATCH /api/orders/:id re-geocodes coordinates when deliveryAddress changes without explicit coords', async () => {
    const orderId = '123e4567-e89b-12d3-a456-426614174005';

    vi.spyOn(prisma.order, 'findUnique').mockResolvedValue({
      id: orderId,
      customerName: 'Smirnov Retail',
      customerPhone: '+375292220022',
      deliveryAddress: 'Minsk, Nemiga St 5',
      latitude: 53.9031,
      longitude: 27.5518,
      weightKg: 280,
      volumeM3: 1.8,
      status: 'PENDING',
      routePoint: null,
    });

    const geocodeSpy = vi.spyOn(geocodingService, 'geocodeAddress').mockResolvedValue({
      latitude: 53.9075,
      longitude: 27.5892,
      resolvedAddress: 'Kozlova St 8, Minsk',
    });

    const updateSpy = vi.spyOn(prisma.order, 'update').mockResolvedValue({
      id: orderId,
      customerName: 'Smirnov Retail',
      customerPhone: '+375292220022',
      deliveryAddress: 'Minsk, Kozlova St 8',
      latitude: 53.9075,
      longitude: 27.5892,
      weightKg: 280,
      volumeM3: 1.8,
      status: 'PENDING',
    });

    const res = await request(app)
      .patch(`/api/orders/${orderId}`)
      .set('Authorization', `Bearer ${dispatcherToken}`)
      .send({
        deliveryAddress: 'Minsk, Kozlova St 8',
      });

    expect(res.status).toBe(200);
    expect(res.body.success).toBe(true);
    expect(geocodeSpy).toHaveBeenCalledWith('Minsk, Kozlova St 8');
    expect(updateSpy).toHaveBeenCalledWith({
      where: { id: orderId },
      data: expect.objectContaining({
        deliveryAddress: 'Minsk, Kozlova St 8',
        latitude: 53.9075,
        longitude: 27.5892,
      }),
    });
  });

  it('PATCH /api/orders/:id re-geocodes coordinates when latitude and longitude are cleared to null', async () => {
    const orderId = '123e4567-e89b-12d3-a456-426614174006';

    vi.spyOn(prisma.order, 'findUnique').mockResolvedValue({
      id: orderId,
      customerName: 'Smirnov Retail',
      customerPhone: '+375292220022',
      deliveryAddress: 'Minsk, Nemiga St 5',
      latitude: 53.9031,
      longitude: 27.5518,
      weightKg: 280,
      volumeM3: 1.8,
      status: 'PENDING',
      routePoint: null,
    });

    const geocodeSpy = vi.spyOn(geocodingService, 'geocodeAddress').mockResolvedValue({
      latitude: 53.8765,
      longitude: 27.5684,
      resolvedAddress: 'Mayakovskogo St 15, Minsk',
    });

    const updateSpy = vi.spyOn(prisma.order, 'update').mockResolvedValue({
      id: orderId,
      customerName: 'Smirnov Retail',
      customerPhone: '+375292220022',
      deliveryAddress: 'Minsk, Mayakovskogo St 15',
      latitude: 53.8765,
      longitude: 27.5684,
      weightKg: 280,
      volumeM3: 1.8,
      status: 'PENDING',
    });

    const res = await request(app)
      .patch(`/api/orders/${orderId}`)
      .set('Authorization', `Bearer ${dispatcherToken}`)
      .send({
        deliveryAddress: 'Minsk, Mayakovskogo St 15',
        latitude: null,
        longitude: null,
      });

    expect(res.status).toBe(200);
    expect(res.body.success).toBe(true);
    expect(geocodeSpy).toHaveBeenCalledWith('Minsk, Mayakovskogo St 15');
    expect(updateSpy).toHaveBeenCalledWith({
      where: { id: orderId },
      data: expect.objectContaining({
        deliveryAddress: 'Minsk, Mayakovskogo St 15',
        latitude: 53.8765,
        longitude: 27.5684,
      }),
    });
  });
});
