import { ForbiddenError } from '../errors/errorTypes.js';
import { env } from '../../config/env.js';

// Cookie-authenticated APIs are CSRF-able. Requiring a custom header on every
// state-changing request defeats that: browsers will not add it cross-origin
// without a CORS preflight, which our CORS policy rejects for foreign origins.
const CSRF_HEADER = 'x-requested-with';
const CSRF_VALUE = 'XMLHttpRequest';

const PROTECTED_METHODS = new Set(['POST', 'PUT', 'PATCH', 'DELETE']);

export function csrfProtection(req, res, next) {
  if (!PROTECTED_METHODS.has(req.method)) return next();

  // The test-suite sends the header too, but keep a switch for ad-hoc scripts.
  if (env.isTest && process.env.CSRF_IN_TESTS !== 'true') return next();

  if (req.headers[CSRF_HEADER] !== CSRF_VALUE) {
    throw new ForbiddenError(
      `Invalid request origin: send the header "X-Requested-With: ${CSRF_VALUE}"`,
    );
  }

  next();
}
