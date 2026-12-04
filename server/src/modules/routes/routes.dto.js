import { z } from 'zod';

const warehouseCoordDefaults = {
  latitude: 53.8961,
  longitude: 27.5503,
};

const uniqueOrderIdsSchema = z
  .array(z.string().uuid('Invalid order ID format'))
  .min(1, 'At least one order is required')
  .refine((ids) => new Set(ids).size === ids.length, 'Duplicate order IDs are not allowed');

const routeDateSchema = z
  .string()
  .trim()
  .refine((val) => !isNaN(Date.parse(val)), 'Invalid route date format')
  .optional();

const departureTimeSchema = z
  .string()
  .trim()
  .regex(/^([01]\d|2[0-3]):[0-5]\d$/, 'Departure time must be in HH:MM format')
  .default('09:00');

const warehouseCoordsSchema = z
  .object({
    latitude: z.number().min(-90).max(90),
    longitude: z.number().min(-180).max(180),
  })
  .default(warehouseCoordDefaults);

export const calculateRouteSchema = z.object({
  vehicleId: z.string().uuid('Invalid vehicle ID format'),
  orderIds: uniqueOrderIdsSchema,
  routeDate: routeDateSchema,
  departureTime: departureTimeSchema,
  preserveOrder: z.boolean().default(false),
  warehouseCoords: warehouseCoordsSchema,
});

export const createRouteSchema = z.object({
  vehicleId: z.string().uuid('Invalid vehicle ID format'),
  driverId: z.string().uuid('Invalid driver ID format'),
  routeDate: routeDateSchema,
  departureTime: departureTimeSchema,
  preserveOrder: z.boolean().default(false),
  orderIds: uniqueOrderIdsSchema,
  warehouseCoords: warehouseCoordsSchema,
});

export const updateRouteSchema = z.object({
  vehicleId: z.string().uuid('Invalid vehicle ID format').optional(),
  driverId: z.string().uuid('Invalid driver ID format').optional(),
  orderIds: uniqueOrderIdsSchema.optional(),
  warehouseCoords: warehouseCoordsSchema.optional(),
});

export const autoAllocateSchema = z.object({
  vehicleId: z.string().uuid('Invalid vehicle ID format'),
  routeDate: routeDateSchema,
  departureTime: departureTimeSchema,
  warehouseCoords: warehouseCoordsSchema,
});

export const autoDistributeSchema = z.object({
  routeDate: routeDateSchema,
  departureTime: departureTimeSchema,
  warehouseCoords: warehouseCoordsSchema,
});

export const updatePointStatusSchema = z.object({
  status: z.enum(['PENDING', 'IN_TRANSIT', 'DELIVERED', 'CANCELLED']),
});

export const queryRouteSchema = z.object({
  status: z.enum(['DRAFT', 'ACTIVE', 'COMPLETED']).optional(),
});

export const reassignRouteVehicleSchema = z.object({
  vehicleId: z.string().uuid('Invalid vehicle ID format'),
});
