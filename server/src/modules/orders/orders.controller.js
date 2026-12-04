import { ordersService } from './orders.service.js';
import { geocodingService } from '../../services/geocoding.service.js';
import { ApiResponse } from '../../common/responses/apiResponse.js';

export class OrdersController {
  async getOrders(req, res, next) {
    try {
      const result = await ordersService.getOrders(req.query);
      return ApiResponse.ok(res, result);
    } catch (error) {
      next(error);
    }
  }

  async geocode(req, res, next) {
    try {
      const result = await geocodingService.geocodeAddress(req.query.address);
      return ApiResponse.ok(res, result, 'Address geocoded successfully');
    } catch (error) {
      next(error);
    }
  }

  async reverseGeocode(req, res, next) {
    try {
      const address = await geocodingService.reverseGeocode(req.query.lat, req.query.lng);
      return ApiResponse.ok(res, { address }, 'Coordinates resolved to address');
    } catch (error) {
      next(error);
    }
  }

  async getOrderById(req, res, next) {
    try {
      const order = await ordersService.getOrderById(req.params.id);
      return ApiResponse.ok(res, order);
    } catch (error) {
      next(error);
    }
  }

  async createOrder(req, res, next) {
    try {
      const order = await ordersService.createOrder(req.body, req.user);
      return ApiResponse.created(res, order, 'Order created successfully');
    } catch (error) {
      next(error);
    }
  }

  async updateOrder(req, res, next) {
    try {
      const order = await ordersService.updateOrder(req.params.id, req.body, req.user);
      return ApiResponse.ok(res, order, 'Order updated successfully');
    } catch (error) {
      next(error);
    }
  }

  async deleteOrder(req, res, next) {
    try {
      await ordersService.deleteOrder(req.params.id, req.user);
      return ApiResponse.noContent(res);
    } catch (error) {
      next(error);
    }
  }
}

export const ordersController = new OrdersController();
