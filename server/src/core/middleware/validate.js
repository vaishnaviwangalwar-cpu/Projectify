import { ValidationError } from '../errors/errorTypes.js';

// Express 5 exposes req.query as a getter that re-parses on every access, so
// mutating it is silently lost. Shadow it with a plain own property instead.
function setQuery(req, value) {
  Object.defineProperty(req, 'query', {
    value,
    writable: true,
    configurable: true,
    enumerable: true,
  });
}

/**
 * Validates { body, query, params } against a zod schema.
 *
 * IMPORTANT: on success the request's body/query/params are *replaced* with
 * the parsed output. Zod strips unknown keys, so clients can no longer smuggle
 * extra fields (e.g. `workspaceId`, `members`, `createdBy`) through to
 * `Object.assign(document, req.body)` — that was a mass-assignment hole.
 */
export function validate(schema) {
  return (req, res, next) => {
    const result = schema.safeParse({
      body: req.body ?? {},
      query: req.query,
      params: req.params,
    });

    if (!result.success) {
      const errors = result.error.issues.map((issue) => ({
        field: issue.path.slice(1).join('.'),
        message: issue.message,
      }));
      return next(new ValidationError('Validation failed', errors));
    }

    const { body, query, params } = result.data;

    if (body !== undefined) req.body = body;
    if (query !== undefined) setQuery(req, query);
    if (params !== undefined) Object.assign(req.params, params);

    next();
  };
}
