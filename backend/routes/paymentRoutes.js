const express = require('express');
const router = express.Router();
const { paymentLimiter } = require('../middleware/securityMiddleware');
const {
  getPaymentConfig,
  createPaymentOrder,
  verifyPaymentAndCreateOrder,
  markPaymentFailed,
  getPaymentSessionStatus,
  handleRazorpayWebhook,
} = require('../controllers/paymentController');

router.get('/config', getPaymentConfig);
router.post('/create-order', paymentLimiter, createPaymentOrder);
router.post('/verify', paymentLimiter, verifyPaymentAndCreateOrder);
router.post('/mark-failed', paymentLimiter, markPaymentFailed);
router.get('/status/:paymentSessionId', getPaymentSessionStatus);
router.post('/webhook', handleRazorpayWebhook);

module.exports = router;
