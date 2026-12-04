import { z } from 'zod';

export const queryAuditSchema = z.object({
  page: z.coerce.number().int().positive().default(1),
  limit: z.coerce.number().int().positive().max(100).default(15),
  entityType: z.enum(['USER', 'ORDER', 'VEHICLE', 'ROUTE']).optional(),
  action: z.string().trim().optional(),
  search: z.string().optional(),
});
