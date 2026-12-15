require('dotenv').config();
const dns = require("node:dns");

// Force Node.js to use public DNS servers to resolve MongoDB SRV records
dns.setServers(["8.8.8.8", "8.8.4.4"]);
const http = require('http');
const express = require('express');
const cors = require('cors');
const helmet = require('helmet');
const mongoose = require('mongoose');
const connectDB = require('./config/db');
const { sanitizeNoSqlPayload, buildCorsOptions } = require('./middleware/securityMiddleware');
const { getUploadsRoot, ensureMediaDir } = require('./utils/mediaStorage');

if (!process.env.JWT_SECRET || !process.env.JWT_SECRET.trim()) {
  console.error('[Security] FATAL: JWT_SECRET environment variable must be set.');
  process.exit(1);
}

const app = express();
const server = http.createServer(app);

// Trust single proxy hop (Render/Nginx/Cloudflare) for accurate rate-limiter client IPs
app.set('trust proxy', 1);

// Middleware (preserve rawBody buffer for cryptographic payment webhook verification)
app.use(
  express.json({
    limit: '5mb',
    verify: (req, _res, buf) => {
      req.rawBody = buf;
    },
  })
);
app.use(express.text({ limit: '5mb', type: ['text/plain', 'application/json'] }));
app.use(
  helmet({
    crossOriginResourcePolicy: { policy: 'cross-origin' },
  })
);

// Public static media (`/uploads`) — allow cross-origin reads cleanly before strict API CORS
ensureMediaDir().catch((err) => {
  console.error('[Media] Failed to initialize uploads directory:', err.message);
});

app.use(
  '/uploads',
  cors({ origin: '*', methods: ['GET', 'HEAD', 'OPTIONS'] }),
  express.static(getUploadsRoot(), {
    maxAge: '365d',
    immutable: true,
    etag: true,
    lastModified: true,
    setHeaders: (res, filePath) => {
      res.setHeader('Access-Control-Allow-Origin', '*');
      res.setHeader('Cross-Origin-Resource-Policy', 'cross-origin');
      res.setHeader('X-Content-Type-Options', 'nosniff');
      if (/\.(webp|avif|png|jpe?g|gif|svg)$/i.test(filePath)) {
        res.setHeader('Cache-Control', 'public, max-age=31536000, immutable');
      }
    },
  })
);

app.use(sanitizeNoSqlPayload);
app.use(cors(buildCorsOptions()));

// Connect to database
connectDB();

// Routes — existing (UNCHANGED)
app.use('/api/admin/auth', require('./routes/adminAuthRoutes'));
app.use('/api/admin/customers', require('./routes/customerAdminRoutes'));
app.use('/api/products',   require('./routes/productRoutes'));
app.use('/api/inventory',  require('./routes/inventoryRoutes'));
app.use('/api/categories', require('./routes/categoryRoutes'));
app.use('/api/subcategories', require('./routes/subcategoryRoutes'));
app.use('/api/upload',     require('./routes/uploadRoutes'));
app.use('/api/banners',    require('./routes/bannerRoutes'));
app.use('/api/testimonials', require('./routes/testimonialRoutes'));

// Routes — new customer features & orders
app.use('/api/customer/auth', require('./routes/customerAuthRoutes'));
app.use('/api/customer/addresses', require('./routes/customerAddressRoutes'));
app.use('/api/customer/whatsapp-auth', require('./routes/whatsappAuthRoutes'));
app.use('/api/cart',          require('./routes/cartRoutes'));
app.use('/api/wishlist',      require('./routes/wishlistRoutes'));
app.use('/api/analytics',     require('./routes/analyticsRoutes'));
app.use('/api/orders',        require('./routes/orderRoutes'));
app.use('/api/payments',      require('./routes/paymentRoutes'));
app.use('/api/shipping-config', require('./routes/shippingConfigRoutes'));
app.use('/api/notifications', require('./routes/notificationRoutes'));
app.use('/api/subscribers',   require('./routes/subscriberRoutes'));
app.use('/api/campaigns',     require('./routes/campaignRoutes'));

// Basic Route & Database Healthcheck
app.get('/api', (req, res) => {
  res.send('PrettyGlitz API is running...');
});

app.get('/api/health', async (req, res) => {
  const readyState = mongoose.connection.readyState; // 0=disconnected,1=connected,2=connecting,3=disconnecting
  const stateLabels = ['disconnected', 'connected', 'connecting', 'disconnecting'];
  let pingOk = false;
  if (readyState === 1 && mongoose.connection.db) {
    try {
      await mongoose.connection.db.admin().ping();
      pingOk = true;
    } catch {
      pingOk = false;
    }
  }
  return res.status(pingOk ? 200 : 503).json({
    ok: pingOk,
    dbState: stateLabels[readyState] || 'unknown',
    uptimeSeconds: Math.round(process.uptime()),
  });
});

const PORT = process.env.PORT || 5000;
server.listen(PORT, () => console.log(`Server running on port ${PORT}`));
