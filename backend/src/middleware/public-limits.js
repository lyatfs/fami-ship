import { rateLimit } from 'express-rate-limit';
import { createHash } from 'node:crypto';
import { AppError } from '../lib/errors.js';

// Check IP before allocating a counter for an account or a tracking code.
// Do not retain raw submitted values in the rate-limit store.
export function publicLimits(field, ipLimit, identifierLimit) {
  const common = {
    windowMs: 60_000, standardHeaders: 'draft-7', legacyHeaders: false,
    skipSuccessfulRequests: true,
    handler: (_req, _res, next) => next(new AppError(429, 'Quá nhiều lần thử. Vui lòng chờ một phút rồi thử lại.')),
  };
  return [
    rateLimit({ ...common, limit: ipLimit }),
    rateLimit({ ...common, limit: identifierLimit, keyGenerator(req) {
      const id = String(req.body?.[field] ?? '').trim().normalize('NFC').toUpperCase();
      return createHash('sha256').update(id).digest('hex');
    }}),
  ];
}
