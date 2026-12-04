import { prisma } from '../../config/prisma.js';
import { ApiError } from '../../common/errors/apiError.js';
import { osrmService } from '../../services/osrm.service.js';
import { socketService } from '../../services/socket.service.js';
import { mailService } from '../../services/mail.service.js';
import { auditService } from '../audit/audit.service.js';

const DEFAULT_WAREHOUSE_COORDS = {
  latitude: 53.8961,
  longitude: 27.5503,
};

const ROUTE_INCLUDE = {
  vehicle: true,
  driver: { select: { id: true, fullName: true, email: true, phone: true } },
  dispatcher: { select: { id: true, fullName: true, email: true } },
  routePoints: {
    include: { order: true },
    orderBy: { stopSequence: 'asc' },
  },
};

function attachSteps(route) {
  if (!route) return route;
  let steps = [];
  if (route.polylineGeometry) {
    try {
      const parsed = typeof route.polylineGeometry === 'string'
        ? JSON.parse(route.polylineGeometry)
        : route.polylineGeometry;
      if (Array.isArray(parsed?.steps)) {
        steps = parsed.steps;
      }
    } catch {}
  }
  return { ...route, steps };
}

function parseTimeToMinutes(timeStr) {
  if (!timeStr || typeof timeStr !== 'string') return null;
  const parts = timeStr.split(':');
  if (parts.length !== 2) return null;
  const hours = Number(parts[0]);
  const mins = Number(parts[1]);
  if (!Number.isFinite(hours) || !Number.isFinite(mins)) return null;
  return hours * 60 + mins;
}

function formatMinutesToTime(totalMinutes) {
  const normalized = Math.max(0, Math.round(totalMinutes));
  const hours = Math.floor(normalized / 60) % 24;
  const mins = normalized % 60;
  return `${String(hours).padStart(2, '0')}:${String(mins).padStart(2, '0')}`;
}

function buildArrivalDate(dateStr, totalMinutes) {
  const normalized = Math.max(0, Math.round(totalMinutes));
  const dayOffset = Math.floor(normalized / 1440);
  const timeMinutes = normalized % 1440;
  const baseDate = new Date(`${dateStr}T00:00:00.000Z`);
  baseDate.setUTCDate(baseDate.getUTCDate() + dayOffset);
  const hhmm = formatMinutesToTime(timeMinutes);
  return new Date(`${baseDate.toISOString().slice(0, 10)}T${hhmm}:00.000Z`);
}

function toDateOnlyString(value) {
  if (!value) return null;
  const parsed = new Date(value);
  if (isNaN(parsed.getTime())) return null;
  return parsed.toISOString().slice(0, 10);
}

function evaluateSchedule(
  orderedOrders,
  legDurationsSec,
  totalDurationMin,
  departureMin,
  dateStr,
  skipDeliveredCheck = false,
) {
  let currentMin = departureMin;
  let hasViolation = false;
  let firstViolation = null;
  const schedule = [];

  for (let i = 0; i < orderedOrders.length; i += 1) {
    const order = orderedOrders[i];
    let travelMin = 0;
    if (Array.isArray(legDurationsSec) && legDurationsSec[i] !== undefined) {
      travelMin = Math.max(1, Math.round(legDurationsSec[i] / 60));
    } else if (orderedOrders.length > 0 && totalDurationMin > 0) {
      travelMin = Math.max(1, Math.round(totalDurationMin / orderedOrders.length));
    }

    const rawArrivalMin = currentMin + travelMin;
    const startMin = parseTimeToMinutes(order.timeWindowStart);
    const endMin = parseTimeToMinutes(order.timeWindowEnd);

    const effectiveArrivalMin =
      startMin !== null && rawArrivalMin < startMin ? startMin : rawArrivalMin;

    const shouldCheckWindow = !(skipDeliveredCheck && order.status === 'DELIVERED');
    const isLate = shouldCheckWindow && endMin !== null && effectiveArrivalMin > endMin;
    if (isLate && !hasViolation) {
      hasViolation = true;
      firstViolation = {
        order,
        arrivalTime: formatMinutesToTime(effectiveArrivalMin),
      };
    }

    schedule.push({
      orderId: order.id,
      arrivalMinutes: effectiveArrivalMin,
      estimatedArrivalTime: formatMinutesToTime(effectiveArrivalMin),
      estimatedArrival: buildArrivalDate(dateStr, effectiveArrivalMin),
    });

    currentMin = effectiveArrivalMin;
  }

  return { hasViolation, firstViolation, schedule };
}

async function resolveAndValidate(vehicleId, orderIds, routeDate) {
  const vehicle = await prisma.vehicle.findUnique({ where: { id: vehicleId } });

  if (!vehicle) {
    throw ApiError.notFound('Vehicle not found');
  }

  if (vehicle.status !== 'AVAILABLE') {
    throw ApiError.badRequest('Vehicle is not available');
  }

  const orders = await prisma.order.findMany({
    where: { id: { in: orderIds } },
  });

  if (orders.length !== orderIds.length) {
    throw ApiError.badRequest('One or more orders were not found');
  }

  const orderById = new Map(orders.map((o) => [o.id, o]));
  const orderedInputOrders = orderIds.map((id) => orderById.get(id));

  const nonPending = orderedInputOrders.filter((o) => o.status !== 'PENDING');
  if (nonPending.length > 0) {
    throw ApiError.badRequest('All orders must have PENDING status');
  }

  const explicitRouteDateStr = routeDate ? toDateOnlyString(routeDate) : null;
  const orderDates = orderedInputOrders
    .map((o) => toDateOnlyString(o.deliveryDate))
    .filter(Boolean);
  const distinctOrderDates = [...new Set(orderDates)];

  if (!explicitRouteDateStr && distinctOrderDates.length > 1) {
    throw ApiError.badRequest(
      `Selected orders have different delivery dates (${distinctOrderDates.join(', ')})`,
    );
  }

  const effectiveRouteDateStr =
    explicitRouteDateStr || distinctOrderDates[0] || new Date().toISOString().slice(0, 10);

  if (explicitRouteDateStr) {
    const mismatchedOrder = orderedInputOrders.find((o) => {
      const orderDateStr = toDateOnlyString(o.deliveryDate);
      return orderDateStr && orderDateStr !== explicitRouteDateStr;
    });

    if (mismatchedOrder) {
      const orderDateStr = toDateOnlyString(mismatchedOrder.deliveryDate);
      throw ApiError.badRequest(
        `Order for ${mismatchedOrder.customerName} is scheduled for ${orderDateStr}, which does not match route date ${explicitRouteDateStr}`,
      );
    }
  }

  const totalWeight = orderedInputOrders.reduce((sum, o) => sum + o.weightKg, 0);
  if (totalWeight > vehicle.capacityKg) {
    throw ApiError.badRequest(
      `Total order weight (${totalWeight.toFixed(2)} kg) exceeds vehicle capacity (${vehicle.capacityKg} kg)`,
    );
  }

  const totalVolume = orderedInputOrders.reduce((sum, o) => sum + o.volumeM3, 0);
  if (totalVolume > vehicle.volumeM3) {
    throw ApiError.badRequest(
      `Total order volume (${totalVolume.toFixed(2)} m3) exceeds vehicle volume capacity (${vehicle.volumeM3} m3)`,
    );
  }

  return { vehicle, orders: orderedInputOrders, effectiveRouteDateStr };
}

function buildCoordinates(warehouseCoords, orders) {
  const warehouse = [warehouseCoords.longitude, warehouseCoords.latitude];
  const stops = orders.map((o) => [o.longitude, o.latitude]);
  return [warehouse, ...stops];
}

function applyWaypointOrder(orders, waypointsOrder) {
  const stopOrder = waypointsOrder.slice(1).map((wi) => wi - 1);
  return stopOrder.map((i) => orders[i]);
}

function sortOrdersByTimeWindows(orders) {
  return [...orders].sort((a, b) => {
    const aHasWindow = Boolean(a.timeWindowStart || a.timeWindowEnd);
    const bHasWindow = Boolean(b.timeWindowStart || b.timeWindowEnd);
    if (aHasWindow !== bHasWindow) {
      return aHasWindow ? -1 : 1;
    }
    const aEnd = parseTimeToMinutes(a.timeWindowEnd) ?? 24 * 60;
    const bEnd = parseTimeToMinutes(b.timeWindowEnd) ?? 24 * 60;
    if (aEnd !== bEnd) {
      return aEnd - bEnd;
    }
    const aStart = parseTimeToMinutes(a.timeWindowStart) ?? 0;
    const bStart = parseTimeToMinutes(b.timeWindowStart) ?? 0;
    return aStart - bStart;
  });
}

async function planRouteWithTimeWindows(
  orders,
  warehouseCoords,
  routeDateStr,
  departureTime,
  preserveOrder = false,
  skipDeliveredCheck = false,
) {
  const departureMin = parseTimeToMinutes(departureTime) ?? 540;

  if (preserveOrder) {
    const fixedCoords = buildCoordinates(warehouseCoords, orders);
    const fixedOsrm = await osrmService.calculateFixedRoute(fixedCoords);
    const fixedEval = evaluateSchedule(
      orders,
      fixedOsrm.legDurationsSec,
      fixedOsrm.durationMin,
      departureMin,
      routeDateStr,
      skipDeliveredCheck,
    );

    if (fixedEval.hasViolation) {
      const vOrder = fixedEval.firstViolation.order;
      const windowLabel = `${vOrder.timeWindowStart || '00:00'}-${vOrder.timeWindowEnd}`;
      const err = ApiError.badRequest(
        `Cannot meet delivery time window for ${vOrder.customerName} (${windowLabel}, estimated arrival ${fixedEval.firstViolation.arrivalTime})`,
      );
      err.violatingOrderId = vOrder.id;
      throw err;
    }

    return {
      osrmResult: fixedOsrm,
      orderedOrders: orders,
      schedule: fixedEval.schedule,
    };
  }

  const coordinates = buildCoordinates(warehouseCoords, orders);
  const osrmTrip = await osrmService.optimizeTrip(coordinates);
  const orderedOrders = applyWaypointOrder(orders, osrmTrip.waypointsOrder);
  const eval1 = evaluateSchedule(
    orderedOrders,
    osrmTrip.legDurationsSec,
    osrmTrip.durationMin,
    departureMin,
    routeDateStr,
    skipDeliveredCheck,
  );

  if (!eval1.hasViolation) {
    return {
      osrmResult: osrmTrip,
      orderedOrders,
      schedule: eval1.schedule,
    };
  }

  const timeSortedOrders = sortOrdersByTimeWindows(orders);
  const sortedCoordinates = buildCoordinates(warehouseCoords, timeSortedOrders);
  const fixedOsrm = await osrmService.calculateFixedRoute(sortedCoordinates);
  const eval2 = evaluateSchedule(
    timeSortedOrders,
    fixedOsrm.legDurationsSec,
    fixedOsrm.durationMin,
    departureMin,
    routeDateStr,
    skipDeliveredCheck,
  );

  if (eval2.hasViolation) {
    const vOrder = eval2.firstViolation.order;
    const windowLabel = `${vOrder.timeWindowStart || '00:00'}-${vOrder.timeWindowEnd}`;
    const err = ApiError.badRequest(
      `Cannot meet delivery time window for ${vOrder.customerName} (${windowLabel}, estimated arrival ${eval2.firstViolation.arrivalTime})`,
    );
    err.violatingOrderId = vOrder.id;
    throw err;
  }

  return {
    osrmResult: fixedOsrm,
    orderedOrders: timeSortedOrders,
    schedule: eval2.schedule,
  };
}

async function planBestFeasibleSubset(candidateOrders, warehouseCoords, routeDateStr, departureTime) {
  let remaining = [...candidateOrders];
  const skippedOrders = [];

  while (remaining.length > 0) {
    try {
      const plan = await planRouteWithTimeWindows(
        remaining,
        warehouseCoords,
        routeDateStr,
        departureTime,
      );
      return { plan, skippedOrders };
    } catch (error) {
      if (!error.violatingOrderId || remaining.length === 1) {
        if (error.violatingOrderId) {
          skippedOrders.push(...remaining);
          return { plan: null, skippedOrders };
        }
        throw error;
      }
      const dropped = remaining.find((o) => o.id === error.violatingOrderId);
      if (dropped) {
        skippedOrders.push(dropped);
      }
      remaining = remaining.filter((o) => o.id !== error.violatingOrderId);
    }
  }

  return { plan: null, skippedOrders };
}

function partitionOrdersByDateAndDeparture(orders, routeDateStr, departureMin) {
  const eligible = [];
  const ineligible = [];

  for (const order of orders) {
    const orderDateStr = toDateOnlyString(order.deliveryDate);
    if (orderDateStr && orderDateStr !== routeDateStr) {
      ineligible.push(order);
      continue;
    }

    const endMin = parseTimeToMinutes(order.timeWindowEnd);
    if (endMin !== null && endMin <= departureMin) {
      ineligible.push(order);
      continue;
    }

    eligible.push(order);
  }

  eligible.sort((a, b) => b.weightKg - a.weightKg || b.volumeM3 - a.volumeM3);

  return { eligible, ineligible };
}

export class RoutesService {
  async calculateRoute({
    vehicleId,
    orderIds,
    routeDate,
    departureTime = '09:00',
    preserveOrder = false,
    warehouseCoords = DEFAULT_WAREHOUSE_COORDS,
  }) {
    const { vehicle, orders, effectiveRouteDateStr } = await resolveAndValidate(
      vehicleId,
      orderIds,
      routeDate,
    );

    const { osrmResult, orderedOrders, schedule } = await planRouteWithTimeWindows(
      orders,
      warehouseCoords,
      effectiveRouteDateStr,
      departureTime,
      preserveOrder,
    );

    return {
      vehicle,
      routeDate: effectiveRouteDateStr,
      departureTime,
      preserveOrder,
      distanceKm: osrmResult.distanceKm,
      durationMin: osrmResult.durationMin,
      geometry: osrmResult.geometry,
      steps: osrmResult.steps || [],
      orderedOrders: orderedOrders.map((order, index) => ({
        ...order,
        estimatedArrivalTime: schedule[index]?.estimatedArrivalTime || null,
        estimatedArrival: schedule[index]?.estimatedArrival || null,
      })),
    };
  }

  async autoAllocateRoute({
    vehicleId,
    routeDate,
    departureTime = '09:00',
    warehouseCoords = DEFAULT_WAREHOUSE_COORDS,
  }) {
    const vehicle = await prisma.vehicle.findUnique({
      where: { id: vehicleId },
      include: {
        currentDriver: {
          select: { id: true, fullName: true, email: true, phone: true },
        },
      },
    });

    if (!vehicle) {
      throw ApiError.notFound('Vehicle not found');
    }

    if (vehicle.status !== 'AVAILABLE') {
      throw ApiError.badRequest('Vehicle is not available');
    }

    const effectiveRouteDateStr = routeDate
      ? toDateOnlyString(routeDate)
      : new Date().toISOString().slice(0, 10);
    const departureMin = parseTimeToMinutes(departureTime) ?? 540;

    const pendingOrders = await prisma.order.findMany({
      where: { status: 'PENDING' },
    });

    const { eligible } = partitionOrdersByDateAndDeparture(
      pendingOrders,
      effectiveRouteDateStr,
      departureMin,
    );

    const packedOrders = [];
    const skippedOrders = [];
    let usedWeight = 0;
    let usedVolume = 0;

    for (const order of eligible) {
      if (
        usedWeight + order.weightKg <= vehicle.capacityKg &&
        usedVolume + order.volumeM3 <= vehicle.volumeM3
      ) {
        packedOrders.push(order);
        usedWeight += order.weightKg;
        usedVolume += order.volumeM3;
      } else {
        skippedOrders.push(order);
      }
    }

    if (packedOrders.length === 0) {
      throw ApiError.badRequest('No pending orders fit this vehicle capacity and delivery schedule');
    }

    const { plan, skippedOrders: timeSkipped } = await planBestFeasibleSubset(
      packedOrders,
      warehouseCoords,
      effectiveRouteDateStr,
      departureTime,
    );

    if (!plan) {
      throw ApiError.badRequest('No pending orders can meet their delivery time windows from the selected departure time');
    }

    const allSkipped = [...skippedOrders, ...timeSkipped];

    return {
      vehicle,
      routeDate: effectiveRouteDateStr,
      departureTime,
      preserveOrder: false,
      distanceKm: plan.osrmResult.distanceKm,
      durationMin: plan.osrmResult.durationMin,
      geometry: plan.osrmResult.geometry,
      steps: plan.osrmResult.steps || [],
      orderedOrders: plan.orderedOrders.map((order, index) => ({
        ...order,
        estimatedArrivalTime: plan.schedule[index]?.estimatedArrivalTime || null,
        estimatedArrival: plan.schedule[index]?.estimatedArrival || null,
      })),
      selectedOrderIds: plan.orderedOrders.map((o) => o.id),
      skippedOrders: allSkipped,
    };
  }

  async autoDistributeFleet({
    routeDate,
    departureTime = '09:00',
    warehouseCoords = DEFAULT_WAREHOUSE_COORDS,
  }) {
    const availableVehicles = await prisma.vehicle.findMany({
      where: {
        status: 'AVAILABLE',
        currentDriverId: { not: null },
      },
      include: {
        currentDriver: {
          select: { id: true, fullName: true, email: true, phone: true },
        },
      },
      orderBy: { capacityKg: 'desc' },
    });

    if (availableVehicles.length === 0) {
      throw ApiError.badRequest('No available vehicles with assigned drivers found');
    }

    const effectiveRouteDateStr = routeDate
      ? toDateOnlyString(routeDate)
      : new Date().toISOString().slice(0, 10);
    const departureMin = parseTimeToMinutes(departureTime) ?? 540;

    const pendingOrders = await prisma.order.findMany({
      where: { status: 'PENDING' },
    });

    const { eligible, ineligible } = partitionOrdersByDateAndDeparture(
      pendingOrders,
      effectiveRouteDateStr,
      departureMin,
    );

    if (eligible.length === 0) {
      throw ApiError.badRequest('No eligible pending orders found for the selected date and departure time');
    }

    const bins = availableVehicles.map((vehicle) => ({
      vehicle,
      orders: [],
      usedWeight: 0,
      usedVolume: 0,
    }));

    const unassignedOrders = [...ineligible];

    for (const order of eligible) {
      const targetBin = bins.find(
        (bin) =>
          bin.usedWeight + order.weightKg <= bin.vehicle.capacityKg &&
          bin.usedVolume + order.volumeM3 <= bin.vehicle.volumeM3
      );

      if (targetBin) {
        targetBin.orders.push(order);
        targetBin.usedWeight += order.weightKg;
        targetBin.usedVolume += order.volumeM3;
      } else {
        unassignedOrders.push(order);
      }
    }

    const plans = [];

    for (const bin of bins) {
      if (bin.orders.length === 0) continue;

      const { plan, skippedOrders } = await planBestFeasibleSubset(
        bin.orders,
        warehouseCoords,
        effectiveRouteDateStr,
        departureTime,
      );

      if (skippedOrders.length > 0) {
        unassignedOrders.push(...skippedOrders);
      }

      if (!plan) continue;

      plans.push({
        vehicle: bin.vehicle,
        driver: bin.vehicle.currentDriver,
        routeDate: effectiveRouteDateStr,
        departureTime,
        distanceKm: plan.osrmResult.distanceKm,
        durationMin: plan.osrmResult.durationMin,
        geometry: plan.osrmResult.geometry,
        steps: plan.osrmResult.steps || [],
        orderedOrders: plan.orderedOrders.map((order, index) => ({
          ...order,
          estimatedArrivalTime: plan.schedule[index]?.estimatedArrivalTime || null,
          estimatedArrival: plan.schedule[index]?.estimatedArrival || null,
        })),
      });
    }

    if (plans.length === 0) {
      throw ApiError.badRequest('Could not build any route within vehicle capacities and time windows');
    }

    return {
      routeDate: effectiveRouteDateStr,
      departureTime,
      plans,
      unassignedOrders,
    };
  }

  async createRoute(
    dispatcherId,
    {
      vehicleId,
      driverId,
      routeDate,
      departureTime = '09:00',
      preserveOrder = false,
      orderIds,
      warehouseCoords = DEFAULT_WAREHOUSE_COORDS,
    },
    actor = null,
  ) {
    const { orders, effectiveRouteDateStr } = await resolveAndValidate(
      vehicleId,
      orderIds,
      routeDate,
    );

    const driver = await prisma.user.findUnique({ where: { id: driverId } });
    if (!driver || driver.role !== 'DRIVER') {
      throw ApiError.badRequest('Driver not found or user does not have the DRIVER role');
    }

    const { osrmResult, orderedOrders, schedule } = await planRouteWithTimeWindows(
      orders,
      warehouseCoords,
      effectiveRouteDateStr,
      departureTime,
      preserveOrder,
    );

    const geomObj = typeof osrmResult.geometry === 'string'
      ? JSON.parse(osrmResult.geometry)
      : osrmResult.geometry;

    const polylineGeometry = JSON.stringify({
      ...geomObj,
      steps: osrmResult.steps || [],
    });

    const routeDateTimestamp = new Date(`${effectiveRouteDateStr}T${departureTime}:00.000Z`);

    const route = await prisma.$transaction(async (tx) => {
      const created = await tx.route.create({
        data: {
          status: 'ACTIVE',
          totalDistanceKm: osrmResult.distanceKm,
          totalDurationMin: osrmResult.durationMin,
          polylineGeometry,
          vehicleId,
          driverId,
          dispatcherId,
          routeDate: routeDateTimestamp,
        },
      });

      await tx.routePoint.createMany({
        data: orderedOrders.map((order, index) => ({
          routeId: created.id,
          orderId: order.id,
          stopSequence: index + 1,
          estimatedArrival: schedule[index]?.estimatedArrival || null,
        })),
      });

      await tx.vehicle.update({
        where: { id: vehicleId },
        data: { status: 'IN_TRANSIT' },
      });

      await tx.order.updateMany({
        where: { id: { in: orderIds } },
        data: { status: 'ASSIGNED' },
      });

      return created;
    });

    const createdRoute = await prisma.route.findUnique({
      where: { id: route.id },
      include: ROUTE_INCLUDE,
    });

    const enrichedRoute = attachSteps(createdRoute);

    socketService.emitToDriver(driverId, 'route:assigned', enrichedRoute);
    socketService.emitToDispatchers('route:created', enrichedRoute);

    await auditService.log({
      actor: actor || { id: dispatcherId },
      action: 'ROUTE_CREATED',
      entityType: 'ROUTE',
      entityId: enrichedRoute.id,
      details: {
        vehicleId,
        driverId,
        stopsCount: orderedOrders.length,
        totalDistanceKm: enrichedRoute.totalDistanceKm,
      },
    });

    return enrichedRoute;
  }

  async updateRoute(
    routeId,
    { vehicleId, driverId, orderIds, warehouseCoords = DEFAULT_WAREHOUSE_COORDS },
    actor = null,
  ) {
    const existingRoute = await prisma.route.findUnique({
      where: { id: routeId },
      include: ROUTE_INCLUDE,
    });

    if (!existingRoute) {
      throw ApiError.notFound('Route not found');
    }

    if (existingRoute.status === 'COMPLETED') {
      throw ApiError.badRequest('Completed route cannot be modified');
    }

    const targetVehicleId = vehicleId || existingRoute.vehicleId;
    const targetDriverId = driverId || existingRoute.driverId;

    let targetVehicle = existingRoute.vehicle;
    if (targetVehicleId !== existingRoute.vehicleId) {
      targetVehicle = await prisma.vehicle.findUnique({ where: { id: targetVehicleId } });
      if (!targetVehicle) {
        throw ApiError.notFound('Vehicle not found');
      }
      if (targetVehicle.status !== 'AVAILABLE') {
        throw ApiError.badRequest('New vehicle is not available');
      }
    }

    if (targetDriverId !== existingRoute.driverId) {
      const driver = await prisma.user.findUnique({ where: { id: targetDriverId } });
      if (!driver || driver.role !== 'DRIVER') {
        throw ApiError.badRequest('Driver not found or user does not have the DRIVER role');
      }
    }

    const existingPoints = existingRoute.routePoints || [];
    const existingOrderIds = existingPoints.map((p) => p.orderId);
    const existingActualArrivals = new Map(
      existingPoints.map((p) => [p.orderId, p.actualArrival || null]),
    );
    const deliveredOrderIds = existingPoints
      .filter((p) => p.order?.status === 'DELIVERED')
      .map((p) => p.orderId);

    const effectiveRouteDateStr =
      toDateOnlyString(existingRoute.routeDate) || new Date().toISOString().slice(0, 10);
    const parsedDepartureTime = existingRoute.routeDate
      ? new Date(existingRoute.routeDate).toISOString().slice(11, 16)
      : '09:00';
    const departureTime = /^([01]\d|2[0-3]):[0-5]\d$/.test(parsedDepartureTime)
      ? parsedDepartureTime
      : '09:00';

    let finalOrders = existingPoints.map((p) => p.order).filter(Boolean);
    let addedOrderIds = [];
    let removedOrderIds = [];

    if (orderIds) {
      const missingDelivered = deliveredOrderIds.filter((id) => !orderIds.includes(id));
      if (missingDelivered.length > 0) {
        throw ApiError.badRequest('Already delivered orders cannot be removed from the route');
      }

      const requestedOrders = await prisma.order.findMany({
        where: { id: { in: orderIds } },
      });

      if (requestedOrders.length !== orderIds.length) {
        throw ApiError.badRequest('One or more orders were not found');
      }

      const requestedById = new Map(requestedOrders.map((o) => [o.id, o]));
      finalOrders = orderIds.map((id) => requestedById.get(id));

      addedOrderIds = orderIds.filter((id) => !existingOrderIds.includes(id));
      removedOrderIds = existingOrderIds.filter((id) => !orderIds.includes(id));

      for (const addedId of addedOrderIds) {
        const addedOrder = requestedById.get(addedId);
        if (!addedOrder || addedOrder.status !== 'PENDING') {
          throw ApiError.badRequest('Newly added orders must have PENDING status');
        }
        const addedDateStr = toDateOnlyString(addedOrder.deliveryDate);
        if (addedDateStr && addedDateStr !== effectiveRouteDateStr) {
          throw ApiError.badRequest(
            `Order for ${addedOrder.customerName} is scheduled for ${addedDateStr}, which does not match route date ${effectiveRouteDateStr}`,
          );
        }
      }
    }

    const totalWeight = finalOrders.reduce((sum, o) => sum + (o.weightKg || 0), 0);
    if (typeof targetVehicle?.capacityKg === 'number' && totalWeight > targetVehicle.capacityKg) {
      throw ApiError.badRequest(
        `Total route weight (${totalWeight.toFixed(2)} kg) exceeds vehicle capacity (${targetVehicle.capacityKg} kg)`,
      );
    }

    const totalVolume = finalOrders.reduce((sum, o) => sum + (o.volumeM3 || 0), 0);
    if (typeof targetVehicle?.volumeM3 === 'number' && totalVolume > targetVehicle.volumeM3) {
      throw ApiError.badRequest(
        `Total route volume (${totalVolume.toFixed(2)} m3) exceeds vehicle volume capacity (${targetVehicle.volumeM3} m3)`,
      );
    }

    const { osrmResult, orderedOrders, schedule } = await planRouteWithTimeWindows(
      finalOrders,
      warehouseCoords,
      effectiveRouteDateStr,
      departureTime,
      true,
      true,
    );

    const geomObj = typeof osrmResult.geometry === 'string'
      ? JSON.parse(osrmResult.geometry)
      : osrmResult.geometry;

    const polylineGeometry = JSON.stringify({
      ...geomObj,
      steps: osrmResult.steps || [],
    });

    await prisma.$transaction(async (tx) => {
      if (targetVehicleId !== existingRoute.vehicleId) {
        if (existingRoute.vehicleId) {
          const otherActiveRoute = await tx.route.findFirst({
            where: {
              vehicleId: existingRoute.vehicleId,
              status: 'ACTIVE',
              NOT: { id: routeId },
            },
          });

          if (!otherActiveRoute) {
            await tx.vehicle.update({
              where: { id: existingRoute.vehicleId },
              data: { status: 'AVAILABLE' },
            });
          }
        }

        await tx.vehicle.update({
          where: { id: targetVehicleId },
          data: { status: 'IN_TRANSIT' },
        });
      }

      if (removedOrderIds.length > 0) {
        await tx.order.updateMany({
          where: { id: { in: removedOrderIds } },
          data: { status: 'PENDING' },
        });
      }

      if (addedOrderIds.length > 0) {
        await tx.order.updateMany({
          where: { id: { in: addedOrderIds } },
          data: { status: 'ASSIGNED' },
        });
      }

      await tx.routePoint.deleteMany({
        where: { routeId },
      });

      await tx.routePoint.createMany({
        data: orderedOrders.map((order, index) => ({
          routeId,
          orderId: order.id,
          stopSequence: index + 1,
          estimatedArrival: schedule[index]?.estimatedArrival || null,
          actualArrival: existingActualArrivals.get(order.id) || null,
        })),
      });

      await tx.route.update({
        where: { id: routeId },
        data: {
          vehicleId: targetVehicleId,
          driverId: targetDriverId,
          totalDistanceKm: osrmResult.distanceKm,
          totalDurationMin: osrmResult.durationMin,
          polylineGeometry,
        },
      });
    });

    const updatedRoute = await prisma.route.findUnique({
      where: { id: routeId },
      include: ROUTE_INCLUDE,
    });

    const enrichedRoute = attachSteps(updatedRoute);

    if (targetDriverId !== existingRoute.driverId) {
      socketService.emitToDriver(existingRoute.driverId, 'route:cancelled', { routeId });
      socketService.emitToDriver(targetDriverId, 'route:assigned', enrichedRoute);
    } else {
      socketService.emitToDriver(targetDriverId, 'route:assigned', enrichedRoute);
    }

    socketService.emitToDispatchers('route:updated', enrichedRoute);

    await auditService.log({
      actor,
      action: 'ROUTE_UPDATED',
      entityType: 'ROUTE',
      entityId: enrichedRoute.id,
      details: {
        vehicleId: targetVehicleId,
        driverId: targetDriverId,
        stopsCount: orderedOrders.length,
        totalDistanceKm: enrichedRoute.totalDistanceKm,
      },
    });

    return enrichedRoute;
  }

  async getMyActiveRoute(driverId) {
    const route = await prisma.route.findFirst({
      where: { driverId, status: 'ACTIVE' },
      include: ROUTE_INCLUDE,
    });

    if (!route) {
      throw ApiError.notFound('No active route found for this driver');
    }

    return attachSteps(route);
  }

  async getRoutes({ status } = {}) {
    const where = status ? { status } : {};

    const routes = await prisma.route.findMany({
      where,
      include: ROUTE_INCLUDE,
      orderBy: { createdAt: 'desc' },
    });

    return routes.map(attachSteps);
  }

  async updatePointStatus(driverId, routeId, pointId, status, actor = null) {
    const route = await prisma.route.findUnique({
      where: { id: routeId },
      include: {
        driver: { select: { id: true, fullName: true, phone: true } },
        routePoints: {
          include: { order: true },
        },
      },
    });

    if (!route) {
      throw ApiError.notFound('Route not found');
    }

    if (route.driverId !== driverId) {
      throw ApiError.forbidden('This route does not belong to you');
    }

    const point = route.routePoints.find((p) => p.id === pointId);
    if (!point) {
      throw ApiError.notFound('Route point not found');
    }

    let routeCompleted = false;
    const deliveryTimestamp = status === 'DELIVERED' ? new Date() : null;

    await prisma.$transaction(async (tx) => {
      await tx.routePoint.update({
        where: { id: pointId },
        data: {
          actualArrival: deliveryTimestamp,
        },
      });

      await tx.order.update({
        where: { id: point.orderId },
        data: { status },
      });

      if (status === 'DELIVERED' || status === 'CANCELLED') {
        const updatedPoints = await tx.routePoint.findMany({
          where: { routeId },
          include: { order: true },
        });

        const allFinished = updatedPoints.every((p) => {
          const pointStatus = p.id === pointId ? status : p.order.status;
          return pointStatus === 'DELIVERED' || pointStatus === 'CANCELLED';
        });

        if (allFinished) {
          routeCompleted = true;

          await tx.route.update({
            where: { id: routeId },
            data: { status: 'COMPLETED' },
          });

          await tx.vehicle.update({
            where: { id: route.vehicleId },
            data: { status: 'AVAILABLE' },
          });
        }
      }
    });

    let deliveryNotification = null;

    if (status === 'DELIVERED' && point.order.customerEmail) {
      try {
        const mailResult = await mailService.sendDeliveryConfirmationEmail(
          point.order.customerEmail,
          {
            customerName: point.order.customerName,
            deliveryAddress: point.order.deliveryAddress,
            actualArrival: deliveryTimestamp,
            courierName: route.driver?.fullName || 'Courier Driver',
          },
        );
        deliveryNotification = {
          sent: true,
          recipient: point.order.customerEmail,
          customerName: point.order.customerName,
          previewUrl: mailResult?.previewUrl || null,
        };
      } catch {
        deliveryNotification = {
          sent: false,
          recipient: point.order.customerEmail,
          customerName: point.order.customerName,
          previewUrl: null,
        };
      }
    }

    const actualArrival = deliveryTimestamp ? deliveryTimestamp.toISOString() : null;
    const isCompleted = routeCompleted;

    socketService.emitToDispatchers('order:status_changed', {
      routeId,
      pointId,
      status,
      actualArrival,
      isCompleted,
      routeStatus: routeCompleted ? 'COMPLETED' : route.status,
      deliveryNotification,
    });

    await auditService.log({
      actor: actor || { id: driverId },
      action: 'ROUTE_POINT_STATUS_UPDATED',
      entityType: 'ROUTE',
      entityId: routeId,
      details: {
        pointId,
        orderId: point.orderId,
        status,
        routeCompleted,
      },
    });

    const updated = await prisma.route.findUnique({
      where: { id: routeId },
      include: ROUTE_INCLUDE,
    });

    return {
      ...attachSteps(updated),
      deliveryNotification,
    };
  }

  async reassignRouteVehicle(routeId, newVehicleId, actor = null) {
    const route = await prisma.route.findUnique({
      where: { id: routeId },
      include: {
        routePoints: {
          include: { order: true },
        },
      },
    });

    if (!route) {
      throw ApiError.notFound('Route not found');
    }

    if (route.vehicleId === newVehicleId) {
      const existing = await prisma.route.findUnique({
        where: { id: routeId },
        include: ROUTE_INCLUDE,
      });
      return attachSteps(existing);
    }

    const newVehicle = await prisma.vehicle.findUnique({
      where: { id: newVehicleId },
    });

    if (!newVehicle) {
      throw ApiError.notFound('Vehicle not found');
    }

    if (newVehicle.status !== 'AVAILABLE') {
      throw ApiError.badRequest('New vehicle is not available');
    }

    const routeOrders = (route.routePoints || []).map((p) => p.order).filter(Boolean);
    if (routeOrders.length > 0) {
      const totalWeight = routeOrders.reduce((sum, o) => sum + (o.weightKg || 0), 0);
      if (typeof newVehicle.capacityKg === 'number' && totalWeight > newVehicle.capacityKg) {
        throw ApiError.badRequest(
          `Total route weight (${totalWeight.toFixed(2)} kg) exceeds new vehicle capacity (${newVehicle.capacityKg} kg)`,
        );
      }

      const totalVolume = routeOrders.reduce((sum, o) => sum + (o.volumeM3 || 0), 0);
      if (typeof newVehicle.volumeM3 === 'number' && totalVolume > newVehicle.volumeM3) {
        throw ApiError.badRequest(
          `Total route volume (${totalVolume.toFixed(2)} m3) exceeds new vehicle volume capacity (${newVehicle.volumeM3} m3)`,
        );
      }
    }

    await prisma.$transaction(async (tx) => {
      if (route.vehicleId) {
        await tx.vehicle.update({
          where: { id: route.vehicleId },
          data: { status: 'AVAILABLE' },
        });
      }

      await tx.vehicle.update({
        where: { id: newVehicleId },
        data: { status: 'IN_TRANSIT' },
      });

      await tx.route.update({
        where: { id: routeId },
        data: { vehicleId: newVehicleId },
      });
    });

    const updatedRoute = await prisma.route.findUnique({
      where: { id: routeId },
      include: ROUTE_INCLUDE,
    });

    const enrichedRoute = attachSteps(updatedRoute);

    socketService.emitToDriver(enrichedRoute.driverId, 'route:vehicle_updated', enrichedRoute);
    socketService.emitToDispatchers('route:updated', enrichedRoute);

    await auditService.log({
      actor,
      action: 'ROUTE_VEHICLE_REASSIGNED',
      entityType: 'ROUTE',
      entityId: routeId,
      details: {
        previousVehicleId: route.vehicleId,
        newVehicleId,
      },
    });

    return enrichedRoute;
  }

  async cancelRoute(routeId, actor = null) {
    const route = await prisma.route.findUnique({
      where: { id: routeId },
      include: {
        routePoints: {
          include: { order: true },
        },
      },
    });

    if (!route) {
      throw ApiError.notFound('Route not found');
    }

    const nonDeliveredPoints = route.routePoints.filter(
      (p) => p.order?.status !== 'DELIVERED',
    );
    const hasDeliveredPoints = route.routePoints.some(
      (p) => p.order?.status === 'DELIVERED',
    );
    const nonDeliveredOrderIds = nonDeliveredPoints.map((p) => p.orderId);
    const nonDeliveredPointIds = nonDeliveredPoints.map((p) => p.id);

    if (route.status === 'COMPLETED' && nonDeliveredPoints.length === 0) {
      throw ApiError.badRequest('Completed route with all orders delivered cannot be reset');
    }

    await prisma.$transaction(async (tx) => {
      if (nonDeliveredOrderIds.length > 0) {
        await tx.order.updateMany({
          where: { id: { in: nonDeliveredOrderIds } },
          data: { status: 'PENDING' },
        });
      }

      if (route.vehicleId) {
        const otherActiveRoute = await tx.route.findFirst({
          where: {
            vehicleId: route.vehicleId,
            status: 'ACTIVE',
            NOT: { id: routeId },
          },
        });

        if (!otherActiveRoute) {
          await tx.vehicle.update({
            where: { id: route.vehicleId },
            data: { status: 'AVAILABLE' },
          });
        }
      }

      if (hasDeliveredPoints) {
        if (nonDeliveredPointIds.length > 0) {
          await tx.routePoint.deleteMany({
            where: { id: { in: nonDeliveredPointIds } },
          });
        }

        await tx.route.update({
          where: { id: routeId },
          data: { status: 'COMPLETED' },
        });
      } else {
        await tx.route.delete({
          where: { id: routeId },
        });
      }
    });

    socketService.emitToDriver(route.driverId, 'route:cancelled', { routeId });
    socketService.emitToDispatchers('route:cancelled', { routeId });

    await auditService.log({
      actor,
      action: 'ROUTE_CANCELLED',
      entityType: 'ROUTE',
      entityId: routeId,
      details: {
        vehicleId: route.vehicleId,
        removed: !hasDeliveredPoints,
        resetOrdersCount: nonDeliveredOrderIds.length,
      },
    });

    return {
      routeId,
      removed: !hasDeliveredPoints,
      resetOrderIds: nonDeliveredOrderIds,
      vehicleId: route.vehicleId,
    };
  }
}

export const routesService = new RoutesService();
