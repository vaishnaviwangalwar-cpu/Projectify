import hpp from 'hpp';

// ── HTTP parameter pollution ──────────────────────────────────────
export const hppConfig = hpp({
  whitelist: ['status', 'priority', 'assignees', 'labels'],
});

// ── NoSQL-operator injection ──────────────────────────────────────
// `express-mongo-sanitize` assigns to req.query, which is read-only in
// Express 5 (it throws), so it can't be used. This is an equivalent that
// strips keys starting with "$" or containing "." from body, query & params.
function isPlainObject(value) {
  return value !== null && typeof value === 'object' && !Array.isArray(value);
}

function isUnsafeKey(key) {
  return key.startsWith('$') || key.includes('.');
}

export function sanitizeValue(value) {
  if (Array.isArray(value)) return value.map(sanitizeValue);
  if (!isPlainObject(value)) return value;

  const clean = {};
  for (const [key, inner] of Object.entries(value)) {
    if (isUnsafeKey(key)) continue;
    clean[key] = sanitizeValue(inner);
  }
  return clean;
}

export function sanitizeInput(req, res, next) {
  if (req.body) req.body = sanitizeValue(req.body);
  if (req.params) req.params = sanitizeValue(req.params);

  Object.defineProperty(req, 'query', {
    value: sanitizeValue(req.query),
    writable: true,
    configurable: true,
    enumerable: true,
  });

  next();
}
