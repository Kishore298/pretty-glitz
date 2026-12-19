require('dotenv').config();
const dns = require("node:dns");

// Force Node.js to use public DNS servers to resolve MongoDB SRV records
dns.setServers(["8.8.8.8", "8.8.4.4"]);
const mongoose = require('mongoose');
const bcrypt = require('bcryptjs');
const User = require('./models/User');

const connectDB = async () => {
  await mongoose.connect(process.env.MONGO_URI);
  console.log('DB Connected');
};

const createAdmin = async () => {
  try {
    await connectDB();

    const targetUsername = (process.env.ADMIN_USERNAME || 'prettyglitz').trim();
    const targetPassword = process.env.ADMIN_PASSWORD || 'SimbhaManjal#';

    const salt = await bcrypt.genSalt(10);
    const hashedPassword = await bcrypt.hash(targetPassword, salt);

    const existingTarget = await User.findOne({ username: targetUsername, role: 'admin' });
    if (existingTarget) {
      existingTarget.password = hashedPassword;
      await existingTarget.save();
      if (targetUsername !== 'admin') {
        await User.deleteMany({ username: 'admin', role: 'admin', _id: { $ne: existingTarget._id } });
      }
      console.log(`Admin credentials updated for "${targetUsername}".`);
      process.exit(0);
    }

    const legacyAdmin = await User.findOne({ username: 'admin', role: 'admin' });
    if (legacyAdmin) {
      legacyAdmin.username = targetUsername;
      legacyAdmin.password = hashedPassword;
      await legacyAdmin.save();
      console.log(`Legacy admin migrated to "${targetUsername}" with updated password.`);
      process.exit(0);
    }

    await User.create({
      role: 'admin',
      username: targetUsername,
      password: hashedPassword,
    });

    console.log(`Admin created successfully for "${targetUsername}".`);
    process.exit(0);
  } catch (error) {
    console.error(error);
    process.exit(1);
  }
};

createAdmin();
