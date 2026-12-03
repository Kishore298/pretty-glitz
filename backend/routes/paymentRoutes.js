const express = require('express');
const router = express.Router();
const {
  getPaymentConfig,
  createPaymentOrder,
  verifyPaymentAndCreateOrder,
  markPaymentFailed,
  getPaymentSessionStatus,
  handleRazorpayWebhook,
} = require('../controllers/paymentController');

router.get('/config', getPaymentConfig);
router.post('/create-order', createPaymentOrder);
router.post('/verify', verifyPaymentAndCreateOrder);
router.post('/mark-failed', markPaymentFailed);
router.get('/status/:paymentSessionId', getPaymentSessionStatus);
router.post('/webhook', handleRazorpayWebhook);

module.exports = router;
