const bcrypt = require('bcryptjs');
const jwt = require('jsonwebtoken');
const crypto = require('crypto');
const User = require('../models/User');
const OtpToken = require('../models/OtpToken');
const { sendWhatsAppOtp } = require('../services/whatsappOtpService');
const { normalizeCustomerMobile } = require('../utils/phoneHelper');

// ─── Token & Sanitization Helpers ─────────────────────────────────────────────

const generateToken = (user) =>
  jwt.sign(
    { userId: user._id, role: user.role, mobile: user.mobile },
    process.env.JWT_SECRET,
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

// ─── Send OTP via Meta WhatsApp Cloud API (Live 6-digit OTP) ──────────────────

/**
 * POST /api/customer/auth/send-otp
 * Body: { mobile }
 */
const sendOtp = async (req, res) => {
  try {
    const rawMobile = req.body.mobile || req.body.phone;
    const rawCountryCode = req.body.countryCode || req.body.dialCode || '';
    if (!rawMobile) {
      return res.status(400).json({ message: 'WhatsApp mobile number is required.' });
    }

    const cleanMobile = normalizeCustomerMobile(rawMobile, rawCountryCode);
    if (!cleanMobile) {
      return res.status(400).json({ message: 'Please enter a valid WhatsApp mobile number with country code.' });
    }

    // Cooldown rate limit (30 seconds resend interval)
    const OTP_COOLDOWN_MS = 30 * 1000;
    const recentToken = await OtpToken.findOne({
      identifier: cleanMobile,
      createdAt: { $gt: new Date(Date.now() - OTP_COOLDOWN_MS) },
    }).sort({ createdAt: -1 });

    if (recentToken) {
      const waitSeconds = Math.max(
        1,
        Math.ceil((recentToken.createdAt.getTime() + OTP_COOLDOWN_MS - Date.now()) / 1000)
      );
      res.set('Retry-After', String(waitSeconds));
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
    const otpDoc = await OtpToken.create({
      identifier: cleanMobile,
      hashedOtp,
      attempts: 0,
      isVerified: false,
      expiresAt,
    });

    // Send via WhatsApp Cloud API service (rollback token if provider fails so retry isn't blocked by 429)
    let dispatchResult;
    try {
      dispatchResult = await sendWhatsAppOtp(cleanMobile, rawOtp);
    } catch (sendErr) {
      await OtpToken.deleteOne({ _id: otpDoc._id }).catch(() => {});
      throw sendErr;
    }

    return res.status(200).json({
      success: true,
      channel: 'whatsapp',
      otpLength: 6,
      message: '6-digit verification OTP sent successfully to your WhatsApp number.',
      cooldownSeconds: 30,
      simulated: dispatchResult.simulated || false,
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
    const rawCountryCode = req.body.countryCode || req.body.dialCode || '';
    const { otp, name } = req.body;

    if (!rawMobile || !otp) {
      return res.status(400).json({ message: 'Mobile number and OTP are required.' });
    }

    const cleanMobile = normalizeCustomerMobile(rawMobile, rawCountryCode);
    if (!cleanMobile) {
      return res.status(400).json({ message: 'Please enter a valid WhatsApp mobile number with country code.' });
    }
    const cleanOtp = String(otp).trim();

    if (!/^\d{6}$/.test(cleanOtp)) {
      return res.status(400).json({ message: 'Please enter the 6-digit OTP code.' });
    }

    let isValid = false;

    // Validate 6-digit OTP against hashed OtpToken dispatched via WhatsApp Cloud API
    const activeToken = await OtpToken.findOne({
      identifier: cleanMobile,
      isVerified: false,
      expiresAt: { $gt: new Date() },
    }).sort({ createdAt: -1 });

    if (activeToken) {
      if (activeToken.attempts >= 5) {
        activeToken.isVerified = true;
        await activeToken.save();
        return res.status(429).json({ message: 'Too many incorrect attempts. Please request a new OTP.' });
      }
      const isMatch = await bcrypt.compare(cleanOtp, activeToken.hashedOtp);
      if (isMatch) {
        isValid = true;
        activeToken.isVerified = true;
        await activeToken.save();
      } else {
        activeToken.attempts += 1;
        if (activeToken.attempts >= 5) {
          activeToken.isVerified = true;
        }
        await activeToken.save();
      }
    }

    if (!isValid) {
      return res.status(400).json({
        message: 'Invalid or expired 6-digit OTP code. Please try again.',
      });
    }

    // Invalidate remaining tokens for this number
    await OtpToken.updateMany(
      { identifier: cleanMobile, isVerified: false },
      { $set: { isVerified: true } }
    );

    // Find or automatically create the customer account
    let user = await User.findOne({ mobile: cleanMobile, role: 'customer' });
    const submittedName = name ? String(name).trim() : '';

    if (!user) {
      user = await User.create({
        role: 'customer',
        name: submittedName || 'Customer',
        mobile: cleanMobile,
      });
    } else if (submittedName && (!user.name || user.name.trim().toLowerCase() === 'customer')) {
      user.name = submittedName;
      await user.save();
    }

    const currentName = String(user.name || '').trim();
    const requiresName = !currentName || currentName.toLowerCase() === 'customer';
    const token = generateToken(user);

    return res.status(200).json({
      success: true,
      token,
      user: sanitizeUser(user),
      requiresName,
      message: requiresName ? 'OTP verified! Please enter your name to continue.' : 'Login successful!',
    });
  } catch (err) {
    console.error('[customerAuth] verifyOtp error:', err);
    return res.status(500).json({ message: 'Server error during OTP verification.' });
  }
};

// ─── Current Authenticated User (GET /api/customer/auth/me) ──────────────────

const getMe = async (req, res) => {
  try {
    const customerId = req.user?.userId || req.user?._id;
    const user = await User.findById(customerId).select('-password');
    if (!user) return res.status(404).json({ message: 'User not found' });
    return res.status(200).json({ user: sanitizeUser(user) });
  } catch (err) {
    console.error('[customerAuth] getMe error:', err);
    return res.status(500).json({ message: 'Server error fetching user profile.' });
  }
};

// ─── Update Customer Profile Name (PUT /api/customer/auth/profile) ─────────────

const updateProfile = async (req, res) => {
  try {
    const rawName = String(req.body?.name || '').trim().replace(/\s+/g, ' ');
    if (rawName.length < 2 || rawName.length > 80) {
      return res.status(400).json({ message: 'Please enter your name (at least 2 characters).' });
    }
    if (rawName.toLowerCase() === 'customer') {
      return res.status(400).json({ message: 'Please enter your actual name.' });
    }

    const customerId = req.user?.userId || req.user?._id;
    const user = await User.findById(customerId).select('-password');
    if (!user) return res.status(404).json({ message: 'User not found' });

    user.name = rawName;
    await user.save();

    return res.status(200).json({
      success: true,
      user: sanitizeUser(user),
      message: 'Profile updated successfully!',
    });
  } catch (err) {
    console.error('[customerAuth] updateProfile error:', err);
    return res.status(500).json({ message: 'Server error updating profile.' });
  }
};

module.exports = {
  sendOtp,
  verifyOtp,
  getMe,
  updateProfile,
};
