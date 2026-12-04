import { Router } from 'express';
import { auditController } from './audit.controller.js';
import { queryAuditSchema } from './audit.dto.js';
import { validateQuery } from '../../middlewares/validate.middleware.js';
import { authMiddleware, roleGuard } from '../../middlewares/auth.middleware.js';

const router = Router();

router.use(authMiddleware);
router.use(roleGuard('ADMIN'));

router.get('/', validateQuery(queryAuditSchema), auditController.getLogs);

export default router;
