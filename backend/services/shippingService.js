const https = require('https');
const mongoose = require('mongoose');
const ShippingConfig = require('../models/ShippingConfig');

const PINCODE_CACHE_TTL_MS = 24 * 60 * 60 * 1000;
const PINCODE_CACHE_MAX_ENTRIES = 2000;
const pincodeCache = new Map();

const CONFIG_CACHE_TTL_MS = 60 * 1000;
let configCache = null;

const DEFAULT_SHIPPING_CONFIG = {
  bulkTierEnabled: true,
  bulkThreshold: 20,
  piecesPerDozen: 12,
  standardRates: {
    tamilNadu: 90,
    kerala: 150,
    andhraPradesh: 150,
    karnataka: 150,
    telangana: 150,
    restOfIndia: 250,
  },
  bulkRates: {
    tamilNadu: 120,
    kerala: 240,
    andhraPradesh: 240,
    karnataka: 240,
    telangana: 240,
    restOfIndia: 340,
  },
};

const TN_STATES = new Set(['tamil nadu', 'tamilnadu', 'puducherry', 'pondicherry']);
const KERALA_STATES = new Set(['kerala']);
const ANDHRA_STATES = new Set(['andhra pradesh', 'andhrapradesh']);
const KARNATAKA_STATES = new Set(['karnataka']);
const TELANGANA_STATES = new Set(['telangana', 'telegana']);

const normalizeStateName = (rawState) =>
  String(rawState || '')
    .trim()
    .toLowerCase()
    .replace(/[^a-z\s]/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();

const mergeWithDefaultConfig = (doc) => {
  if (!doc) {
    return {
      ...DEFAULT_SHIPPING_CONFIG,
      standardRates: { ...DEFAULT_SHIPPING_CONFIG.standardRates },
      bulkRates: { ...DEFAULT_SHIPPING_CONFIG.bulkRates },
    };
  }
  const bulkThreshold = Number.isFinite(Number(doc.bulkThreshold)) && Number(doc.bulkThreshold) >= 0
    ? Number(doc.bulkThreshold)
    : DEFAULT_SHIPPING_CONFIG.bulkThreshold;
  const piecesPerDozen = Number.isFinite(Number(doc.piecesPerDozen)) && Number(doc.piecesPerDozen) >= 1
    ? Number(doc.piecesPerDozen)
    : DEFAULT_SHIPPING_CONFIG.piecesPerDozen;

  const sanitizeRateGroup = (src, fallback) => ({
    tamilNadu: Number.isFinite(Number(src?.tamilNadu)) && Number(src.tamilNadu) >= 0 ? Number(src.tamilNadu) : fallback.tamilNadu,
    kerala: Number.isFinite(Number(src?.kerala)) && Number(src.kerala) >= 0 ? Number(src.kerala) : fallback.kerala,
    andhraPradesh: Number.isFinite(Number(src?.andhraPradesh)) && Number(src.andhraPradesh) >= 0 ? Number(src.andhraPradesh) : fallback.andhraPradesh,
    karnataka: Number.isFinite(Number(src?.karnataka)) && Number(src.karnataka) >= 0 ? Number(src.karnataka) : fallback.karnataka,
    telangana: Number.isFinite(Number(src?.telangana)) && Number(src.telangana) >= 0 ? Number(src.telangana) : fallback.telangana,
    restOfIndia: Number.isFinite(Number(src?.restOfIndia)) && Number(src.restOfIndia) >= 0 ? Number(src.restOfIndia) : fallback.restOfIndia,
  });

  return {
    bulkTierEnabled: doc.bulkTierEnabled !== undefined ? Boolean(doc.bulkTierEnabled) : DEFAULT_SHIPPING_CONFIG.bulkTierEnabled,
    bulkThreshold,
    piecesPerDozen,
    standardRates: sanitizeRateGroup(doc.standardRates, DEFAULT_SHIPPING_CONFIG.standardRates),
    bulkRates: sanitizeRateGroup(doc.bulkRates, DEFAULT_SHIPPING_CONFIG.bulkRates),
    updatedAt: doc.updatedAt || null,
    updatedBy: doc.updatedBy || '',
  };
};

const invalidateShippingConfigCache = () => {
  configCache = null;
};

/**
 * Fetches shipping configuration from MongoDB with short TTL caching.
 * Safe to call without an active DB connection (returns defaults).
 */
const getShippingConfig = async ({ bypassCache = false } = {}) => {
  if (!bypassCache && configCache && configCache.expiresAt > Date.now()) {
    return configCache.value;
  }

  if (mongoose.connection.readyState !== 1) {
    return mergeWithDefaultConfig(null);
  }

  try {
    let doc = await ShippingConfig.findOne({ key: 'default' }).lean();
    if (!doc) {
      doc = await ShippingConfig.findOneAndUpdate(
        { key: 'default' },
        { $setOnInsert: { key: 'default', ...DEFAULT_SHIPPING_CONFIG } },
        { upsert: true, returnDocument: 'after' }
      ).lean();
    }
    const merged = mergeWithDefaultConfig(doc);
    configCache = {
      expiresAt: Date.now() + CONFIG_CACHE_TTL_MS,
      value: merged,
    };
    return merged;
  } catch (err) {
    console.warn('[Shipping] Failed to load ShippingConfig from DB, using defaults:', err.message);
    return mergeWithDefaultConfig(null);
  }
};

/**
 * Converts a single order/cart line item into effective shipping item units:
 * - Dozen-packaged bangles: 1 dozen = 1 unit, 2 dozens = 2 units, 5 dozens = 5 units, etc.
 * - Piece-packaged bangles (or pieceCount selection): pieces divided by 12 and rounded off (min 1).
 *   Example: 32 pieces -> 32 / 12 = 2.67 -> rounded off to 3 dozens (3 units).
 * - Sets / Pairs / Packs / Boxes / Jumkhas / other items: counted by packagingQuantity (set count, min 1).
 * Multiplies per-unit shipping count by line-item cart quantity.
 */
const computeItemShippingUnits = (item = {}, config = DEFAULT_SHIPPING_CONFIG) => {
  const piecesPerDozen = Math.max(1, Number(config?.piecesPerDozen) || 12);
  const cartQty = Math.max(1, parseInt(item.quantity, 10) || 1);
  const prod = item.product && typeof item.product === 'object' ? item.product : null;

  const rawType = String(prod?.packagingType ?? item.packagingType ?? '').trim();
  const packType = rawType.toLowerCase();
  const rawPackQty = Number(prod?.packagingQuantity ?? item.packagingQuantity);
  const packQty = Number.isFinite(rawPackQty) && rawPackQty > 0 ? rawPackQty : 1;
  const selectedPieces = Number(item.pieceCount);

  let perItemUnits = 1;
  let unitBasis = packType || 'item';
  let packagingLabel = rawType ? `${packQty} ${rawType}` : '1 Item';

  if (Number.isFinite(selectedPieces) && selectedPieces > 0) {
    perItemUnits = Math.max(1, Math.round(selectedPieces / piecesPerDozen));
    unitBasis = 'pieceCount';
    packagingLabel = `${selectedPieces} Pieces (${perItemUnits} doz equiv)`;
  } else if (packType === 'dozen' || packType === 'dozens') {
    perItemUnits = Math.max(1, packQty);
    unitBasis = 'dozen';
    packagingLabel = `${packQty} Dozen`;
  } else if (packType === 'pieces' || packType === 'piece') {
    perItemUnits = Math.max(1, Math.round(packQty / piecesPerDozen));
    unitBasis = 'pieces';
    packagingLabel = `${packQty} ${packQty === 1 ? 'Piece' : 'Pieces'} (${perItemUnits} doz equiv)`;
  } else {
    perItemUnits = Math.max(1, packQty);
    unitBasis = packType || 'set';
    packagingLabel = rawType ? `${packQty} ${rawType}` : `${packQty} Item`;
  }

  const lineUnits = perItemUnits * cartQty;

  return {
    name: prod?.name || item.name || 'Item',
    category: prod?.category || item.category || '',
    cartQty,
    perItemUnits,
    lineUnits,
    unitBasis,
    packagingLabel,
  };
};

/**
 * Calculates total effective shipping units across all items in a cart / order.
 */
const calculateCartShippingUnits = (items = [], config = DEFAULT_SHIPPING_CONFIG) => {
  const cfg = mergeWithDefaultConfig(config);
  const breakdown = (Array.isArray(items) ? items : []).map((it) => computeItemShippingUnits(it, cfg));
  const totalUnits = breakdown.reduce((sum, row) => sum + row.lineUnits, 0);
  const isBulkTier = Boolean(cfg.bulkTierEnabled !== false && totalUnits > cfg.bulkThreshold);

  return {
    totalUnits,
    bulkThreshold: cfg.bulkThreshold,
    bulkTierEnabled: cfg.bulkTierEnabled !== false,
    isBulkTier,
    breakdown,
  };
};

/**
 * Determine shipping rate and zone label from an Indian State / Union Territory name,
 * taking into account effective shipping item units (standard <= 20 vs bulk > 20).
 */
const calculateShippingForState = (stateName, shippingUnits = 1, config = DEFAULT_SHIPPING_CONFIG) => {
  const cfg = mergeWithDefaultConfig(config);
  const units = Number.isFinite(Number(shippingUnits)) ? Number(shippingUnits) : 1;
  const isBulkTier = Boolean(cfg.bulkTierEnabled !== false && units > cfg.bulkThreshold);
  const rates = isBulkTier ? cfg.bulkRates : cfg.standardRates;
  const normalized = normalizeStateName(stateName);

  let shippingCharge = rates.restOfIndia;
  let zoneLabel = 'Rest of India';
  let zoneKey = 'restOfIndia';

  if (TN_STATES.has(normalized)) {
    shippingCharge = rates.tamilNadu;
    zoneLabel = 'Tamil Nadu & Puducherry';
    zoneKey = 'tamilNadu';
  } else if (KERALA_STATES.has(normalized)) {
    shippingCharge = rates.kerala;
    zoneLabel = 'Kerala';
    zoneKey = 'kerala';
  } else if (ANDHRA_STATES.has(normalized)) {
    shippingCharge = rates.andhraPradesh;
    zoneLabel = 'Andhra Pradesh';
    zoneKey = 'andhraPradesh';
  } else if (KARNATAKA_STATES.has(normalized)) {
    shippingCharge = rates.karnataka;
    zoneLabel = 'Karnataka';
    zoneKey = 'karnataka';
  } else if (TELANGANA_STATES.has(normalized)) {
    shippingCharge = rates.telangana;
    zoneLabel = 'Telangana';
    zoneKey = 'telangana';
  }

  return {
    shippingCharge,
    zoneLabel,
    zoneKey,
    tier: isBulkTier ? 'bulk' : 'standard',
    isBulkTier,
    shippingUnits: units,
    bulkThreshold: cfg.bulkThreshold,
  };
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
 * Resolves a 6-digit Indian PIN code via India Post open API (with cache on postal metadata),
 * then computes authoritative shipping rate using live ShippingConfig and cart shipping units.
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

  const cfg = options.config
    ? mergeWithDefaultConfig(options.config)
    : await getShippingConfig();
  const shippingUnits = Number.isFinite(Number(options.shippingUnits)) ? Number(options.shippingUnits) : 1;

  let postalMeta = null;
  if (!options.bypassCache) {
    const cached = pincodeCache.get(pincode);
    if (cached && cached.expiresAt > Date.now()) {
      postalMeta = cached.value;
    }
  }

  if (!postalMeta) {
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

      postalMeta = {
        valid: true,
        pincode,
        state,
        district,
        city: district,
        postOffice,
        source: 'india_post_api',
      };
      setCachedPincode(pincode, postalMeta);
    } catch (networkErr) {
      console.warn(`[Shipping] India Post API unavailable for ${pincode}, using prefix fallback:`, networkErr.message);
      const fallbackState = resolveFallbackStateFromPinPrefix(pincode);
      postalMeta = {
        valid: true,
        pincode,
        state: fallbackState === 'Other State' ? '' : fallbackState,
        district: '',
        city: '',
        postOffice: '',
        source: 'prefix_fallback',
        _rateState: fallbackState,
      };
    }
  }

  const rateState = postalMeta._rateState || postalMeta.state;
  const rateInfo = calculateShippingForState(rateState, shippingUnits, cfg);

  return {
    valid: true,
    pincode: postalMeta.pincode,
    state: postalMeta.state,
    district: postalMeta.district,
    city: postalMeta.city,
    postOffice: postalMeta.postOffice,
    source: postalMeta.source,
    ...rateInfo,
  };
};

module.exports = {
  DEFAULT_SHIPPING_CONFIG,
  mergeWithDefaultConfig,
  getShippingConfig,
  invalidateShippingConfigCache,
  computeItemShippingUnits,
  calculateCartShippingUnits,
  calculateShippingForState,
  lookupPincodeAndShipping,
  resolveFallbackStateFromPinPrefix,
};
