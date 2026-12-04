import { prisma } from '../../config/prisma.js';
import { ApiError } from '../../common/errors/apiError.js';
import { geocodingService } from '../../services/geocoding.service.js';
import { auditService } from '../audit/audit.service.js';

function normalizeDateOnly(dateValue) {
  if (!dateValue) return null;
  const dateStr = String(dateValue).trim().slice(0, 10);
  return new Date(`${dateStr}T00:00:00.000Z`);
}

export class OrdersService {
  async getOrders({ page, limit, status, deliveryDate, search, sortBy, order }) {
    const skip = (page - 1) * limit;

    const where = {};

    if (status) {
      where.status = status;
    }

    if (deliveryDate) {
      const start = normalizeDateOnly(deliveryDate);
      const end = new Date(start.getTime() + 24 * 60 * 60 * 1000);
      where.deliveryDate = { gte: start, lt: end };
    }

    if (search) {
      where.OR = [
        { customerName: { contains: search, mode: 'insensitive' } },
        { deliveryAddress: { contains: search, mode: 'insensitive' } },
        { customerEmail: { contains: search, mode: 'insensitive' } },
      ];
    }

    const [orders, total] = await Promise.all([
      prisma.order.findMany({
        where,
        skip,
        take: limit,
        orderBy: { [sortBy]: order },
      }),
      prisma.order.count({ where }),
    ]);

    return {
      data: orders,
      meta: {
        total,
        page,
        limit,
        totalPages: Math.ceil(total / limit),
      },
    };
  }

  async getOrderById(id) {
    const order = await prisma.order.findUnique({
      where: { id },
      include: { routePoint: true },
    });

    if (!order) {
      throw ApiError.notFound('Order not found');
    }

    return order;
  }

  async createOrder(data, actor = null) {
    let deliveryAddress = data.deliveryAddress?.trim() || '';
    let latitude = data.latitude;
    let longitude = data.longitude;

    const hasCoords =
      latitude !== null &&
      latitude !== undefined &&
      longitude !== null &&
      longitude !== undefined;

    if (deliveryAddress && !hasCoords) {
      const geo = await geocodingService.geocodeAddress(deliveryAddress);
      latitude = geo.latitude;
      longitude = geo.longitude;
    } else if (!deliveryAddress && hasCoords) {
      deliveryAddress = await geocodingService.reverseGeocode(latitude, longitude);
    }

    const deliveryDate = data.deliveryDate
      ? normalizeDateOnly(data.deliveryDate)
      : normalizeDateOnly(new Date().toISOString());

    const customerEmail =
      data.customerEmail && data.customerEmail.trim() ? data.customerEmail.trim() : null;

    const createdOrder = await prisma.order.create({
      data: {
        customerName: data.customerName,
        customerPhone: data.customerPhone,
        customerEmail,
        deliveryAddress,
        latitude,
        longitude,
        weightKg: data.weightKg,
        volumeM3: data.volumeM3,
        deliveryDate,
        timeWindowStart: data.timeWindowStart || null,
        timeWindowEnd: data.timeWindowEnd || null,
        status: 'PENDING',
      },
    });

    await auditService.log({
      actor,
      action: 'ORDER_CREATED',
      entityType: 'ORDER',
      entityId: createdOrder.id,
      details: {
        customerName: createdOrder.customerName,
        deliveryAddress: createdOrder.deliveryAddress,
        weightKg: createdOrder.weightKg,
        volumeM3: createdOrder.volumeM3,
      },
    });

    return createdOrder;
  }

  async updateOrder(id, data, actor = null) {
    const order = await this.getOrderById(id);

    if (order.routePoint) {
      throw ApiError.badRequest('Cannot edit an order that is already assigned to a route');
    }

    const payload = { ...data };

    if (payload.customerEmail !== undefined) {
      payload.customerEmail =
        payload.customerEmail && payload.customerEmail.trim()
          ? payload.customerEmail.trim()
          : null;
    }

    if (payload.deliveryDate !== undefined) {
      payload.deliveryDate = payload.deliveryDate ? normalizeDateOnly(payload.deliveryDate) : null;
    }

    const normalizedNewAddress = payload.deliveryAddress?.trim();
    if (normalizedNewAddress !== undefined) {
      payload.deliveryAddress = normalizedNewAddress;
    }

    const addressChanged =
      Boolean(normalizedNewAddress) &&
      normalizedNewAddress !== (order.deliveryAddress || '').trim();
    const coordsProvided =
      payload.latitude !== undefined &&
      payload.latitude !== null &&
      payload.longitude !== undefined &&
      payload.longitude !== null;
    const coordsCleared = payload.latitude === null && payload.longitude === null;

    if (
      (coordsCleared && (normalizedNewAddress || order.deliveryAddress)) ||
      (addressChanged && !coordsProvided)
    ) {
      const targetAddress = normalizedNewAddress || order.deliveryAddress;
      const geo = await geocodingService.geocodeAddress(targetAddress);
      payload.latitude = geo.latitude;
      payload.longitude = geo.longitude;
    }

    const updatedOrder = await prisma.order.update({
      where: { id },
      data: payload,
    });

    await auditService.log({
      actor,
      action: 'ORDER_UPDATED',
      entityType: 'ORDER',
      entityId: updatedOrder.id,
      details: {
        customerName: updatedOrder.customerName,
        deliveryAddress: updatedOrder.deliveryAddress,
        status: updatedOrder.status,
      },
    });

    return updatedOrder;
  }

  async deleteOrder(id, actor = null) {
    const order = await prisma.order.findUnique({
      where: { id },
      include: { routePoint: true },
    });

    if (!order) {
      throw ApiError.notFound('Order not found');
    }

    if (order.routePoint) {
      throw ApiError.badRequest('Cannot delete an order that is already assigned to a route');
    }

    const deleted = await prisma.order.delete({ where: { id } });

    await auditService.log({
      actor,
      action: 'ORDER_DELETED',
      entityType: 'ORDER',
      entityId: id,
      details: {
        customerName: order.customerName,
        deliveryAddress: order.deliveryAddress,
      },
    });

    return deleted;
  }
}

export const ordersService = new OrdersService();
