import { routesService } from './routes.service.js';
import { ApiResponse } from '../../common/responses/apiResponse.js';

export class RoutesController {
  async calculateRoute(req, res, next) {
    try {
      const preview = await routesService.calculateRoute(req.body);
      return ApiResponse.ok(res, preview, 'Route calculated successfully');
    } catch (error) {
      next(error);
    }
  }

  async autoAllocate(req, res, next) {
    try {
      const preview = await routesService.autoAllocateRoute(req.body);
      return ApiResponse.ok(res, preview, 'Orders allocated and route calculated successfully');
    } catch (error) {
      next(error);
    }
  }

  async autoDistribute(req, res, next) {
    try {
      const distribution = await routesService.autoDistributeFleet(req.body);
      return ApiResponse.ok(res, distribution, 'Orders distributed across fleet successfully');
    } catch (error) {
      next(error);
    }
  }

  async createRoute(req, res, next) {
    try {
      const route = await routesService.createRoute(req.user.id, req.body, req.user);
      return ApiResponse.created(res, route, 'Route created successfully');
    } catch (error) {
      next(error);
    }
  }

  async updateRoute(req, res, next) {
    try {
      const route = await routesService.updateRoute(req.params.id, req.body, req.user);
      return ApiResponse.ok(res, route, 'Route updated successfully');
    } catch (error) {
      next(error);
    }
  }

  async getRoutes(req, res, next) {
    try {
      const routes = await routesService.getRoutes(req.query);
      return ApiResponse.ok(res, routes);
    } catch (error) {
      next(error);
    }
  }

  async getMyRoute(req, res, next) {
    try {
      const route = await routesService.getMyActiveRoute(req.user.id);
      return ApiResponse.ok(res, route);
    } catch (error) {
      next(error);
    }
  }

  async updatePointStatus(req, res, next) {
    try {
      const route = await routesService.updatePointStatus(
        req.user.id,
        req.params.id,
        req.params.pointId,
        req.body.status,
        req.user,
      );
      return ApiResponse.ok(res, route, 'Point status updated successfully');
    } catch (error) {
      next(error);
    }
  }

  async reassignRouteVehicle(req, res, next) {
    try {
      const route = await routesService.reassignRouteVehicle(
        req.params.id,
        req.body.vehicleId,
        req.user,
      );
      return ApiResponse.ok(res, route, 'Route vehicle reassigned successfully');
    } catch (error) {
      next(error);
    }
  }

  async cancelRoute(req, res, next) {
    try {
      const result = await routesService.cancelRoute(req.params.id, req.user);
      return ApiResponse.ok(res, result, 'Route cancelled and reset successfully');
    } catch (error) {
      next(error);
    }
  }
}

export const routesController = new RoutesController();
