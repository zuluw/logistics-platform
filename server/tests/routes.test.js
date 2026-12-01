import { describe, it, expect, vi, afterEach } from 'vitest';
import request from 'supertest';
import jwt from 'jsonwebtoken';
import app from '../src/app.js';
import { prisma } from '../src/config/prisma.js';
import { env } from '../src/config/env.js';

describe('Routes Module API', () => {
  const dispatcherToken = jwt.sign(
    { id: '123e4567-e89b-12d3-a456-426614174090', email: 'dispatcher@logistics.by', role: 'DISPATCHER' },
    env.JWT_SECRET,
    { expiresIn: '1h' }
  );

  const driverId = '123e4567-e89b-12d3-a456-426614174091';
  const driverToken = jwt.sign(
    { id: driverId, email: 'driver@logistics.by', role: 'DRIVER' },
    env.JWT_SECRET,
    { expiresIn: '1h' }
  );

  afterEach(() => {
    vi.restoreAllMocks();
  });

  it('POST /api/routes/calculate returns 400 Bad Request when total cargo weight exceeds vehicle capacity', async () => {
    const vehicleId = '123e4567-e89b-12d3-a456-426614174010';
    const orderId = '123e4567-e89b-12d3-a456-426614174020';

    vi.spyOn(prisma.vehicle, 'findUnique').mockResolvedValue({
      id: vehicleId,
      brand: 'Small Van',
      licensePlate: '5555-AX-7',
      capacityKg: 500,
      volumeM3: 4.0,
      status: 'AVAILABLE',
      currentDriverId: driverId,
    });

    vi.spyOn(prisma.order, 'findMany').mockResolvedValue([
      {
        id: orderId,
        customerName: 'Heavy Cargo Customer',
        customerPhone: '+375299990000',
        deliveryAddress: '1 Heavy Industrial St, Minsk',
        latitude: 53.91,
        longitude: 27.56,
        weightKg: 850,
        volumeM3: 3.0,
        status: 'PENDING',
      },
    ]);

    const res = await request(app)
      .post('/api/routes/calculate')
      .set('Authorization', `Bearer ${dispatcherToken}`)
      .send({
        vehicleId,
        orderIds: [orderId],
      });

    expect(res.status).toBe(400);
    expect(res.body.success).toBe(false);
    expect(res.body.message).toContain('exceeds vehicle capacity');
  });

  it('POST /api/routes/calculate returns 400 Bad Request when total cargo volume exceeds vehicle volume capacity', async () => {
    const vehicleId = '123e4567-e89b-12d3-a456-426614174010';
    const orderId = '123e4567-e89b-12d3-a456-426614174020';

    vi.spyOn(prisma.vehicle, 'findUnique').mockResolvedValue({
      id: vehicleId,
      brand: 'Compact Van',
      licensePlate: '5555-AX-7',
      capacityKg: 2000,
      volumeM3: 5.0,
      status: 'AVAILABLE',
      currentDriverId: driverId,
    });

    vi.spyOn(prisma.order, 'findMany').mockResolvedValue([
      {
        id: orderId,
        customerName: 'Bulky Cargo Customer',
        customerPhone: '+375299990000',
        deliveryAddress: '1 Heavy Industrial St, Minsk',
        latitude: 53.91,
        longitude: 27.56,
        weightKg: 300,
        volumeM3: 6.5,
        status: 'PENDING',
      },
    ]);

    const res = await request(app)
      .post('/api/routes/calculate')
      .set('Authorization', `Bearer ${dispatcherToken}`)
      .send({
        vehicleId,
        orderIds: [orderId],
      });

    expect(res.status).toBe(400);
    expect(res.body.success).toBe(false);
    expect(res.body.message).toContain('exceeds vehicle volume capacity');
  });

  it('POST /api/routes/calculate returns 400 Bad Request when duplicate orderIds are provided', async () => {
    const vehicleId = '123e4567-e89b-12d3-a456-426614174010';
    const orderId = '123e4567-e89b-12d3-a456-426614174020';

    const res = await request(app)
      .post('/api/routes/calculate')
      .set('Authorization', `Bearer ${dispatcherToken}`)
      .send({
        vehicleId,
        orderIds: [orderId, orderId],
      });

    expect(res.status).toBe(400);
    expect(res.body.success).toBe(false);
    expect(res.body.message).toContain('Duplicate order IDs are not allowed');
  });

  it('GET /api/routes/my returns 200 and active route for authenticated driver', async () => {
    const mockActiveRoute = {
      id: '123e4567-e89b-12d3-a456-426614174030',
      status: 'ACTIVE',
      totalDistanceKm: 24.5,
      totalDurationMin: 45,
      polylineGeometry: '{"type":"LineString","coordinates":[]}',
      vehicleId: '123e4567-e89b-12d3-a456-426614174010',
      driverId,
      dispatcherId: '123e4567-e89b-12d3-a456-426614174090',
      createdAt: new Date(),
      vehicle: {
        id: '123e4567-e89b-12d3-a456-426614174010',
        brand: 'Mercedes-Benz Sprinter',
        licensePlate: '1234-AX-7',
      },
      driver: {
        id: driverId,
        fullName: 'Ivan Ivanov',
        email: 'driver@logistics.by',
        phone: '+375294445566',
      },
      dispatcher: {
        id: '123e4567-e89b-12d3-a456-426614174090',
        fullName: 'Alexander Mikhalkov',
        email: 'dispatcher@logistics.by',
      },
      routePoints: [],
    };

    vi.spyOn(prisma.route, 'findFirst').mockResolvedValue(mockActiveRoute);

    const res = await request(app)
      .get('/api/routes/my')
      .set('Authorization', `Bearer ${driverToken}`);

    expect(res.status).toBe(200);
    expect(res.body.success).toBe(true);
    expect(res.body.data.id).toBe(mockActiveRoute.id);
    expect(res.body.data.status).toBe('ACTIVE');
  });

  it('PATCH /api/routes/:id/vehicle reassigns route vehicle successfully', async () => {
    const routeId = '123e4567-e89b-12d3-a456-426614174030';
    const oldVehicleId = '123e4567-e89b-12d3-a456-426614174010';
    const newVehicleId = '123e4567-e89b-12d3-a456-426614174099';

    vi.spyOn(prisma.route, 'findUnique')
      .mockResolvedValueOnce({
        id: routeId,
        vehicleId: oldVehicleId,
        driverId,
      })
      .mockResolvedValueOnce({
        id: routeId,
        vehicleId: newVehicleId,
        driverId,
        vehicle: {
          id: newVehicleId,
          brand: 'Volvo FH16',
          licensePlate: '9999-AX-7',
        },
        driver: {
          id: driverId,
          fullName: 'Ivan Ivanov',
        },
        dispatcher: {
          id: '123e4567-e89b-12d3-a456-426614174090',
        },
        routePoints: [],
      });

    vi.spyOn(prisma.vehicle, 'findUnique').mockResolvedValue({
      id: newVehicleId,
      brand: 'Volvo FH16',
      licensePlate: '9999-AX-7',
      status: 'AVAILABLE',
    });

    vi.spyOn(prisma, '$transaction').mockImplementation(async (callback) => {
      return callback({
        vehicle: { update: vi.fn() },
        route: { update: vi.fn() },
      });
    });

    const res = await request(app)
      .patch(`/api/routes/${routeId}/vehicle`)
      .set('Authorization', `Bearer ${dispatcherToken}`)
      .send({ vehicleId: newVehicleId });

    expect(res.status).toBe(200);
    expect(res.body.success).toBe(true);
    expect(res.body.data.vehicleId).toBe(newVehicleId);
  });

  it('PATCH /api/routes/:id/vehicle returns 400 when route volume exceeds new vehicle volume capacity', async () => {
    const routeId = '123e4567-e89b-12d3-a456-426614174030';
    const oldVehicleId = '123e4567-e89b-12d3-a456-426614174010';
    const newVehicleId = '123e4567-e89b-12d3-a456-426614174099';

    vi.spyOn(prisma.route, 'findUnique').mockResolvedValueOnce({
      id: routeId,
      vehicleId: oldVehicleId,
      driverId,
      routePoints: [
        {
          id: '123e4567-e89b-12d3-a456-426614174040',
          order: {
            id: '123e4567-e89b-12d3-a456-426614174020',
            weightKg: 300,
            volumeM3: 10.0,
          },
        },
      ],
    });

    vi.spyOn(prisma.vehicle, 'findUnique').mockResolvedValue({
      id: newVehicleId,
      brand: 'Small Van',
      licensePlate: '9999-AX-7',
      capacityKg: 1500,
      volumeM3: 8.0,
      status: 'AVAILABLE',
    });

    const res = await request(app)
      .patch(`/api/routes/${routeId}/vehicle`)
      .set('Authorization', `Bearer ${dispatcherToken}`)
      .send({ vehicleId: newVehicleId });

    expect(res.status).toBe(400);
    expect(res.body.success).toBe(false);
    expect(res.body.message).toContain('exceeds new vehicle volume capacity');
  });

  it('PATCH /api/routes/:id/points/:pointId completes route and frees vehicle when last stop is cancelled', async () => {
    const routeId = '123e4567-e89b-12d3-a456-426614174030';
    const pointId = '123e4567-e89b-12d3-a456-426614174040';
    const orderId = '123e4567-e89b-12d3-a456-426614174020';
    const vehicleId = '123e4567-e89b-12d3-a456-426614174010';

    const routeUpdateMock = vi.fn();
    const vehicleUpdateMock = vi.fn();

    vi.spyOn(prisma.route, 'findUnique')
      .mockResolvedValueOnce({
        id: routeId,
        status: 'ACTIVE',
        vehicleId,
        driverId,
        driver: {
          id: driverId,
          fullName: 'Ivan Ivanov',
          phone: '+375294445566',
        },
        routePoints: [
          {
            id: pointId,
            routeId,
            orderId,
            stopSequence: 1,
            order: {
              id: orderId,
              customerName: 'TechnoSphere LLC',
              status: 'ASSIGNED',
            },
          },
        ],
      })
      .mockResolvedValueOnce({
        id: routeId,
        status: 'COMPLETED',
        vehicleId,
        driverId,
        polylineGeometry: '{"type":"LineString","coordinates":[]}',
        vehicle: {
          id: vehicleId,
          status: 'AVAILABLE',
        },
        driver: {
          id: driverId,
          fullName: 'Ivan Ivanov',
          email: 'driver@logistics.by',
          phone: '+375294445566',
        },
        dispatcher: {
          id: '123e4567-e89b-12d3-a456-426614174090',
          fullName: 'Elena Smirnova',
          email: 'dispatcher@logistics.by',
        },
        routePoints: [
          {
            id: pointId,
            routeId,
            orderId,
            stopSequence: 1,
            actualArrival: null,
            order: {
              id: orderId,
              status: 'CANCELLED',
            },
          },
        ],
      });

    vi.spyOn(prisma, '$transaction').mockImplementation(async (callback) => {
      return callback({
        routePoint: {
          update: vi.fn(),
          findMany: vi.fn().mockResolvedValue([
            {
              id: pointId,
              orderId,
              order: { id: orderId, status: 'CANCELLED' },
            },
          ]),
        },
        order: { update: vi.fn() },
        route: { update: routeUpdateMock },
        vehicle: { update: vehicleUpdateMock },
      });
    });

    const res = await request(app)
      .patch(`/api/routes/${routeId}/points/${pointId}`)
      .set('Authorization', `Bearer ${driverToken}`)
      .send({ status: 'CANCELLED' });

    expect(res.status).toBe(200);
    expect(res.body.success).toBe(true);
    expect(res.body.data.status).toBe('COMPLETED');
    expect(routeUpdateMock).toHaveBeenCalledWith({
      where: { id: routeId },
      data: { status: 'COMPLETED' },
    });
    expect(vehicleUpdateMock).toHaveBeenCalledWith({
      where: { id: vehicleId },
      data: { status: 'AVAILABLE' },
    });
  });

  it('DELETE /api/routes/:id cancels active route, resets orders to PENDING, and frees vehicle', async () => {
    const routeId = '123e4567-e89b-12d3-a456-426614174030';
    const orderId = '123e4567-e89b-12d3-a456-426614174020';
    const vehicleId = '123e4567-e89b-12d3-a456-426614174010';

    const orderUpdateManyMock = vi.fn();
    const vehicleUpdateMock = vi.fn();
    const routeDeleteMock = vi.fn();

    vi.spyOn(prisma.route, 'findUnique').mockResolvedValueOnce({
      id: routeId,
      status: 'ACTIVE',
      vehicleId,
      driverId,
      routePoints: [
        {
          id: '123e4567-e89b-12d3-a456-426614174040',
          orderId,
          order: { id: orderId, status: 'CANCELLED' },
        },
      ],
    });

    vi.spyOn(prisma, '$transaction').mockImplementation(async (callback) => {
      return callback({
        order: { updateMany: orderUpdateManyMock },
        route: {
          findFirst: vi.fn().mockResolvedValue(null),
          delete: routeDeleteMock,
        },
        vehicle: { update: vehicleUpdateMock },
      });
    });

    const res = await request(app)
      .delete(`/api/routes/${routeId}`)
      .set('Authorization', `Bearer ${dispatcherToken}`);

    expect(res.status).toBe(200);
    expect(res.body.success).toBe(true);
    expect(res.body.data.removed).toBe(true);
    expect(res.body.data.resetOrderIds).toEqual([orderId]);
    expect(orderUpdateManyMock).toHaveBeenCalledWith({
      where: { id: { in: [orderId] } },
      data: { status: 'PENDING' },
    });
    expect(vehicleUpdateMock).toHaveBeenCalledWith({
      where: { id: vehicleId },
      data: { status: 'AVAILABLE' },
    });
    expect(routeDeleteMock).toHaveBeenCalledWith({
      where: { id: routeId },
    });
  });
});
