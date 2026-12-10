const express = require('express');
const router = express.Router();
const { getConfig, sendOtp, verifyOtp } = require('../controllers/whatsappAuthController');
const { otpSendLimiter, otpVerifyLimiter } = require('../middleware/securityMiddleware');

// Public endpoints for customer WhatsApp authentication
router.get('/config', getConfig);
router.post('/send-otp', otpSendLimiter, sendOtp);
router.post('/verify-otp', otpVerifyLimiter, verifyOtp);

module.exports = router;

