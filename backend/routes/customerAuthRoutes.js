const express = require('express');
const router = express.Router();
const { sendOtp, verifyOtp, getMe } = require('../controllers/customerAuthController');
const { protectCustomer } = require('../middleware/authMiddleware');
const { otpSendLimiter, otpVerifyLimiter } = require('../middleware/securityMiddleware');

// Customer WhatsApp OTP Authentication Routes
router.post('/send-otp', otpSendLimiter, sendOtp);
router.post('/verify-otp', otpVerifyLimiter, verifyOtp);
router.get('/me', protectCustomer, getMe);

module.exports = router;
