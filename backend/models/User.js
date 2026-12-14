const mongoose = require('mongoose');
const { isValidCanonicalMobile } = require('../utils/phoneHelper');

/**
 * Unified User schema for both Admin and Customer roles.
 *
 * ADMIN FIELDS (100% unchanged from original schema):
 *   - username   : admin login identifier
 *   - password   : bcrypt-hashed password (shared field used by both roles)
 *
 * CUSTOMER FIELDS:
 *   - mobile     : 10-digit Indian mobile or E.164 international number (unique, sparse index)
 *   - name       : display name
 *   - addresses  : saved delivery addresses
 *
 * Customers without a password (legacy OTP accounts) will have
 * password === null and must go through the set-password flow on first login.
 */
const userSchema = new mongoose.Schema(
  {
    role: {
      type: String,
      enum: ['customer', 'admin'],
      required: true,
    },

    // ── Admin Fields (PRESERVED 100% UNCHANGED) ─────────────────────────────
    username: { type: String },   // Admin login identifier
    password: { type: String },   // bcrypt hash — shared by both roles

    // ── Customer Fields ──────────────────────────────────────────────────────
    mobile: {
      type: String,
      unique: true,
      sparse: true, // Allows multiple documents with no mobile (admin users)
      validate: {
        validator: (v) => v == null || isValidCanonicalMobile(v),
        message: 'Mobile must be a valid Indian 10-digit number or international E.164 phone number (+countrycode...).',
      },
    },
    name: { type: String },
    addresses: [
      {
        name:        { type: String, trim: true },
        mobile:      { type: String, trim: true },
        addressLine: { type: String, required: true, trim: true },
        city:        { type: String, required: true, trim: true },
        state:       { type: String, default: 'Tamil Nadu', trim: true },
        country:     { type: String, default: 'India', trim: true },
        pincode:     { type: String, default: '', trim: true },
        isDefault:   { type: Boolean, default: false },
      },
    ],
  },
  { timestamps: true }
);

module.exports = mongoose.model('User', userSchema);
