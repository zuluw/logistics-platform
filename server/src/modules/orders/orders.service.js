import { prisma } from '../../config/prisma.js';
import { ApiError } from '../../common/errors/apiError.js';
import { geocodingService } from '../../services/geocoding.service.js';

export class OrdersService {
  async getOrders({ page, limit, status, search, sortBy, order }) {
    const skip = (page - 1) * limit;

    const where = {};

    if (status) {
      where.status = status;
    }

    if (search) {
      where.OR = [
        { customerName: { contains: search, mode: 'insensitive' } },
        { deliveryAddress: { contains: search, mode: 'insensitive' } },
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

  async createOrder(data) {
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

    return prisma.order.create({
      data: {
        customerName: data.customerName,
        customerPhone: data.customerPhone,
        deliveryAddress,
        latitude,
        longitude,
        weightKg: data.weightKg,
        volumeM3: data.volumeM3,
        timeWindowStart: data.timeWindowStart || null,
        timeWindowEnd: data.timeWindowEnd || null,
        status: 'PENDING',
      },
    });
  }

  async updateOrder(id, data) {
    const order = await this.getOrderById(id);

    if (order.routePoint) {
      throw ApiError.badRequest('Cannot edit an order that is already assigned to a route');
    }

    const payload = { ...data };

    const coordsCleared = payload.latitude === null && payload.longitude === null;
    if (coordsCleared && (payload.deliveryAddress || order.deliveryAddress)) {
      const targetAddress = payload.deliveryAddress || order.deliveryAddress;
      const geo = await geocodingService.geocodeAddress(targetAddress);
      payload.latitude = geo.latitude;
      payload.longitude = geo.longitude;
    }

    return prisma.order.update({
      where: { id },
      data: payload,
    });
  }

  async deleteOrder(id) {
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

    return prisma.order.delete({ where: { id } });
  }
}

export const ordersService = new OrdersService();
