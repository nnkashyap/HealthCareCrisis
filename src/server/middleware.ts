import type { NextFunction, Request, Response } from 'express';
import { TokenBucketRateLimiter } from '../services/security.ts';

export const assistantRateLimiter = new TokenBucketRateLimiter(12, 0.5);
export const simulationRateLimiter = new TokenBucketRateLimiter(25, 1.0);
export const mutationRateLimiter = new TokenBucketRateLimiter(40, 1.5);

/**
 * Extracts a normalized client identifier for per-caller rate limiting.
 */
export function getClientKey(req: Request): string {
  const forwarded = req.headers['x-forwarded-for'];
  const raw = Array.isArray(forwarded) ? forwarded[0] : forwarded;
  return (raw?.split(',')[0]?.trim() || req.ip || 'local-client').slice(0, 64);
}

/**
 * Applies strict HTTP security headers (HSTS, CSP without unsafe-inline scripts in production,
 * MIME sniffing protection, COOP, DNS prefetch restriction, and strict Permissions-Policy).
 */
export function securityHeadersMiddleware(req: Request, res: Response, next: NextFunction): void {
  const isProd = process.env.NODE_ENV !== 'development';

  res.setHeader('X-Content-Type-Options', 'nosniff');
  res.setHeader('Referrer-Policy', 'strict-origin-when-cross-origin');
  res.setHeader('Permissions-Policy', 'camera=(), microphone=(), geolocation=(), payment=()');
  res.setHeader('X-DNS-Prefetch-Control', 'off');
  res.setHeader('Cross-Origin-Opener-Policy', 'same-origin-allow-popups');
  res.setHeader('Strict-Transport-Security', 'max-age=31536000; includeSubDomains');

  res.setHeader(
    'Content-Security-Policy',
    [
      "default-src 'self'",
      isProd ? "script-src 'self'" : "script-src 'self' 'unsafe-inline'",
      "style-src 'self' 'unsafe-inline' https://fonts.googleapis.com",
      "font-src 'self' https://fonts.gstatic.com data:",
      "img-src 'self' data: blob:",
      isProd ? "connect-src 'self'" : "connect-src 'self' ws: wss:",
      "object-src 'none'",
      "base-uri 'self'",
      "form-action 'self'",
    ].join('; ')
  );

  if (req.path.startsWith('/api/')) {
    res.setHeader('Cache-Control', 'no-store, max-age=0');
  }

  next();
}

/**
 * Enforces `application/json` Content-Type on API POST requests to prevent CSRF form posts.
 */
export function requireJsonContentType(req: Request, res: Response, next: NextFunction): void {
  if (req.method === 'POST' && req.path.startsWith('/api/')) {
    const contentType = req.headers['content-type'] ?? '';
    if (!contentType.toLowerCase().includes('application/json')) {
      res.status(415).json({
        error: 'Unsupported Media Type: API POST requests must use application/json.',
      });
      return;
    }
  }
  next();
}

/**
 * Creates a reusable rate-limiting middleware backed by a TokenBucketRateLimiter.
 */
export function createRateLimitMiddleware(limiter: TokenBucketRateLimiter, errorMessage: string) {
  return (req: Request, res: Response, next: NextFunction): void => {
    const check = limiter.consume(getClientKey(req));
    res.setHeader('X-RateLimit-Remaining', String(check.remaining));
    if (!check.allowed) {
      res.setHeader('Retry-After', String(check.retryAfterSeconds));
      res.status(429).json({
        error: errorMessage,
        retryAfterSeconds: check.retryAfterSeconds,
      });
      return;
    }
    next();
  };
}

/**
 * Safe error handler that catches malformed JSON and unexpected errors without leaking stack traces.
 */
export function safeErrorHandler(
  err: unknown,
  _req: Request,
  res: Response,
  _next: NextFunction
): void {
  if (err instanceof SyntaxError && 'body' in err) {
    res.status(400).json({ error: 'Malformed JSON request body.' });
    return;
  }
  res.status(500).json({ error: 'Internal server error.' });
}
