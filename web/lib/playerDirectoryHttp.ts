// What every /api/players route answers with: the same CORS, cache and noindex headers on every status, the per-IP
// limit, and the one "not found" an unlisted name and an unknown name share. Relative imports only, so a test can run it.
import { createLimiter } from './rateLimit';
import { clientIp } from './shareGuard';
import { API_HEADERS, NOT_FOUND_BODY } from './playerDirectory';

export const PER_MIN = 60;
const limiter = createLimiter(PER_MIN, 60_000);

export function jsonResponse(body: unknown, status = 200, extra: Record<string, string> = {}): Response {
  return new Response(JSON.stringify(body), { status, headers: { 'Content-Type': 'application/json; charset=utf-8', ...API_HEADERS, ...extra } });
}

/** An unlisted name and an unknown name are this one response, byte for byte. */
export const notFound = (): Response => jsonResponse(NOT_FOUND_BODY, 404);

/** The preflight a browser sends before a cross-origin call. */
export function preflight(): Response {
  return new Response(null, { status: 204, headers: { ...API_HEADERS, 'Access-Control-Max-Age': '86400' } });
}

/** A 429 (with Retry-After and the CORS header, so a browser bot can read it) when this IP is over its minute, else null. */
export function guard(req: Request): Response | null {
  const r = limiter.hit(clientIp(req.headers));
  if (r.ok) return null;
  return jsonResponse({ error: 'too many requests' }, 429, { 'Retry-After': String(r.retryAfter), 'Cache-Control': 'no-store' });
}
