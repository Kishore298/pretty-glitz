const https = require('https');

const PINCODE_CACHE_TTL_MS = 24 * 60 * 60 * 1000;
const PINCODE_CACHE_MAX_ENTRIES = 2000;
const pincodeCache = new Map();

const ZONE_1_STATES = new Set(['tamil nadu', 'tamilnadu', 'puducherry', 'pondicherry']);
const ZONE_2_STATES = new Set([
  'kerala',
  'karnataka',
  'andhra pradesh',
  'andhrapradesh',
  'telangana',
  'telegana',
]);

const normalizeStateName = (rawState) =>
  String(rawState || '')
    .trim()
    .toLowerCase()
    .replace(/[^a-z\s]/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();

/**
 * Determine shipping rate and zone label from an Indian State / Union Territory name.
 * - Tamil Nadu & Puducherry: Rs. 90
 * - Kerala, Karnataka, Andhra Pradesh, Telangana: Rs. 150
 * - North & all other Indian States / UTs: Rs. 250
 */
const calculateShippingForState = (stateName) => {
  const normalized = normalizeStateName(stateName);
  if (ZONE_1_STATES.has(normalized)) {
    return { shippingCharge: 90, zoneLabel: 'Tamil Nadu & Puducherry' };
  }
  if (ZONE_2_STATES.has(normalized)) {
    return { shippingCharge: 150, zoneLabel: 'South India' };
  }
  return { shippingCharge: 250, zoneLabel: 'Rest of India' };
};

/**
 * Fallback Indian postal circle resolution strictly used ONLY if api.postalpincode.in
 * experiences a network outage or timeout so genuine checkouts remain unblocked.
 */
const resolveFallbackStateFromPinPrefix = (pincode) => {
  if (pincode.startsWith('605')) return 'Puducherry';
  const p2 = parseInt(pincode.slice(0, 2), 10);
  if (p2 >= 60 && p2 <= 64) return 'Tamil Nadu';
  if (p2 >= 67 && p2 <= 69) return 'Kerala';
  if (p2 >= 56 && p2 <= 59) return 'Karnataka';
  if (p2 === 50) return 'Telangana';
  if (p2 >= 51 && p2 <= 53) return 'Andhra Pradesh';
  return 'Other State';
};

const fetchPostalPincodeJson = (pincode, timeoutMs = 4500) =>
  new Promise((resolve, reject) => {
    const req = https.get(
      `https://api.postalpincode.in/pincode/${encodeURIComponent(pincode)}`,
      { timeout: timeoutMs },
      (res) => {
        if (res.statusCode && (res.statusCode < 200 || res.statusCode >= 300)) {
          res.resume();
          return reject(new Error(`India Post API HTTP ${res.statusCode}`));
        }
        let raw = '';
        res.on('data', (chunk) => {
          raw += chunk;
        });
        res.on('end', () => {
          try {
            resolve(JSON.parse(raw));
          } catch (parseErr) {
            reject(parseErr);
          }
        });
      }
    );

    req.on('timeout', () => {
      req.destroy(new Error('India Post API request timed out'));
    });
    req.on('error', reject);
  });

const setCachedPincode = (pincode, value) => {
  if (pincodeCache.size >= PINCODE_CACHE_MAX_ENTRIES) {
    const firstKey = pincodeCache.keys().next().value;
    if (firstKey) pincodeCache.delete(firstKey);
  }
  pincodeCache.set(pincode, {
    expiresAt: Date.now() + PINCODE_CACHE_TTL_MS,
    value,
  });
};

/**
 * Validates a 6-digit Indian PIN code using India Post open API and calculates
 * authoritative shipping charge.
 */
const lookupPincodeAndShipping = async (rawPincode, options = {}) => {
  const pincode = String(rawPincode || '').replace(/\D/g, '').trim();
  if (!/^[1-9]\d{5}$/.test(pincode)) {
    return {
      valid: false,
      pincode,
      message: 'Please enter a valid 6-digit Indian PIN code.',
    };
  }

  if (!options.bypassCache) {
    const cached = pincodeCache.get(pincode);
    if (cached && cached.expiresAt > Date.now()) {
      return cached.value;
    }
  }

  const fetcher = options.fetcher || fetchPostalPincodeJson;

  try {
    const payload = await fetcher(pincode);
    const entry = Array.isArray(payload) ? payload[0] : payload;

    if (!entry || entry.Status !== 'Success' || !Array.isArray(entry.PostOffice) || entry.PostOffice.length === 0) {
      return {
        valid: false,
        pincode,
        message: 'PIN code not found in India Post records. Please check and enter a valid PIN code.',
      };
    }

    const po = entry.PostOffice[0];
    const state = String(po.State || '').trim();
    const district = String(po.District || po.Division || '').trim();
    const postOffice = String(po.Name || '').trim();
    const { shippingCharge, zoneLabel } = calculateShippingForState(state);

    const result = {
      valid: true,
      pincode,
      state,
      district,
      city: district,
      postOffice,
      shippingCharge,
      zoneLabel,
      source: 'india_post_api',
    };
    setCachedPincode(pincode, result);
    return result;
  } catch (networkErr) {
    console.warn(`[Shipping] India Post API unavailable for ${pincode}, using prefix fallback:`, networkErr.message);
    const fallbackState = resolveFallbackStateFromPinPrefix(pincode);
    const { shippingCharge, zoneLabel } = calculateShippingForState(fallbackState);
    return {
      valid: true,
      pincode,
      state: fallbackState === 'Other State' ? '' : fallbackState,
      district: '',
      city: '',
      postOffice: '',
      shippingCharge,
      zoneLabel,
      source: 'prefix_fallback',
    };
  }
};

module.exports = {
  calculateShippingForState,
  lookupPincodeAndShipping,
  resolveFallbackStateFromPinPrefix,
};
