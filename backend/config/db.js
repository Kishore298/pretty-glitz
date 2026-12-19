const mongoose = require('mongoose');
const { ensureAdminAccount } = require('../utils/ensureAdminAccount');

let listenersAttached = false;

const connectDB = async () => {
  try {
    if (!listenersAttached) {
      listenersAttached = true;
      mongoose.connection.on('error', (err) => {
        console.error('[MongoDB] Connection error:', err.message);
      });
      mongoose.connection.on('disconnected', () => {
        console.warn('[MongoDB] Disconnected. Attempting automatic reconnect...');
      });
      mongoose.connection.on('reconnected', () => {
        console.log('[MongoDB] Connection restored.');
      });
    }

    const conn = await mongoose.connect(process.env.MONGO_URI, {
      maxPoolSize: 20,
      minPoolSize: 2,
      serverSelectionTimeoutMS: 10000,
      socketTimeoutMS: 45000,
      heartbeatFrequencyMS: 10000,
      maxIdleTimeMS: 60000,
      retryWrites: true,
      w: 'majority',
    });
    console.log(`MongoDB Connected: ${conn.connection.host}`);
    await ensureAdminAccount().catch((adminErr) => {
      console.error('[AdminSeed] Admin bootstrap check failed:', adminErr.message);
    });
  } catch (error) {
    console.error(`Error: ${error.message}`);
    process.exit(1);
  }
};

module.exports = connectDB;
