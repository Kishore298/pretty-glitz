const bcrypt = require('bcryptjs');
const User = require('../models/User');

const DEFAULT_ADMIN_USERNAME = 'prettyglitz';
const DEFAULT_ADMIN_PASSWORD_HASH =
  '$2b$10$OayBfbd7x1ndaIMhmH1iw.MoRGF0GVLFs6ROFtWG6GF2O2bQ1I.0K';

/**
 * Ensures the primary admin account exists with the configured username and
 * migrates any legacy default `admin` record once on startup without storing
 * plaintext secrets in runtime source code.
 */
const ensureAdminAccount = async () => {
  const targetUsername = (process.env.ADMIN_USERNAME || DEFAULT_ADMIN_USERNAME).trim();
  const targetPasswordHash = process.env.ADMIN_PASSWORD
    ? await bcrypt.hash(process.env.ADMIN_PASSWORD, 10)
    : DEFAULT_ADMIN_PASSWORD_HASH;

  const existingTarget = await User.findOne({ username: targetUsername, role: 'admin' });
  if (existingTarget) {
    if (targetUsername !== 'admin') {
      await User.deleteMany({ username: 'admin', role: 'admin', _id: { $ne: existingTarget._id } });
    }
    return { action: 'unchanged', username: targetUsername };
  }

  const legacyAdmin = await User.findOne({ username: 'admin', role: 'admin' });
  if (legacyAdmin) {
    legacyAdmin.username = targetUsername;
    legacyAdmin.password = targetPasswordHash;
    await legacyAdmin.save();
    return { action: 'migrated', username: targetUsername };
  }

  const anyAdmin = await User.findOne({ role: 'admin' });
  if (!anyAdmin) {
    await User.create({
      role: 'admin',
      username: targetUsername,
      password: targetPasswordHash,
    });
    return { action: 'created', username: targetUsername };
  }

  return { action: 'unchanged', username: anyAdmin.username };
};

module.exports = {
  ensureAdminAccount,
  DEFAULT_ADMIN_USERNAME,
};
