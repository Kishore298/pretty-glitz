const bcrypt = require('bcryptjs');
const jwt = require('jsonwebtoken');
const crypto = require('crypto');
const User = require('../models/User');
const OtpToken = require('../models/OtpToken');
const { sendWhatsAppOtp } = require('../services/whatsappOtpService');

// ─── Token & Sanitization Helpers ─────────────────────────────────────────────

const generateToken = (user) =>
  jwt.sign(
    { userId: user._id, role: user.role, mobile: user.mobile },
    process.env.JWT_SECRET || 'prettyglitz_jwt_secret_dev',
    { expiresIn: '30d' }
  );

const sanitizeUser = (user) => ({
  id: user._id,
  name: user.name || 'Customer',
  mobile: user.mobile,
  role: user.role,
  addresses: user.addresses || [],
  createdAt: user.createdAt,
});

// ─── Send OTP via WhatsApp Cloud API (6-digit OTP + temporary 123456 test login) ──

const isTestOtpAllowed = () => {
  if (process.env.ALLOW_TEST_OTP === 'true') return true;
  if (process.env.ALLOW_TEST_OTP === 'false') return false;
  return process.env.NODE_ENV !== 'production';
};

const getTestOtpCode = () => (process.env.TEST_OTP_CODE || '123456').trim();

/**
 * POST /api/customer/auth/send-otp
 * Body: { mobile }
 */
const sendOtp = async (req, res) => {
  try {
    const rawMobile = req.body.mobile || req.body.phone;
    if (!rawMobile) {
      return res.status(400).json({ message: 'Mobile number is required.' });
    }

    const cleanMobile = String(rawMobile).replace(/\D/g, '').slice(-10);
    if (!/^[6-9]\d{9}$/.test(cleanMobile)) {
      return res.status(400).json({ message: 'Please enter a valid 10-digit Indian mobile number.' });
    }

    // Cooldown rate limit (30 seconds)
    const recentToken = await OtpToken.findOne({
      identifier: cleanMobile,
      createdAt: { $gt: new Date(Date.now() - 30 * 1000) },
    }).sort({ createdAt: -1 });

    if (recentToken) {
      const waitSeconds = Math.ceil(
        (recentToken.createdAt.getTime() + 30 * 1000 - Date.now()) / 1000
      );
      return res.status(429).json({
        message: `Please wait ${waitSeconds}s before requesting a new code.`,
        retryAfter: waitSeconds,
      });
    }

    // Invalidate previous unverified tokens
    await OtpToken.updateMany(
      { identifier: cleanMobile, isVerified: false },
      { $set: { isVerified: true } }
    );

    // Generate cryptographically secure 6-digit OTP adhering to WhatsApp OTP standard
    const rawOtp = crypto.randomInt(100000, 1000000).toString();
    const hashedOtp = await bcrypt.hash(rawOtp, 10);
    const expiresAt = new Date(Date.now() + 5 * 60 * 1000); // 5 minutes TTL

    // Store in OtpToken
    await OtpToken.create({
      identifier: cleanMobile,
      hashedOtp,
      attempts: 0,
      isVerified: false,
      expiresAt,
    });

    // Send via WhatsApp Cloud API service
    const dispatchResult = await sendWhatsAppOtp(cleanMobile, rawOtp);
    const testOtpEnabled = isTestOtpAllowed();

    return res.status(200).json({
      success: true,
      channel: 'whatsapp',
      otpLength: 6,
      message: testOtpEnabled
        ? `6-digit OTP sent to your WhatsApp number. Temporary test OTP ${getTestOtpCode()} is also active.`
        : '6-digit verification OTP sent successfully to your WhatsApp number.',
      cooldownSeconds: 30,
      simulated: dispatchResult.simulated || false,
      testOtpEnabled,
    });
  } catch (err) {
    console.error('[customerAuth] sendOtp error:', err);
    return res.status(500).json({ message: 'Failed to send WhatsApp OTP. Please try again.' });
  }
};

// ─── Verify OTP & Login / Auto-Register Customer ──────────────────────────────

/**
 * POST /api/customer/auth/verify-otp
 * Body: { mobile, otp, name }
 */
const verifyOtp = async (req, res) => {
  try {
    const rawMobile = req.body.mobile || req.body.phone;
    const { otp, name } = req.body;

    if (!rawMobile || !otp) {
      return res.status(400).json({ message: 'Mobile number and OTP are required.' });
    }

    const cleanMobile = String(rawMobile).replace(/\D/g, '').slice(-10);
    const cleanOtp = String(otp).trim();

    if (!/^\d{6}$/.test(cleanOtp)) {
      return res.status(400).json({ message: 'Please enter the 6-digit OTP code.' });
    }

    let isValid = false;

    // 1. Temporary 6-digit test OTP check (123456)
    if (isTestOtpAllowed() && cleanOtp === getTestOtpCode()) {
      isValid = true;
    } else {
      // 2. Check database stored 6-digit OTP token from WhatsApp Cloud API dispatch
      const activeToken = await OtpToken.findOne({
        identifier: cleanMobile,
        isVerified: false,
        expiresAt: { $gt: new Date() },
      }).sort({ createdAt: -1 });

      if (activeToken) {
        if (activeToken.attempts >= 5) {
          return res.status(429).json({ message: 'Too many incorrect attempts. Please request a new OTP.' });
        }
        const isMatch = await bcrypt.compare(cleanOtp, activeToken.hashedOtp);
        if (isMatch) {
          isValid = true;
          activeToken.isVerified = true;
          await activeToken.save();
        } else {
          activeToken.attempts += 1;
          await activeToken.save();
        }
      }
    }

    if (!isValid) {
      return res.status(400).json({
        message: isTestOtpAllowed()
          ? `Invalid 6-digit OTP code. Enter the WhatsApp OTP or temporary test code ${getTestOtpCode()}.`
          : 'Invalid or expired 6-digit OTP code. Please try again.',
      });
    }

    // Invalidate remaining tokens for this number
    await OtpToken.updateMany(
      { identifier: cleanMobile, isVerified: false },
      { $set: { isVerified: true } }
    );

    // Find or automatically create the customer account
    let user = await User.findOne({ mobile: cleanMobile, role: 'customer' });

    if (!user) {
      const customerName = (name && String(name).trim()) || 'Customer';
      user = await User.create({
        role: 'customer',
        name: customerName,
        mobile: cleanMobile,
      });
    } else if (name && String(name).trim() && user.name === 'Customer') {
      // Update name if user previously had placeholder name
      user.name = String(name).trim();
      await user.save();
    }

    const token = generateToken(user);

    return res.status(200).json({
      success: true,
      token,
      user: sanitizeUser(user),
      message: 'Login successful!',
    });
  } catch (err) {
    console.error('[customerAuth] verifyOtp error:', err);
    return res.status(500).json({ message: 'Server error during OTP verification.' });
  }
};

// ─── Current Authenticated User (GET /api/customer/auth/me) ──────────────────

const getMe = async (req, res) => {
  try {
    const user = await User.findById(req.user._id).select('-password');
    if (!user) return res.status(404).json({ message: 'User not found' });
    return res.status(200).json({ user: sanitizeUser(user) });
  } catch (err) {
    console.error('[customerAuth] getMe error:', err);
    return res.status(500).json({ message: 'Server error fetching user profile.' });
  }
};

module.exports = {
  sendOtp,
  verifyOtp,
  getMe,
};
