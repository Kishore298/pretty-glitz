const express = require('express');
const router = express.Router();
const { sendOtp, verifyOtp, getMe, updateProfile } = require('../controllers/customerAuthController');
const { protectCustomer } = require('../middleware/authMiddleware');
const {
  otpSendLimiter,
  otpVerifyLimiter,
  otpSendPhoneLimiter,
  otpVerifyPhoneLimiter,
} = require('../middleware/securityMiddleware');

// Customer WhatsApp OTP Authentication Routes
router.post('/send-otp', otpSendLimiter, otpSendPhoneLimiter, sendOtp);
router.post('/verify-otp', otpVerifyLimiter, otpVerifyPhoneLimiter, verifyOtp);
router.get('/me', protectCustomer, getMe);
router.put('/profile', protectCustomer, updateProfile);

module.exports = router;
