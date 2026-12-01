import { z } from 'zod';

const brandSchema = z
  .string()
  .trim()
  .min(2, 'Brand must be at least 2 characters long')
  .max(100, 'Brand must not exceed 100 characters')
  .refine((val) => /\p{L}/u.test(val), 'Brand must contain at least one letter');

const licensePlateSchema = z
  .string()
  .trim()
  .min(3, 'License plate must be at least 3 characters long')
  .max(20, 'License plate must not exceed 20 characters')
  .regex(
    /^[A-Za-zА-Яа-яЁё0-9\-\s]{3,20}$/,
    'License plate may contain only letters, digits, spaces, and dashes'
  )
  .refine(
    (val) => /[A-Za-zА-Яа-яЁё]/.test(val) && /\d/.test(val),
    'License plate must contain both letters and digits'
  );

export const createVehicleSchema = z.object({
  brand: brandSchema,
  licensePlate: licensePlateSchema,
  capacityKg: z.number().finite().positive('Capacity must be greater than 0'),
  volumeM3: z.number().finite().positive('Volume must be greater than 0'),
  status: z.enum(['AVAILABLE', 'IN_TRANSIT', 'MAINTENANCE']).default('AVAILABLE'),
  currentDriverId: z.string().uuid('Invalid driver ID format').optional().nullable(),
});

export const updateVehicleSchema = z.object({
  brand: brandSchema.optional(),
  licensePlate: licensePlateSchema.optional(),
  capacityKg: z.number().finite().positive('Capacity must be greater than 0').optional(),
  volumeM3: z.number().finite().positive('Volume must be greater than 0').optional(),
  status: z.enum(['AVAILABLE', 'IN_TRANSIT', 'MAINTENANCE']).optional(),
  currentDriverId: z.string().uuid('Invalid driver ID format').optional().nullable(),
});

export const queryVehicleSchema = z.object({
  status: z.enum(['AVAILABLE', 'IN_TRANSIT', 'MAINTENANCE']).optional(),
  search: z.string().optional(),
});
