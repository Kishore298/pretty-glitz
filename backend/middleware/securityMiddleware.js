const rateLimit = require('express-rate-limit');
const { normalizeCustomerMobile } = require('../utils/phoneHelper');

/**
 * Escapes special regular-expression metacharacters from untrusted search/category strings
 * to prevent ReDoS attacks in MongoDB $regex / RegExp filters.
 */
const escapeRegex = (str) => String(str || '').replace(/[.*+?^${}()|[\]\\]/g, '\\$&');

/**
 * Recursively strips MongoDB query-operator keys (`$...` or keys containing `.`)
 * from parsed request bodies/query objects without touching string values or Buffers.
 */
const stripMongoOperators = (value, seen = new WeakSet()) => {
  if (!value || typeof value !== 'object') return;
  if (Buffer.isBuffer(value) || value instanceof Date) return;
  if (seen.has(value)) return;
  seen.add(value);

  if (Array.isArray(value)) {
    for (const item of value) {
      stripMongoOperators(item, seen);
    }
    return;
  }

  for (const key of Object.keys(value)) {
    if (key === '__proto__' || key === 'constructor' || key === 'prototype' || key.startsWith('$') || key.includes('.')) {
      delete value[key];
      continue;
    }
    stripMongoOperators(value[key], seen);
  }
};

const clonePlain = (obj) => {
  if (!obj || typeof obj !== 'object') return obj;
  if (Array.isArray(obj)) return obj.map(clonePlain);
  const out = {};
  for (const k of Object.keys(obj)) {
    out[k] = clonePlain(obj[k]);
  }
  return out;
};

const sanitizeNoSqlPayload = (req, _res, next) => {
  if (req.body && typeof req.body === 'object') {
    stripMongoOperators(req.body);
  }
  if (req.query && typeof req.query === 'object') {
    // Express 5 defines `req.query` as a re-evaluated getter; shadow it on `req` with the sanitized copy.
    const cleanQuery = clonePlain(req.query);
    stripMongoOperators(cleanQuery);
    Object.defineProperty(req, 'query', {
      value: cleanQuery,
      writable: true,
      enumerable: true,
      configurable: true,
    });
  }
  if (req.params && typeof req.params === 'object') {
    stripMongoOperators(req.params);
  }
  next();
};

/**
 * Strict CORS allowlist supporting custom ALLOWED_ORIGINS env overrides,
 * official PrettyGlitz storefronts/admin apps, and local dev origins.
 */
const buildCorsOptions = () => {
  const envOrigins = (process.env.ALLOWED_ORIGINS || '')
    .split(',')
    .map((o) => o.trim())
    .filter(Boolean);

  const defaultAllowed = new Set([
    'https://prettyglitz.in',
    'https://www.prettyglitz.in',
    'https://admin.prettyglitz.in',
    'https://prettyglitz.com',
    'https://www.prettyglitz.com',
    'https://pretty-glitz.vercel.app',
    'http://localhost:3000',
    'http://localhost:3001',
    'http://127.0.0.1:3000',
    'http://127.0.0.1:3001',
    ...envOrigins,
  ]);

  if (process.env.CUSTOMER_APP_URL) {
    defaultAllowed.add(process.env.CUSTOMER_APP_URL.trim().replace(/\/$/, ''));
  }

  return {
    origin: (origin, callback) => {
      // Allow server-to-server calls (Razorpay webhooks, curl, health checks) without Origin header
      if (!origin) return callback(null, true);
      if (defaultAllowed.has(origin)) return callback(null, true);
      if (/^https:\/\/([a-z0-9-]+\.)?prettyglitz\.(in|com)$/i.test(origin)) {
        return callback(null, true);
      }
      if (/^https:\/\/pretty-glitz[a-z0-9-]*\.vercel\.app$/i.test(origin)) {
        return callback(null, true);
      }
      if (/^https:\/\/prettyglitz[a-z0-9-]*\.vercel\.app$/i.test(origin)) {
        return callback(null, true);
      }
      if (
        process.env.NODE_ENV !== 'production' &&
        /^http:\/\/(localhost|127\.0\.0\.1)(:\d+)?$/i.test(origin)
      ) {
        return callback(null, true);
      }
      return callback(new Error('Origin not allowed by CORS policy'));
    },
    credentials: true,
    methods: ['GET', 'POST', 'PUT', 'PATCH', 'DELETE', 'OPTIONS'],
    allowedHeaders: ['Content-Type', 'Authorization', 'x-razorpay-signature'],
    maxAge: 86400,
  };
};

const createJsonLimiter = (windowMs, max, message) =>
  rateLimit({
    windowMs,
    max,
    standardHeaders: true,
    legacyHeaders: false,
    handler: (req, res) => {
      const resetTime = req.rateLimit?.resetTime ? new Date(req.rateLimit.resetTime).getTime() : 0;
      const retryAfter = resetTime > Date.now()
        ? Math.max(1, Math.ceil((resetTime - Date.now()) / 1000))
        : Math.ceil(windowMs / 1000);
      res.set('Retry-After', String(retryAfter));
      res.status(429).json({ success: false, message, retryAfter });
    },
  });

/**
 * In-memory sliding-window rate limiter keyed by normalized WhatsApp mobile number.
 * Prevents OTP bombing / brute force against a single phone number even across rotating IPs.
 */
const createPhoneSlidingLimiter = ({ windows, message }) => {
  const MAX_TRACKED_NUMBERS = 10000;
  const store = new Map();

  return (req, res, next) => {
    const rawMobile = req.body?.mobile || req.body?.phone;
    if (!rawMobile) return next();

    const rawCc = req.body?.countryCode || req.body?.dialCode || '';
    const cleanMobile = normalizeCustomerMobile(rawMobile, rawCc);
    if (!cleanMobile) return next();

    const now = Date.now();
    const maxWindowMs = Math.max(...windows.map((w) => w.windowMs));
    let timestamps = (store.get(cleanMobile) || []).filter((ts) => now - ts < maxWindowMs);

    for (const rule of windows) {
      const recent = timestamps.filter((ts) => now - ts < rule.windowMs);
      if (recent.length >= rule.max) {
        const oldestInWindow = recent[0];
        const retryAfter = Math.max(1, Math.ceil((oldestInWindow + rule.windowMs - now) / 1000));
        res.set('Retry-After', String(retryAfter));
        return res.status(429).json({
          success: false,
          message: rule.message || message,
          retryAfter,
        });
      }
    }

    if (store.size >= MAX_TRACKED_NUMBERS && !store.has(cleanMobile)) {
      const oldestKey = store.keys().next().value;
      if (oldestKey) store.delete(oldestKey);
    }

    timestamps.push(now);
    store.set(cleanMobile, timestamps);
    return next();
  };
};

const adminLoginLimiter = createJsonLimiter(
  15 * 60 * 1000,
  15,
  'Too many admin login attempts. Please wait 15 minutes and try again.'
);

// Standard OTP Rate Limits:
// - Per IP: max 10 sends per 15 min, max 15 verification attempts per 15 min
// - Per Mobile: max 5 sends per 15 min & 10 sends per hour; max 10 verify attempts per 15 min
const otpSendLimiter = createJsonLimiter(
  15 * 60 * 1000,
  10,
  'Too many OTP requests from this network. Please wait a few minutes and try again.'
);

const otpVerifyLimiter = createJsonLimiter(
  15 * 60 * 1000,
  15,
  'Too many OTP verification attempts from this network. Please wait 15 minutes and try again.'
);

const otpSendPhoneLimiter = createPhoneSlidingLimiter({
  windows: [
    {
      windowMs: 15 * 60 * 1000,
      max: 5,
      message: 'Too many OTP requests for this number. Please wait 15 minutes and try again.',
    },
    {
      windowMs: 60 * 60 * 1000,
      max: 10,
      message: 'Hourly OTP limit reached for this number. Please try again after some time.',
    },
  ],
  message: 'Too many OTP requests for this mobile number. Please wait before trying again.',
});

const otpVerifyPhoneLimiter = createPhoneSlidingLimiter({
  windows: [
    {
      windowMs: 15 * 60 * 1000,
      max: 10,
      message: 'Too many verification attempts for this number. Please wait 15 minutes and try again.',
    },
  ],
  message: 'Too many verification attempts for this mobile number.',
});

const paymentLimiter = createJsonLimiter(
  15 * 60 * 1000,
  40,
  'Too many payment requests from this network. Please wait a few minutes.'
);

const publicFormLimiter = createJsonLimiter(
  15 * 60 * 1000,
  25,
  'Too many requests. Please try again later.'
);

module.exports = {
  escapeRegex,
  sanitizeNoSqlPayload,
  buildCorsOptions,
  adminLoginLimiter,
  otpSendLimiter,
  otpVerifyLimiter,
  otpSendPhoneLimiter,
  otpVerifyPhoneLimiter,
  paymentLimiter,
  publicFormLimiter,
};
