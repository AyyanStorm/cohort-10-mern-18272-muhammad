import { once } from 'node:events';

import auditService from '../services/auditService.js';
import { asyncHandler } from '../utils/asyncHandler.js';

export const adminAuditController = {
  list: asyncHandler(async (req, res) => {
    const data = await auditService.list(req.user, req.validatedQuery ?? req.query);
    res.json({ success: true, data });
  }),

  exportCsv: asyncHandler(async (req, res) => {
    const stamp = new Date().toISOString().slice(0, 10);
    res.setHeader('Content-Type', 'text/csv; charset=utf-8');
    res.setHeader('Content-Disposition', `attachment; filename="audit-logs-${stamp}.csv"`);
    res.write('id,created_at,actor_id,actor_role,action,target_type,target_id,ip,user_agent,metadata\n');
    for await (const log of await auditService.exportRows(req.user, req.validatedQuery ?? req.query)) {
      const line = auditService.formatCsv([log]).split('\n')[1];
      if (!res.write(line ? `${line}\n` : '')) await once(res, 'drain');
    }
    res.end();
  }),
};

export default adminAuditController;
