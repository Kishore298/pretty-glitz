const ShippingConfig = require('../models/ShippingConfig');
const {
  DEFAULT_SHIPPING_CONFIG,
  getShippingConfig,
  invalidateShippingConfigCache,
  calculateShippingForState,
  lookupPincodeAndShipping,
  calculateCartShippingUnits,
} = require('../services/shippingService');

/**
 * GET /api/shipping-config
 * Returns current shipping zone rates, bulk threshold, and dozen divisor.
 */
const getPublicShippingConfig = async (_req, res) => {
  try {
    const config = await getShippingConfig();
    return res.status(200).json({
      success: true,
      config,
    });
  } catch (err) {
    console.error('[ShippingConfig] get error:', err);
    return res.status(500).json({ message: 'Failed to load shipping configuration.' });
  }
};

/**
 * PUT /api/shipping-config
 * Admin endpoint to update standard/bulk shipping rates, threshold, and pieces-per-dozen divisor.
 */
const updateShippingConfig = async (req, res) => {
  try {
    const {
      bulkTierEnabled,
      bulkThreshold,
      piecesPerDozen,
      standardRates,
      bulkRates,
    } = req.body || {};

    const validateRates = (rates, label) => {
      if (!rates || typeof rates !== 'object') {
        throw new Error(`${label} rate table is required.`);
      }
      const keys = ['tamilNadu', 'kerala', 'andhraPradesh', 'karnataka', 'telangana', 'restOfIndia'];
      const cleaned = {};
      for (const k of keys) {
        const val = Number(rates[k]);
        if (!Number.isFinite(val) || val < 0 || val > 100000) {
          throw new Error(`Invalid ${label} rate for ${k}. Must be between 0 and 100000.`);
        }
        cleaned[k] = Math.round(val);
      }
      return cleaned;
    };

    const parsedThreshold = Number(bulkThreshold);
    if (!Number.isFinite(parsedThreshold) || parsedThreshold < 0 || parsedThreshold > 10000) {
      return res.status(400).json({ message: 'Bulk item threshold must be a non-negative number.' });
    }

    const parsedDivisor = Number(piecesPerDozen ?? 12);
    if (!Number.isFinite(parsedDivisor) || parsedDivisor < 1 || parsedDivisor > 100) {
      return res.status(400).json({ message: 'Pieces per dozen must be at least 1.' });
    }

    const cleanStandard = validateRates(standardRates, 'standard');
    const cleanBulk = validateRates(bulkRates, 'bulk');

    const updated = await ShippingConfig.findOneAndUpdate(
      { key: 'default' },
      {
        $set: {
          key: 'default',
          bulkTierEnabled: bulkTierEnabled !== undefined ? Boolean(bulkTierEnabled) : true,
          bulkThreshold: Math.round(parsedThreshold),
          piecesPerDozen: Math.round(parsedDivisor),
          standardRates: cleanStandard,
          bulkRates: cleanBulk,
          updatedBy: req.user?.username || 'admin',
        },
      },
      { upsert: true, returnDocument: 'after', runValidators: true }
    ).lean();

    invalidateShippingConfigCache();

    return res.status(200).json({
      success: true,
      message: 'Shipping configuration saved successfully.',
      config: updated,
    });
  } catch (err) {
    console.error('[ShippingConfig] update error:', err);
    return res.status(400).json({ message: err.message || 'Failed to update shipping configuration.' });
  }
};

/**
 * POST /api/shipping-config/reset
 * Admin endpoint to restore default shipping rates and thresholds.
 */
const resetShippingConfig = async (req, res) => {
  try {
    const updated = await ShippingConfig.findOneAndUpdate(
      { key: 'default' },
      {
        $set: {
          key: 'default',
          ...DEFAULT_SHIPPING_CONFIG,
          updatedBy: req.user?.username || 'admin',
        },
      },
      { upsert: true, returnDocument: 'after' }
    ).lean();

    invalidateShippingConfigCache();

    return res.status(200).json({
      success: true,
      message: 'Shipping rates restored to defaults.',
      config: updated,
    });
  } catch (err) {
    console.error('[ShippingConfig] reset error:', err);
    return res.status(500).json({ message: 'Failed to reset shipping configuration.' });
  }
};

/**
 * POST /api/shipping-config/preview
 * Admin simulator endpoint to test state/pincode + item packaging & quantity calculations.
 */
const previewShippingCalculation = async (req, res) => {
  try {
    const { state = 'Tamil Nadu', pincode = '', items = [], overrideUnits = null, configOverride = null } = req.body || {};
    const cfg = configOverride || (await getShippingConfig());

    const unitCalc =
      overrideUnits !== null && overrideUnits !== undefined && overrideUnits !== ''
        ? {
            totalUnits: Math.max(0, Number(overrideUnits) || 0),
            bulkThreshold: cfg.bulkThreshold,
            bulkTierEnabled: cfg.bulkTierEnabled !== false,
            isBulkTier: cfg.bulkTierEnabled !== false && Number(overrideUnits) > cfg.bulkThreshold,
            breakdown: [],
          }
        : calculateCartShippingUnits(items, cfg);

    if (pincode && /^\d{6}$/.test(String(pincode).trim())) {
      const pinRes = await lookupPincodeAndShipping(pincode, {
        shippingUnits: unitCalc.totalUnits,
        config: cfg,
      });
      return res.status(200).json({
        success: true,
        ...pinRes,
        unitSummary: unitCalc,
      });
    }

    const rateInfo = calculateShippingForState(state, unitCalc.totalUnits, cfg);
    return res.status(200).json({
      success: true,
      valid: true,
      state,
      ...rateInfo,
      unitSummary: unitCalc,
    });
  } catch (err) {
    console.error('[ShippingConfig] preview error:', err);
    return res.status(400).json({ message: err.message || 'Failed to simulate shipping rate.' });
  }
};

module.exports = {
  getPublicShippingConfig,
  updateShippingConfig,
  resetShippingConfig,
  previewShippingCalculation,
};
