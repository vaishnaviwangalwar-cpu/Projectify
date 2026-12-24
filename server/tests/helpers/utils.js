// Poll until `fn` returns a truthy value (for fire-and-forget side effects
// like notifications that are written after the HTTP response is sent).
export async function waitFor(fn, { timeout = 3000, interval = 25 } = {}) {
  const start = Date.now();
  for (;;) {
    const value = await fn();
    if (value) return value;
    if (Date.now() - start > timeout) throw new Error('waitFor timed out');
    await new Promise((r) => setTimeout(r, interval));
  }
}
