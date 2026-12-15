const express = require('express');
const router = express.Router();
const { protectAdmin } = require('../middleware/authMiddleware');
const {
  getPublicShippingConfig,
  updateShippingConfig,
  resetShippingConfig,
  previewShippingCalculation,
} = require('../controllers/shippingConfigController');

router.get('/', getPublicShippingConfig);
router.put('/', protectAdmin, updateShippingConfig);
router.post('/reset', protectAdmin, resetShippingConfig);
router.post('/preview', protectAdmin, previewShippingCalculation);

module.exports = router;
