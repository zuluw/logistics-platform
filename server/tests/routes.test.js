import { describe, it, expect, vi, afterEach } from 'vitest';
import request from 'supertest';
import jwt from 'jsonwebtoken';
import app from '../src/app.js';
import { prisma } from '../src/config/prisma.js';
import { env } from '../src/config/env.js';
import { osrmService } from '../src/services/osrm.service.js';
import { mailService } from '../src/services/mail.service.js';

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

  it('POST /api/routes/calculate returns 400 when order deliveryDate does not match routeDate', async () => {
    const vehicleId = '123e4567-e89b-12d3-a456-426614174010';
    const orderId = '123e4567-e89b-12d3-a456-426614174020';

    vi.spyOn(prisma.vehicle, 'findUnique').mockResolvedValue({
      id: vehicleId,
      brand: 'Ford Transit',
      licensePlate: '5678-BX-7',
      capacityKg: 1200,
      volumeM3: 9.5,
      status: 'AVAILABLE',
    });

    vi.spyOn(prisma.order, 'findMany').mockResolvedValue([
      {
        id: orderId,
        customerName: 'Future Delivery Client',
        customerPhone: '+375291112233',
        deliveryAddress: 'Minsk, Nemiga St 5',
        latitude: 53.9031,
        longitude: 27.5518,
        weightKg: 100,
        volumeM3: 1.0,
        deliveryDate: new Date('2026-12-10T00:00:00.000Z'),
        status: 'PENDING',
      },
    ]);

    const res = await request(app)
      .post('/api/routes/calculate')
      .set('Authorization', `Bearer ${dispatcherToken}`)
      .send({
        vehicleId,
        orderIds: [orderId],
        routeDate: '2026-12-05',
      });

    expect(res.status).toBe(400);
    expect(res.body.success).toBe(false);
    expect(res.body.message).toContain('does not match route date');
  });

  it('POST /api/routes/calculate reorders stops by time window and computes estimatedArrivalTime', async () => {
    const vehicleId = '123e4567-e89b-12d3-a456-426614174010';
    const lateOrderId = '123e4567-e89b-12d3-a456-426614174021';
    const earlyOrderId = '123e4567-e89b-12d3-a456-426614174022';

    vi.spyOn(prisma.vehicle, 'findUnique').mockResolvedValue({
      id: vehicleId,
      brand: 'Ford Transit',
      licensePlate: '5678-BX-7',
      capacityKg: 1200,
      volumeM3: 9.5,
      status: 'AVAILABLE',
    });

    vi.spyOn(prisma.order, 'findMany').mockResolvedValue([
      {
        id: lateOrderId,
        customerName: 'Afternoon Client',
        customerPhone: '+375291112233',
        deliveryAddress: 'Minsk, Nemiga St 5',
        latitude: 53.9031,
        longitude: 27.5518,
        weightKg: 100,
        volumeM3: 1.0,
        deliveryDate: new Date('2026-12-05T00:00:00.000Z'),
        timeWindowStart: '11:00',
        timeWindowEnd: '13:00',
        status: 'PENDING',
      },
      {
        id: earlyOrderId,
        customerName: 'Morning Client',
        customerPhone: '+375292223344',
        deliveryAddress: 'Minsk, Kozlova St 8',
        latitude: 53.9075,
        longitude: 27.5892,
        weightKg: 120,
        volumeM3: 1.2,
        deliveryDate: new Date('2026-12-05T00:00:00.000Z'),
        timeWindowStart: '09:00',
        timeWindowEnd: '09:45',
        status: 'PENDING',
      },
    ]);

    vi.spyOn(osrmService, 'optimizeTrip').mockResolvedValueOnce({
      distanceKm: 8.5,
      durationMin: 20,
      geometry: '{"type":"LineString","coordinates":[]}',
      steps: [],
      legDurationsSec: [600, 600],
      waypointsOrder: [0, 1, 2],
    });

    const fixedRouteSpy = vi.spyOn(osrmService, 'calculateFixedRoute').mockResolvedValueOnce({
      distanceKm: 9.4,
      durationMin: 25,
      geometry: '{"type":"LineString","coordinates":[]}',
      steps: [],
      legDurationsSec: [900, 600],
      waypointsOrder: [0, 1, 2],
    });

    const res = await request(app)
      .post('/api/routes/calculate')
      .set('Authorization', `Bearer ${dispatcherToken}`)
      .send({
        vehicleId,
        orderIds: [lateOrderId, earlyOrderId],
        routeDate: '2026-12-05',
        departureTime: '09:00',
      });

    expect(res.status).toBe(200);
    expect(res.body.success).toBe(true);
    expect(fixedRouteSpy).toHaveBeenCalledTimes(1);
    expect(res.body.data.orderedOrders[0].id).toBe(earlyOrderId);
    expect(res.body.data.orderedOrders[0].estimatedArrivalTime).toBe('09:15');
    expect(res.body.data.orderedOrders[1].id).toBe(lateOrderId);
    expect(res.body.data.orderedOrders[1].estimatedArrivalTime).toBe('11:00');
  });

  it('POST /api/routes/calculate preserves manual orderIds sequence when preserveOrder is true', async () => {
    const vehicleId = '123e4567-e89b-12d3-a456-426614174010';
    const orderA = '123e4567-e89b-12d3-a456-426614174021';
    const orderB = '123e4567-e89b-12d3-a456-426614174022';

    vi.spyOn(prisma.vehicle, 'findUnique').mockResolvedValue({
      id: vehicleId,
      brand: 'Ford Transit',
      licensePlate: '5678-BX-7',
      capacityKg: 1200,
      volumeM3: 9.5,
      status: 'AVAILABLE',
    });

    vi.spyOn(prisma.order, 'findMany').mockResolvedValue([
      {
        id: orderB,
        customerName: 'Order B',
        deliveryAddress: 'Minsk, Kozlova St 8',
        latitude: 53.9075,
        longitude: 27.5892,
        weightKg: 120,
        volumeM3: 1.2,
        deliveryDate: new Date('2026-12-05T00:00:00.000Z'),
        status: 'PENDING',
      },
      {
        id: orderA,
        customerName: 'Order A',
        deliveryAddress: 'Minsk, Nemiga St 5',
        latitude: 53.9031,
        longitude: 27.5518,
        weightKg: 100,
        volumeM3: 1.0,
        deliveryDate: new Date('2026-12-05T00:00:00.000Z'),
        status: 'PENDING',
      },
    ]);

    const optimizeSpy = vi.spyOn(osrmService, 'optimizeTrip');
    const fixedSpy = vi.spyOn(osrmService, 'calculateFixedRoute').mockResolvedValueOnce({
      distanceKm: 6.2,
      durationMin: 16,
      geometry: '{"type":"LineString","coordinates":[]}',
      steps: [],
      legDurationsSec: [420, 540],
      waypointsOrder: [0, 1, 2],
    });

    const res = await request(app)
      .post('/api/routes/calculate')
      .set('Authorization', `Bearer ${dispatcherToken}`)
      .send({
        vehicleId,
        orderIds: [orderA, orderB],
        routeDate: '2026-12-05',
        departureTime: '09:00',
        preserveOrder: true,
      });

    expect(res.status).toBe(200);
    expect(res.body.success).toBe(true);
    expect(optimizeSpy).not.toHaveBeenCalled();
    expect(fixedSpy).toHaveBeenCalledTimes(1);
    expect(res.body.data.preserveOrder).toBe(true);
    expect(res.body.data.orderedOrders.map((o) => o.id)).toEqual([orderA, orderB]);
  });

  it('POST /api/routes/calculate returns 400 when delivery time window cannot be met', async () => {
    const vehicleId = '123e4567-e89b-12d3-a456-426614174010';
    const orderId = '123e4567-e89b-12d3-a456-426614174020';

    vi.spyOn(prisma.vehicle, 'findUnique').mockResolvedValue({
      id: vehicleId,
      brand: 'Ford Transit',
      licensePlate: '5678-BX-7',
      capacityKg: 1200,
      volumeM3: 9.5,
      status: 'AVAILABLE',
    });

    vi.spyOn(prisma.order, 'findMany').mockResolvedValue([
      {
        id: orderId,
        customerName: 'Early Window Client',
        customerPhone: '+375291112233',
        deliveryAddress: 'Minsk, Nemiga St 5',
        latitude: 53.9031,
        longitude: 27.5518,
        weightKg: 100,
        volumeM3: 1.0,
        deliveryDate: new Date('2026-12-05T00:00:00.000Z'),
        timeWindowStart: '09:00',
        timeWindowEnd: '10:00',
        status: 'PENDING',
      },
    ]);

    vi.spyOn(osrmService, 'optimizeTrip').mockResolvedValueOnce({
      distanceKm: 5.0,
      durationMin: 12,
      geometry: '{"type":"LineString","coordinates":[]}',
      steps: [],
      legDurationsSec: [720],
      waypointsOrder: [0, 1],
    });

    vi.spyOn(osrmService, 'calculateFixedRoute').mockResolvedValueOnce({
      distanceKm: 5.0,
      durationMin: 12,
      geometry: '{"type":"LineString","coordinates":[]}',
      steps: [],
      legDurationsSec: [720],
      waypointsOrder: [0, 1],
    });

    const res = await request(app)
      .post('/api/routes/calculate')
      .set('Authorization', `Bearer ${dispatcherToken}`)
      .send({
        vehicleId,
        orderIds: [orderId],
        routeDate: '2026-12-05',
        departureTime: '15:00',
      });

    expect(res.status).toBe(400);
    expect(res.body.success).toBe(false);
    expect(res.body.message).toContain('Cannot meet delivery time window');
  });

  it('POST /api/routes/auto-allocate packs heaviest feasible orders within vehicle weight and volume limits', async () => {
    const vehicleId = '123e4567-e89b-12d3-a456-426614174010';
    const orderA = '123e4567-e89b-12d3-a456-426614174021';
    const orderB = '123e4567-e89b-12d3-a456-426614174022';
    const orderC = '123e4567-e89b-12d3-a456-426614174023';

    vi.spyOn(prisma.vehicle, 'findUnique').mockResolvedValue({
      id: vehicleId,
      brand: 'Compact Van',
      licensePlate: '5555-AX-7',
      capacityKg: 500,
      volumeM3: 4.0,
      status: 'AVAILABLE',
      currentDriverId: driverId,
      currentDriver: {
        id: driverId,
        fullName: 'Ivan Ivanov',
        email: 'driver@logistics.by',
        phone: '+375294445566',
      },
    });

    vi.spyOn(prisma.order, 'findMany').mockResolvedValue([
      {
        id: orderB,
        customerName: 'Medium Order',
        deliveryAddress: 'Minsk, Nemiga St 5',
        latitude: 53.9031,
        longitude: 27.5518,
        weightKg: 200,
        volumeM3: 1.5,
        deliveryDate: new Date('2026-12-05T00:00:00.000Z'),
        status: 'PENDING',
      },
      {
        id: orderA,
        customerName: 'Heavy Order',
        deliveryAddress: 'Minsk, Kozlova St 8',
        latitude: 53.9075,
        longitude: 27.5892,
        weightKg: 400,
        volumeM3: 3.0,
        deliveryDate: new Date('2026-12-05T00:00:00.000Z'),
        status: 'PENDING',
      },
      {
        id: orderC,
        customerName: 'Light Order',
        deliveryAddress: 'Minsk, Nezavisimosti Ave 4',
        latitude: 53.8961,
        longitude: 27.5503,
        weightKg: 90,
        volumeM3: 0.8,
        deliveryDate: new Date('2026-12-05T00:00:00.000Z'),
        status: 'PENDING',
      },
    ]);

    vi.spyOn(osrmService, 'optimizeTrip').mockResolvedValueOnce({
      distanceKm: 7.2,
      durationMin: 18,
      geometry: '{"type":"LineString","coordinates":[]}',
      steps: [],
      legDurationsSec: [480, 600],
      waypointsOrder: [0, 1, 2],
    });

    const res = await request(app)
      .post('/api/routes/auto-allocate')
      .set('Authorization', `Bearer ${dispatcherToken}`)
      .send({
        vehicleId,
        routeDate: '2026-12-05',
        departureTime: '09:00',
      });

    expect(res.status).toBe(200);
    expect(res.body.success).toBe(true);
    expect(res.body.data.selectedOrderIds).toEqual([orderA, orderC]);
    expect(res.body.data.skippedOrders).toHaveLength(1);
    expect(res.body.data.skippedOrders[0].id).toBe(orderB);
  });

  it('POST /api/routes/auto-distribute distributes pending orders across multiple available vehicles', async () => {
    const vehicle1Id = '123e4567-e89b-12d3-a456-426614174011';
    const vehicle2Id = '123e4567-e89b-12d3-a456-426614174012';
    const order1 = '123e4567-e89b-12d3-a456-426614174031';
    const order2 = '123e4567-e89b-12d3-a456-426614174032';
    const order3 = '123e4567-e89b-12d3-a456-426614174033';

    vi.spyOn(prisma.vehicle, 'findMany').mockResolvedValue([
      {
        id: vehicle1Id,
        brand: 'Mercedes-Benz Sprinter',
        licensePlate: '1234-AX-7',
        capacityKg: 1000,
        volumeM3: 10.0,
        status: 'AVAILABLE',
        currentDriverId: driverId,
        currentDriver: {
          id: driverId,
          fullName: 'Ivan Ivanov',
          email: 'driver@logistics.by',
          phone: '+375293000003',
        },
      },
      {
        id: vehicle2Id,
        brand: 'Ford Transit',
        licensePlate: '5678-BX-7',
        capacityKg: 500,
        volumeM3: 5.0,
        status: 'AVAILABLE',
        currentDriverId: '123e4567-e89b-12d3-a456-426614174092',
        currentDriver: {
          id: '123e4567-e89b-12d3-a456-426614174092',
          fullName: 'Dmitry Kovalev',
          email: 'driver2@logistics.by',
          phone: '+375294000004',
        },
      },
    ]);

    vi.spyOn(prisma.order, 'findMany').mockResolvedValue([
      {
        id: order2,
        customerName: 'Order Two',
        deliveryAddress: 'Minsk, Nemiga St 5',
        latitude: 53.9031,
        longitude: 27.5518,
        weightKg: 400,
        volumeM3: 3.0,
        deliveryDate: new Date('2026-12-05T00:00:00.000Z'),
        status: 'PENDING',
      },
      {
        id: order1,
        customerName: 'Order One',
        deliveryAddress: 'Minsk, Kozlova St 8',
        latitude: 53.9075,
        longitude: 27.5892,
        weightKg: 700,
        volumeM3: 4.0,
        deliveryDate: new Date('2026-12-05T00:00:00.000Z'),
        status: 'PENDING',
      },
      {
        id: order3,
        customerName: 'Order Three',
        deliveryAddress: 'Minsk, Nezavisimosti Ave 4',
        latitude: 53.8961,
        longitude: 27.5503,
        weightKg: 250,
        volumeM3: 2.0,
        deliveryDate: new Date('2026-12-05T00:00:00.000Z'),
        status: 'PENDING',
      },
    ]);

    vi.spyOn(osrmService, 'optimizeTrip')
      .mockResolvedValueOnce({
        distanceKm: 6.5,
        durationMin: 15,
        geometry: '{"type":"LineString","coordinates":[]}',
        steps: [],
        legDurationsSec: [420, 480],
        waypointsOrder: [0, 1, 2],
      })
      .mockResolvedValueOnce({
        distanceKm: 3.2,
        durationMin: 8,
        geometry: '{"type":"LineString","coordinates":[]}',
        steps: [],
        legDurationsSec: [480],
        waypointsOrder: [0, 1],
      });

    const res = await request(app)
      .post('/api/routes/auto-distribute')
      .set('Authorization', `Bearer ${dispatcherToken}`)
      .send({
        routeDate: '2026-12-05',
        departureTime: '09:00',
      });

    expect(res.status).toBe(200);
    expect(res.body.success).toBe(true);
    expect(res.body.data.plans).toHaveLength(2);
    expect(res.body.data.plans[0].vehicle.id).toBe(vehicle1Id);
    expect(res.body.data.plans[0].orderedOrders.map((o) => o.id)).toEqual([order1, order3]);
    expect(res.body.data.plans[1].vehicle.id).toBe(vehicle2Id);
    expect(res.body.data.plans[1].orderedOrders.map((o) => o.id)).toEqual([order2]);
    expect(res.body.data.unassignedOrders).toHaveLength(0);
  });

  it('PATCH /api/routes/:id updates vehicle, adds order, and reorders stops on an active route', async () => {
    const routeId = '123e4567-e89b-12d3-a456-426614174030';
    const oldVehicleId = '123e4567-e89b-12d3-a456-426614174010';
    const newVehicleId = '123e4567-e89b-12d3-a456-426614174099';
    const order1 = '123e4567-e89b-12d3-a456-426614174021';
    const order2 = '123e4567-e89b-12d3-a456-426614174022';

    const order1Obj = {
      id: order1,
      customerName: 'Order One',
      deliveryAddress: 'Minsk, Nemiga St 5',
      latitude: 53.9031,
      longitude: 27.5518,
      weightKg: 200,
      volumeM3: 1.5,
      deliveryDate: new Date('2026-12-05T00:00:00.000Z'),
      status: 'ASSIGNED',
    };

    const order2Obj = {
      id: order2,
      customerName: 'Order Two',
      deliveryAddress: 'Minsk, Kozlova St 8',
      latitude: 53.9075,
      longitude: 27.5892,
      weightKg: 300,
      volumeM3: 2.0,
      deliveryDate: new Date('2026-12-05T00:00:00.000Z'),
      status: 'PENDING',
    };

    vi.spyOn(prisma.route, 'findUnique')
      .mockResolvedValueOnce({
        id: routeId,
        status: 'ACTIVE',
        routeDate: new Date('2026-12-05T09:00:00.000Z'),
        vehicleId: oldVehicleId,
        driverId,
        vehicle: {
          id: oldVehicleId,
          brand: 'Ford Transit',
          licensePlate: '5678-BX-7',
          capacityKg: 1200,
          volumeM3: 9.5,
        },
        routePoints: [
          {
            id: '123e4567-e89b-12d3-a456-426614174040',
            orderId: order1,
            stopSequence: 1,
            actualArrival: null,
            order: order1Obj,
          },
        ],
      })
      .mockResolvedValueOnce({
        id: routeId,
        status: 'ACTIVE',
        routeDate: new Date('2026-12-05T09:00:00.000Z'),
        vehicleId: newVehicleId,
        driverId,
        totalDistanceKm: 8.1,
        totalDurationMin: 20,
        polylineGeometry: '{"type":"LineString","coordinates":[]}',
        vehicle: {
          id: newVehicleId,
          brand: 'Volkswagen Crafter',
          licensePlate: '9012-CX-7',
          capacityKg: 2000,
          volumeM3: 15.0,
        },
        driver: {
          id: driverId,
          fullName: 'Ivan Ivanov',
          email: 'driver@logistics.by',
          phone: '+375293000003',
        },
        dispatcher: {
          id: '123e4567-e89b-12d3-a456-426614174090',
          fullName: 'Elena Smirnova',
          email: 'dispatcher@logistics.by',
        },
        routePoints: [
          {
            id: 'pt-1',
            orderId: order2,
            stopSequence: 1,
            order: { ...order2Obj, status: 'ASSIGNED' },
          },
          {
            id: 'pt-2',
            orderId: order1,
            stopSequence: 2,
            order: order1Obj,
          },
        ],
      });

    vi.spyOn(prisma.vehicle, 'findUnique').mockResolvedValue({
      id: newVehicleId,
      brand: 'Volkswagen Crafter',
      licensePlate: '9012-CX-7',
      capacityKg: 2000,
      volumeM3: 15.0,
      status: 'AVAILABLE',
    });

    vi.spyOn(prisma.order, 'findMany').mockResolvedValue([order1Obj, order2Obj]);

    vi.spyOn(osrmService, 'calculateFixedRoute').mockResolvedValueOnce({
      distanceKm: 8.1,
      durationMin: 20,
      geometry: '{"type":"LineString","coordinates":[]}',
      steps: [],
      legDurationsSec: [600, 600],
      waypointsOrder: [0, 1, 2],
    });

    const routePointCreateManyMock = vi.fn();

    vi.spyOn(prisma, '$transaction').mockImplementation(async (callback) => {
      return callback({
        route: {
          findFirst: vi.fn().mockResolvedValue(null),
          update: vi.fn(),
        },
        vehicle: { update: vi.fn() },
        order: { updateMany: vi.fn() },
        routePoint: {
          deleteMany: vi.fn(),
          createMany: routePointCreateManyMock,
        },
      });
    });

    const res = await request(app)
      .patch(`/api/routes/${routeId}`)
      .set('Authorization', `Bearer ${dispatcherToken}`)
      .send({
        vehicleId: newVehicleId,
        orderIds: [order2, order1],
      });

    expect(res.status).toBe(200);
    expect(res.body.success).toBe(true);
    expect(res.body.data.vehicleId).toBe(newVehicleId);
    expect(routePointCreateManyMock).toHaveBeenCalledWith({
      data: [
        expect.objectContaining({ routeId, orderId: order2, stopSequence: 1 }),
        expect.objectContaining({ routeId, orderId: order1, stopSequence: 2 }),
      ],
    });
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

  it('PATCH /api/routes/:id/points/:pointId sends delivery confirmation email when customerEmail is present and status is DELIVERED', async () => {
    const routeId = '123e4567-e89b-12d3-a456-426614174030';
    const pointId = '123e4567-e89b-12d3-a456-426614174040';
    const orderId = '123e4567-e89b-12d3-a456-426614174020';
    const vehicleId = '123e4567-e89b-12d3-a456-426614174010';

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
              customerEmail: 'orders@technosphera.by',
              deliveryAddress: 'Minsk, Nezavisimosti Ave 4',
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
            actualArrival: new Date(),
            order: {
              id: orderId,
              customerName: 'TechnoSphere LLC',
              customerEmail: 'orders@technosphera.by',
              status: 'DELIVERED',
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
              order: { id: orderId, status: 'DELIVERED' },
            },
          ]),
        },
        order: { update: vi.fn() },
        route: { update: vi.fn() },
        vehicle: { update: vi.fn() },
      });
    });

    const sendMailSpy = vi
      .spyOn(mailService, 'sendDeliveryConfirmationEmail')
      .mockResolvedValueOnce({
        info: {},
        previewUrl: 'https://ethereal.email/message/test-preview',
      });

    const res = await request(app)
      .patch(`/api/routes/${routeId}/points/${pointId}`)
      .set('Authorization', `Bearer ${driverToken}`)
      .send({ status: 'DELIVERED' });

    expect(res.status).toBe(200);
    expect(res.body.success).toBe(true);
    expect(sendMailSpy).toHaveBeenCalledWith(
      'orders@technosphera.by',
      expect.objectContaining({
        customerName: 'TechnoSphere LLC',
        deliveryAddress: 'Minsk, Nezavisimosti Ave 4',
        courierName: 'Ivan Ivanov',
      })
    );
    expect(res.body.data.deliveryNotification).toEqual({
      sent: true,
      recipient: 'orders@technosphera.by',
      customerName: 'TechnoSphere LLC',
      previewUrl: 'https://ethereal.email/message/test-preview',
    });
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
