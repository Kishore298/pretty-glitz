const express = require('express');
const router = express.Router();
const { protectCustomer } = require('../middleware/authMiddleware');
const { paymentLimiter } = require('../middleware/securityMiddleware');
const {
  getPaymentConfig,
  getShippingRate,
  createPaymentOrder,
  verifyPaymentAndCreateOrder,
  markPaymentFailed,
  getPaymentSessionStatus,
  handleRazorpayWebhook,
} = require('../controllers/paymentController');

router.get('/config', getPaymentConfig);
router.get('/shipping-rate/:pincode', getShippingRate);
router.post('/create-order', protectCustomer, paymentLimiter, createPaymentOrder);
router.post('/verify', protectCustomer, paymentLimiter, verifyPaymentAndCreateOrder);
router.post('/mark-failed', protectCustomer, paymentLimiter, markPaymentFailed);
router.get('/status/:paymentSessionId', protectCustomer, getPaymentSessionStatus);
router.post('/webhook', handleRazorpayWebhook);

module.exports = router;
