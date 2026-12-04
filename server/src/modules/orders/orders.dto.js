import { z } from 'zod';

const phoneSchema = z
  .string()
  .trim()
  .regex(
    /^\+?[\d\s\-()]{7,20}$/,
    'Phone number must be 7-20 characters and contain only digits, spaces, +, -, or parentheses'
  )
  .refine(
    (val) => {
      const digitsCount = val.replace(/\D/g, '').length;
      return digitsCount >= 7 && digitsCount <= 15;
    },
    'Phone number must contain between 7 and 15 digits'
  );

const customerNameSchema = z
  .string()
  .trim()
  .min(2, 'Customer name must be at least 2 characters long')
  .max(150, 'Customer name must not exceed 150 characters')
  .refine((val) => /\p{L}/u.test(val), 'Customer name must contain at least one letter');

const optionalEmailSchema = z
  .string()
  .trim()
  .refine(
    (val) => val === '' || /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(val),
    'Invalid customer email address'
  )
  .optional()
  .nullable();

const deliveryDateSchema = z
  .string()
  .trim()
  .regex(/^\d{4}-\d{2}-\d{2}(T.*)?$/, 'Delivery date must be in YYYY-MM-DD format')
  .refine((val) => !isNaN(Date.parse(val)), 'Invalid delivery date')
  .optional()
  .nullable();

const timeWindowSchema = z
  .string()
  .trim()
  .regex(/^([01]\d|2[0-3]):[0-5]\d$/, 'Time must be in HH:MM format')
  .optional()
  .nullable();

export const createOrderSchema = z
  .object({
    customerName: customerNameSchema,
    customerPhone: phoneSchema,
    customerEmail: optionalEmailSchema,
    deliveryAddress: z
      .string()
      .trim()
      .refine((val) => !val || val.length >= 3, 'Delivery address must be at least 3 characters long')
      .optional()
      .nullable(),
    latitude: z
      .number()
      .min(-90, 'Latitude must be between -90 and 90')
      .max(90, 'Latitude must be between -90 and 90')
      .optional()
      .nullable(),
    longitude: z
      .number()
      .min(-180, 'Longitude must be between -180 and 180')
      .max(180, 'Longitude must be between -180 and 180')
      .optional()
      .nullable(),
    weightKg: z.number().positive('Weight must be greater than 0'),
    volumeM3: z.number().positive('Volume must be greater than 0'),
    deliveryDate: deliveryDateSchema,
    timeWindowStart: timeWindowSchema,
    timeWindowEnd: timeWindowSchema,
  })
  .refine(
    (data) => {
      const hasAddress = Boolean(data.deliveryAddress && data.deliveryAddress.length >= 3);
      const hasCoords =
        data.latitude !== null &&
        data.latitude !== undefined &&
        data.longitude !== null &&
        data.longitude !== undefined;
      return hasAddress || hasCoords;
    },
    {
      message: 'Either delivery address or coordinates must be provided',
      path: ['deliveryAddress'],
    }
  )
  .refine(
    (data) => {
      const hasLat = data.latitude !== null && data.latitude !== undefined;
      const hasLng = data.longitude !== null && data.longitude !== undefined;
      return hasLat === hasLng;
    },
    {
      message: 'Both latitude and longitude must be provided together',
      path: ['latitude'],
    }
  )
  .refine(
    (data) => {
      if (data.timeWindowStart && data.timeWindowEnd) {
        return data.timeWindowStart <= data.timeWindowEnd;
      }
      return true;
    },
    {
      message: 'Time window start must be earlier than or equal to end',
      path: ['timeWindowEnd'],
    }
  );

export const updateOrderSchema = z
  .object({
    customerName: customerNameSchema.optional(),
    customerPhone: phoneSchema.optional(),
    customerEmail: optionalEmailSchema,
    deliveryAddress: z
      .string()
      .trim()
      .min(3, 'Delivery address must be at least 3 characters long')
      .optional(),
    latitude: z.number().min(-90).max(90).optional().nullable(),
    longitude: z.number().min(-180).max(180).optional().nullable(),
    weightKg: z.number().positive('Weight must be greater than 0').optional(),
    volumeM3: z.number().positive('Volume must be greater than 0').optional(),
    deliveryDate: deliveryDateSchema,
    timeWindowStart: timeWindowSchema,
    timeWindowEnd: timeWindowSchema,
    status: z.enum(['PENDING', 'ASSIGNED', 'IN_TRANSIT', 'DELIVERED', 'CANCELLED']).optional(),
  })
  .refine(
    (data) => {
      const hasLat = data.latitude !== null && data.latitude !== undefined;
      const hasLng = data.longitude !== null && data.longitude !== undefined;
      return hasLat === hasLng;
    },
    {
      message: 'Both latitude and longitude must be provided together',
      path: ['latitude'],
    }
  )
  .refine(
    (data) => {
      if (data.timeWindowStart && data.timeWindowEnd) {
        return data.timeWindowStart <= data.timeWindowEnd;
      }
      return true;
    },
    {
      message: 'Time window start must be earlier than or equal to end',
      path: ['timeWindowEnd'],
    }
  );

export const queryOrderSchema = z.object({
  page: z.coerce.number().int().positive().default(1),
  limit: z.coerce.number().int().positive().max(500).default(100),
  status: z.enum(['PENDING', 'ASSIGNED', 'IN_TRANSIT', 'DELIVERED', 'CANCELLED']).optional(),
  deliveryDate: z
    .string()
    .trim()
    .regex(/^\d{4}-\d{2}-\d{2}$/, 'Delivery date must be in YYYY-MM-DD format')
    .optional(),
  search: z.string().optional(),
  sortBy: z
    .enum(['createdAt', 'customerName', 'status', 'weightKg', 'volumeM3', 'deliveryDate', 'timeWindowStart'])
    .default('createdAt'),
  order: z.enum(['asc', 'desc']).default('desc'),
});

export const geocodeQuerySchema = z.object({
  address: z.string().trim().min(3, 'Address query must be at least 3 characters'),
});

export const reverseGeocodeQuerySchema = z.object({
  lat: z.coerce.number().min(-90).max(90),
  lng: z.coerce.number().min(-180).max(180),
});
