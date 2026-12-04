import { auditService } from './audit.service.js';
import { ApiResponse } from '../../common/responses/apiResponse.js';

export class AuditController {
  async getLogs(req, res, next) {
    try {
      const result = await auditService.getLogs(req.query);
      return ApiResponse.ok(res, result);
    } catch (error) {
      next(error);
    }
  }
}

export const auditController = new AuditController();
