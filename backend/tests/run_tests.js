const assert = require('assert');
const fs = require('fs');
const fsp = require('fs/promises');
const os = require('os');
const path = require('path');
const sharp = require('sharp');

const {
  otpSendPhoneLimiter,
  otpVerifyPhoneLimiter,
} = require('../middleware/securityMiddleware');

const {
  isValidImageBuffer,
  sanitizeBaseName,
  processImageBufferToMediaDir,
} = require('../utils/mediaStorage');

const {
  isCloudinaryUrl,
  extractCloudinaryAssetKey,
} = require('../scripts/migrate-cloudinary-to-local');

const {
  computeItemShippingUnits,
  calculateCartShippingUnits,
  calculateShippingForState,
  lookupPincodeAndShipping,
} = require('../services/shippingService');

const {
  isDesignerGlassBanglesName,
  buildCategoryMatchRegex,
  isProductInAllowedCategory,
} = require('../utils/categoryHelper');

const {
  isIndiaCountry,
  normalizeCustomerMobile,
  isValidCanonicalMobile,
  toWhatsAppDigits,
  formatDisplayPhone,
} = require('../utils/phoneHelper');

const {
  slugify,
  stripTrailingPunctuation,
  getCanonicalProductSlug,
  stripWwwFromOrigin,
} = require('../utils/slugHelper');

const {
  sanitizeColorVariants,
  buildOgHtml,
  isProductAvailableForStorefront,
  partitionInStockFirst,
} = require('../controllers/productController');

const runTests = async () => {
  console.log('Running PrettyGlitz backend media storage & migration tests...');

  // 1. Filename sanitization & traversal immunity
  assert.strictEqual(sanitizeBaseName('../etc/passwd'), 'passwd');
  assert.strictEqual(sanitizeBaseName('DtxPrwdfsdwh4rta6lnq.PNG'), 'dtxprwdfsdwh4rta6lnq');
  assert.strictEqual(sanitizeBaseName('My Photo (1).jpg'), 'my-photo-1');

  // 2. Magic-byte validation rejects non-images
  assert.strictEqual(isValidImageBuffer(Buffer.from('not-an-image-script')), false);
  assert.strictEqual(isValidImageBuffer(Buffer.from('<svg></svg>')), false);

  // 3. Synthetic PNG + JPEG processing into 4 WebP responsive variants
  const tmpDir = await fsp.mkdtemp(path.join(os.tmpdir(), 'pg-media-test-'));
  try {
    const pngBuffer = await sharp({
      create: {
        width: 1600,
        height: 1200,
        channels: 4,
        background: { r: 196, g: 56, b: 108, alpha: 0.9 },
      },
    })
      .png()
      .toBuffer();

    assert.strictEqual(isValidImageBuffer(pngBuffer), true);

    const productRes = await processImageBufferToMediaDir(pngBuffer, 'test-bangle', {
      preset: 'product',
      mediaDir: tmpDir,
    });

    assert.strictEqual(productRes.relativePath, '/uploads/media/test-bangle.webp');
    assert.strictEqual(productRes.variants.w200, '/uploads/media/test-bangle-200w.webp');
    assert.strictEqual(productRes.variants.w400, '/uploads/media/test-bangle-400w.webp');
    assert.strictEqual(productRes.variants.w800, '/uploads/media/test-bangle-800w.webp');

    const filesToCheck = [
      { file: 'test-bangle.webp', expectedWidth: 1600 },
      { file: 'test-bangle-800w.webp', expectedWidth: 800 },
      { file: 'test-bangle-400w.webp', expectedWidth: 400 },
      { file: 'test-bangle-200w.webp', expectedWidth: 200 },
    ];

    for (const check of filesToCheck) {
      const p = path.join(tmpDir, check.file);
      assert.strictEqual(fs.existsSync(p), true, `Missing generated variant: ${check.file}`);
      const meta = await sharp(await fsp.readFile(p)).metadata();
      assert.strictEqual(meta.format, 'webp');
      assert.strictEqual(meta.width, check.expectedWidth);
    }

    // Verify banner preset preserves up to 2400px width without upscaling
    const wideJpg = await sharp({
      create: {
        width: 2200,
        height: 700,
        channels: 3,
        background: { r: 212, g: 175, b: 55 },
      },
    })
      .jpeg()
      .toBuffer();

    assert.strictEqual(isValidImageBuffer(wideJpg), true);
    await processImageBufferToMediaDir(wideJpg, 'hero-banner', {
      preset: 'banner',
      mediaDir: tmpDir,
    });
    const bannerMeta = await sharp(await fsp.readFile(path.join(tmpDir, 'hero-banner.webp'))).metadata();
    assert.strictEqual(bannerMeta.width, 2200);
  } finally {
    await fsp.rm(tmpDir, { recursive: true, force: true, maxRetries: 5, retryDelay: 50 });
  }

  // 4. Cloudinary URL parsing & extraction tests
  assert.strictEqual(
    isCloudinaryUrl('https://res.cloudinary.com/umuyijgu/image/upload/v1796755355/prettyglitz/dtxprwdfsdwh4rta6lnq.png'),
    true
  );
  assert.strictEqual(isCloudinaryUrl('https://api.prettyglitz.in/uploads/media/test.webp'), false);

  const parsed1 = extractCloudinaryAssetKey(
    'https://res.cloudinary.com/umuyijgu/image/upload/v1796755355/prettyglitz/dtxprwdfsdwh4rta6lnq.png'
  );
  assert.deepStrictEqual(parsed1, {
    fileNameLower: 'dtxprwdfsdwh4rta6lnq.png',
    stemLower: 'dtxprwdfsdwh4rta6lnq',
    safeBaseName: 'dtxprwdfsdwh4rta6lnq',
  });

  const parsed2 = extractCloudinaryAssetKey(
    'https://res.cloudinary.com/umuyijgu/image/upload/f_auto,q_auto:good,w_800/v1796755/prettyglitz/My%20Bangle.jpg'
  );
  assert.deepStrictEqual(parsed2, {
    fileNameLower: 'my bangle.jpg',
    stemLower: 'my bangle',
    safeBaseName: 'my-bangle',
  });

  // 5. Pincode shipping tier classification tests
  assert.strictEqual(calculateShippingForState('Tamil Nadu').shippingCharge, 90);
  assert.strictEqual(calculateShippingForState('Puducherry').shippingCharge, 90);
  assert.strictEqual(calculateShippingForState('Pondicherry').shippingCharge, 90);
  assert.strictEqual(calculateShippingForState('Kerala').shippingCharge, 150);
  assert.strictEqual(calculateShippingForState('Karnataka').shippingCharge, 150);
  assert.strictEqual(calculateShippingForState('Andhra Pradesh').shippingCharge, 150);
  assert.strictEqual(calculateShippingForState('Telangana').shippingCharge, 150);
  assert.strictEqual(calculateShippingForState('Delhi').shippingCharge, 250);
  assert.strictEqual(calculateShippingForState('Maharashtra').shippingCharge, 250);
  assert.strictEqual(calculateShippingForState('Uttar Pradesh').shippingCharge, 250);

  // Invalid PIN format rejected cleanly
  const badPin = await lookupPincodeAndShipping('000000', { bypassCache: true });
  assert.strictEqual(badPin.valid, false);

  // Mocked India Post API responses & fallback verification
  const tnRes = await lookupPincodeAndShipping('600001', {
    bypassCache: true,
    fetcher: async () => [{ Status: 'Success', PostOffice: [{ Name: 'Chennai GPO', District: 'Chennai', State: 'Tamil Nadu' }] }],
  });
  assert.strictEqual(tnRes.valid, true);
  assert.strictEqual(tnRes.shippingCharge, 90);
  assert.strictEqual(tnRes.state, 'Tamil Nadu');

  const kaRes = await lookupPincodeAndShipping('560001', {
    bypassCache: true,
    fetcher: async () => [{ Status: 'Success', PostOffice: [{ Name: 'Bengaluru GPO', District: 'Bengaluru', State: 'Karnataka' }] }],
  });
  assert.strictEqual(kaRes.valid, true);
  assert.strictEqual(kaRes.shippingCharge, 150);

  const northRes = await lookupPincodeAndShipping('110001', {
    bypassCache: true,
    fetcher: async () => [{ Status: 'Success', PostOffice: [{ Name: 'New Delhi GPO', District: 'New Delhi', State: 'Delhi' }] }],
  });
  assert.strictEqual(northRes.valid, true);
  assert.strictEqual(northRes.shippingCharge, 250);

  const notFoundRes = await lookupPincodeAndShipping('999999', {
    bypassCache: true,
    fetcher: async () => [{ Status: 'Error', Message: 'No records found' }],
  });
  assert.strictEqual(notFoundRes.valid, false);

  const fallbackRes = await lookupPincodeAndShipping('682001', {
    bypassCache: true,
    fetcher: async () => { throw new Error('Simulated timeout'); },
  });
  assert.strictEqual(fallbackRes.valid, true);
  assert.strictEqual(fallbackRes.shippingCharge, 150);
  assert.strictEqual(fallbackRes.source, 'prefix_fallback');

  // 6. Verify TTL indexes configured cleanly on telemetry & log schemas
  const ttlModels = [
    { model: require('../models/PageVisit'), field: 'lastVisitedAt' },
    { model: require('../models/AnalyticsEvent'), field: 'createdAt' },
    { model: require('../models/Notification'), field: 'createdAt' },
    { model: require('../models/InventoryLog'), field: 'createdAt' },
    { model: require('../models/PaymentTransaction'), field: 'createdAt' },
  ];
  for (const { model, field } of ttlModels) {
    const indexes = model.schema.indexes();
    const hasTtl = indexes.some(([spec, opts]) => spec[field] === 1 && typeof opts?.expireAfterSeconds === 'number');
    assert.strictEqual(hasTtl, true, `Missing TTL index on ${model.modelName}.${field}`);
  }

  // 7. Category orphan protection & alias matching tests
  assert.strictEqual(isDesignerGlassBanglesName('Designer Glass Bangles'), true);
  assert.strictEqual(isDesignerGlassBanglesName('Glass Bangles'), true);
  assert.strictEqual(isDesignerGlassBanglesName('Wedding Bangles'), false);

  const dgbRegex = buildCategoryMatchRegex('Designer Glass Bangles');
  assert.strictEqual(dgbRegex.test('Glass Bangles'), true);
  assert.strictEqual(dgbRegex.test('Designer Glass Bangles'), true);
  assert.strictEqual(dgbRegex.test('Wedding Bangles'), false);

  const allowedSet = new Set(['designer glass bangles', 'glass bangles', 'bangles', 'jumkhas']);
  assert.strictEqual(isProductInAllowedCategory({ category: 'Jumkhas' }, allowedSet), true);
  assert.strictEqual(isProductInAllowedCategory({ category: 'Glass Bangles' }, allowedSet), true);
  assert.strictEqual(isProductInAllowedCategory({ category: 'Artificial Flowers' }, allowedSet), false);
  assert.strictEqual(isProductInAllowedCategory({ category: 'Kids Collections' }, allowedSet), false);
  assert.strictEqual(isProductInAllowedCategory(null, allowedSet), false);

  // 8. International WhatsApp phone normalization & country checks
  assert.strictEqual(isIndiaCountry('India'), true);
  assert.strictEqual(isIndiaCountry('india '), true);
  assert.strictEqual(isIndiaCountry('United States'), false);
  assert.strictEqual(isIndiaCountry('UAE'), false);

  assert.strictEqual(normalizeCustomerMobile('9876543210', '+91'), '9876543210');
  assert.strictEqual(normalizeCustomerMobile('06374418536'), '6374418536');
  assert.strictEqual(normalizeCustomerMobile(' 0 63744-18536 '), '6374418536');
  assert.strictEqual(normalizeCustomerMobile('+91 063744 18536'), '6374418536');
  assert.strictEqual(normalizeCustomerMobile('00 91 63744 18536'), '6374418536');
  assert.strictEqual(normalizeCustomerMobile('+91 9876543210'), '9876543210');
  assert.strictEqual(normalizeCustomerMobile('09876543210', '+91'), '9876543210');
  assert.strictEqual(normalizeCustomerMobile('501234567', '+971'), '+971501234567');
  assert.strictEqual(normalizeCustomerMobile('050 123 4567', '', 'United Arab Emirates'), '+971501234567');
  assert.strictEqual(normalizeCustomerMobile('(415) 555-2671', '', 'United States'), '+14155552671');
  assert.strictEqual(normalizeCustomerMobile('+44 07700 900123'), '+447700900123');
  assert.strictEqual(normalizeCustomerMobile('001 (415) 555-2671'), '+14155552671');
  assert.strictEqual(normalizeCustomerMobile('07700900123', '+44'), '+447700900123');
  assert.strictEqual(normalizeCustomerMobile('+14155552671'), '+14155552671');
  assert.strictEqual(isValidCanonicalMobile('9876543210'), true);
  assert.strictEqual(isValidCanonicalMobile('+14155552671'), true);
  assert.strictEqual(isValidCanonicalMobile('12345'), false);

  assert.strictEqual(toWhatsAppDigits('9876543210'), '919876543210');
  assert.strictEqual(toWhatsAppDigits('+971501234567'), '971501234567');
  assert.strictEqual(formatDisplayPhone('+14155552671'), '+14155552671');
  assert.strictEqual(formatDisplayPhone('9876543210'), '+91 98765 43210');

  // 9. Bulk (> 20 items) shipping tier & packaging unit conversion tests
  assert.strictEqual(computeItemShippingUnits({ packagingType: 'Dozen', packagingQuantity: 1, quantity: 1 }).lineUnits, 1);
  assert.strictEqual(computeItemShippingUnits({ packagingType: 'Dozen', packagingQuantity: 2, quantity: 1 }).lineUnits, 2);
  assert.strictEqual(computeItemShippingUnits({ packagingType: 'Dozen', packagingQuantity: 5, quantity: 4 }).lineUnits, 20);
  assert.strictEqual(computeItemShippingUnits({ packagingType: 'Pieces', packagingQuantity: 32, quantity: 1 }).lineUnits, 3);
  assert.strictEqual(computeItemShippingUnits({ packagingType: 'Pieces', packagingQuantity: 24, quantity: 1 }).lineUnits, 2);
  assert.strictEqual(computeItemShippingUnits({ packagingType: 'Pieces', packagingQuantity: 1, quantity: 1 }).lineUnits, 1);
  assert.strictEqual(computeItemShippingUnits({ packagingType: 'Set', packagingQuantity: 1, quantity: 2 }).lineUnits, 2);
  assert.strictEqual(computeItemShippingUnits({ packagingType: 'Set', packagingQuantity: 2, quantity: 3 }).lineUnits, 6);
  assert.strictEqual(computeItemShippingUnits({ packagingType: '', packagingQuantity: 1, quantity: 1 }).lineUnits, 1);

  const exact20 = calculateCartShippingUnits([
    { packagingType: 'Dozen', packagingQuantity: 5, quantity: 4 }, // 20 units
  ]);
  assert.strictEqual(exact20.totalUnits, 20);
  assert.strictEqual(exact20.isBulkTier, false);

  const over20Mixed = calculateCartShippingUnits([
    { packagingType: 'Dozen', packagingQuantity: 5, quantity: 3 }, // 15 units
    { packagingType: 'Pieces', packagingQuantity: 32, quantity: 2 }, // 3 * 2 = 6 units
  ]);
  assert.strictEqual(over20Mixed.totalUnits, 21);
  assert.strictEqual(over20Mixed.isBulkTier, true);

  // Verify Bulk (> 20) rates per state
  assert.strictEqual(calculateShippingForState('Tamil Nadu', 21).shippingCharge, 120);
  assert.strictEqual(calculateShippingForState('Puducherry', 21).shippingCharge, 120);
  assert.strictEqual(calculateShippingForState('Kerala', 21).shippingCharge, 240);
  assert.strictEqual(calculateShippingForState('Andhra Pradesh', 21).shippingCharge, 240);
  assert.strictEqual(calculateShippingForState('Karnataka', 21).shippingCharge, 240);
  assert.strictEqual(calculateShippingForState('Telangana', 21).shippingCharge, 240);
  assert.strictEqual(calculateShippingForState('Delhi', 21).shippingCharge, 340);
  assert.strictEqual(calculateShippingForState('Maharashtra', 21).shippingCharge, 340);

  // Verify pincode lookup does NOT serve stale standard rate after caching postal meta
  const tnBulk = await lookupPincodeAndShipping('600001', { shippingUnits: 21 });
  assert.strictEqual(tnBulk.valid, true);
  assert.strictEqual(tnBulk.shippingCharge, 120);
  assert.strictEqual(tnBulk.isBulkTier, true);

  // Verify deleted / other categories (Artificial Flowers, Kids Collections, Gift Boxes) use same calculation
  assert.strictEqual(
    computeItemShippingUnits({ category: 'Artificial Flowers', packagingType: 'Pieces', packagingQuantity: 1, quantity: 3 }).lineUnits,
    3
  );
  assert.strictEqual(
    computeItemShippingUnits({ category: 'Kids Collections', packagingType: 'Set', packagingQuantity: 2, quantity: 4 }).lineUnits,
    8
  );
  assert.strictEqual(
    computeItemShippingUnits({ category: 'Artificial Flowers', packagingType: 'Pieces', packagingQuantity: 32, quantity: 1 }).lineUnits,
    3
  );

  // Verify non-India country phone hint takes priority over 10-digit Indian assumption (UK / Indonesia)
  assert.strictEqual(normalizeCustomerMobile('07700900123', '', 'United Kingdom'), '+447700900123');
  assert.strictEqual(normalizeCustomerMobile('08123456789', '', 'Indonesia'), '+628123456789');
  assert.strictEqual(normalizeCustomerMobile('06374418536', '', 'India'), '6374418536');

  // 10. Per-phone OTP sliding rate limiter (max 5 sends per 15 min)
  const testPhoneReq = { body: { mobile: '+91 9876543210' } };
  let blockedStatus = null;
  let blockedBody = null;
  const mockNextRes = () => ({
    headers: {},
    set(k, v) { this.headers[k] = v; },
    status(c) { blockedStatus = c; return this; },
    json(b) { blockedBody = b; return this; },
  });
  for (let i = 0; i < 5; i += 1) {
    let calledNext = false;
    otpSendPhoneLimiter(testPhoneReq, mockNextRes(), () => { calledNext = true; });
    assert.strictEqual(calledNext, true, `Expected send #${i + 1} to pass`);
  }
  let blockedNext = false;
  otpSendPhoneLimiter({ body: { mobile: '09876543210' } }, mockNextRes(), () => { blockedNext = true; });
  assert.strictEqual(blockedNext, false);
  assert.strictEqual(blockedStatus, 429);
  assert.ok(blockedBody?.retryAfter > 0);
  assert.strictEqual(typeof otpVerifyPhoneLimiter, 'function');

  // 11. Slug normalization (dots in names like "raindrops 2.4 combo"), trailing punctuation, non-www origin, OG HTML & Jumkhas color-only sanitization
  assert.strictEqual(slugify('raindrops 2.4 combo'), 'raindrops-24-combo');
  assert.strictEqual(stripTrailingPunctuation('kanmani-bangles.'), 'kanmani-bangles');
  assert.strictEqual(stripTrailingPunctuation('kanmani-bangles...?!'), 'kanmani-bangles');
  assert.strictEqual(getCanonicalProductSlug({ name: 'raindrops 2.4 combo' }), 'raindrops-24-combo');
  assert.strictEqual(stripWwwFromOrigin('https://www.prettyglitz.in/'), 'https://prettyglitz.in');
  assert.strictEqual(stripWwwFromOrigin('https://prettyglitz.in'), 'https://prettyglitz.in');

  const ogHtml = buildOgHtml({
    title: 'Kanmani Bangles | PrettyGlitz',
    description: 'Handcrafted <script>bangles</script>',
    canonicalUrl: 'https://prettyglitz.in/product/kanmani-bangles',
    imageUrl: 'https://api.prettyglitz.in/api/products/og-image/kanmani-bangles.jpg',
    price: 259,
  });
  assert.ok(ogHtml.includes('property="og:url" content="https://prettyglitz.in/product/kanmani-bangles"'));
  assert.ok(ogHtml.includes('property="og:image" content="https://api.prettyglitz.in/api/products/og-image/kanmani-bangles.jpg"'));
  assert.ok(ogHtml.includes('&lt;script&gt;bangles&lt;/script&gt;'));
  assert.ok(!ogHtml.includes('www.prettyglitz.in'));

  const sanitizedJumkhaColors = sanitizeColorVariants(
    [
      {
        colorName: 'Ruby Gold',
        colorCode: '#9B111E',
        images: [{ url: '/uploads/media/j1.webp' }],
        sizes: [{ size: '2.4', stockCount: 5, inStock: true }],
        stockCount: '8',
        inStock: false,
        isDefault: true,
      },
      {
        colorName: 'Emerald Gold',
        colorCode: '#046307',
        images: [{ url: '/uploads/media/j2.webp' }],
        stockCount: 0,
        inStock: true,
      },
    ],
    { allowSizes: false }
  );
  assert.strictEqual(sanitizedJumkhaColors[0].sizes.length, 0);
  assert.strictEqual(sanitizedJumkhaColors[0].stockCount, 8);
  assert.strictEqual(sanitizedJumkhaColors[0].inStock, true);
  assert.strictEqual(sanitizedJumkhaColors[1].stockCount, 0);
  assert.strictEqual(sanitizedJumkhaColors[1].inStock, false);

  // 12. Storefront out-of-stock products sort at bottom preserving display order inside both groups
  const orderedSample = [
    { name: 'OOS First By Order', order: 0, isActive: true, inStock: false },
    { name: 'In Stock 2', order: 1, isActive: true, inStock: true, inStockCount: 3 },
    { name: 'OOS Size Pool', order: 2, isActive: true, inStock: true, sizes: [{ size: '2.4', inStock: false, stockCount: 0 }] },
    { name: 'In Stock 4', order: 3, isActive: true, inStock: true, sizes: [{ size: '2.6', inStock: true, stockCount: 2 }] },
  ];
  assert.strictEqual(isProductAvailableForStorefront(orderedSample[0]), false);
  assert.strictEqual(isProductAvailableForStorefront(orderedSample[2]), false);
  assert.strictEqual(isProductAvailableForStorefront(orderedSample[3]), true);
  const partitioned = partitionInStockFirst(orderedSample);
  assert.deepStrictEqual(
    partitioned.map((p) => p.name),
    ['In Stock 2', 'In Stock 4', 'OOS First By Order', 'OOS Size Pool']
  );

  console.log('All backend tests (media storage, migration, pincode & bulk shipping, DB TTL schemas, category helpers, international phone/country helpers, slug/OG metadata & Jumkhas variants) passed!');
};

runTests().catch((err) => {
  console.error('Test failed:', err);
  process.exit(1);
});
