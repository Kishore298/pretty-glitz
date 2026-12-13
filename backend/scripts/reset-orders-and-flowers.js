/**
 * Migration / Maintenance Script:
 * 1. Restores deducted stock for all un-restored orders using inventoryService.processOrderRestoration
 * 2. Deletes all existing Order records (and related PaymentTransaction / order Notifications)
 * 3. Replaces Artificial Flowers subcategories with:
 *    Strings, Center Clip String, Center Clips, Jada Billa, Kemp
 * 4. Deletes all existing Artificial Flowers products and inserts 4 new products per subcategory
 *    (with length sizes 8–32 inch for Strings & Center Clip String; quantity-only for Center Clips, Jada Billa, Kemp)
 *
 * Usage: node backend/scripts/reset-orders-and-flowers.js
 */
const path = require('path');
require('dotenv').config({ path: path.join(__dirname, '..', '.env') });
const mongoose = require('mongoose');
const connectDB = require('../config/db');
const Order = require('../models/Order');
const Product = require('../models/Product');
const Subcategory = require('../models/Subcategory');
const PaymentTransaction = require('../models/PaymentTransaction');
const Notification = require('../models/Notification');
const { processOrderRestoration } = require('../services/inventoryService');
const InventoryLog = require('../models/InventoryLog');

const FLOWER_SUBCATEGORIES = [
  { name: 'Strings', order: 0 },
  { name: 'Center Clip String', order: 1 },
  { name: 'Center Clips', order: 2 },
  { name: 'Jada Billa', order: 3 },
  { name: 'Kemp', order: 4 },
];

const FLOWER_INCH_SIZES = ['8 inch', '12 inch', '16 inch', '24 inch', '32 inch'].map((sz, idx) => ({
  size: sz,
  order: idx,
  inStock: true,
  stockCount: 20,
}));

const FLOWER_PRODUCTS_BY_SUB = {
  Strings: [
    {
      name: 'Classic Jasmine Pearl String',
      description: 'Material: Handcrafted Artificial Jasmine Buds & Pearls\nStyle: Traditional South Indian Hair Veni String\nFinish: Flexible, lightweight, reusable bridal string',
      price: 249,
      originalPrice: 349,
    },
    {
      name: 'Bridal Mogra Hair String',
      description: 'Material: Dense Artificial Mogra Buds\nStyle: Full Bridal Braid & Bun Wrap\nFinish: Soft realistic petals for weddings & festive wear',
      price: 299,
      originalPrice: 399,
    },
    {
      name: 'Golden Zari Floral String',
      description: 'Material: Fabric Jasmine Petals with Gold Zari Accents\nStyle: Festive Hair String\nFinish: Neat thread binding for secure pinning',
      price: 279,
      originalPrice: 379,
    },
    {
      name: 'Rose Petal Mogra String',
      description: 'Material: Artificial Rose Buds & White Jasmine\nStyle: Classic Temple & Reception Braid String\nFinish: Long-lasting washable design',
      price: 319,
      originalPrice: 429,
    },
  ],
  'Center Clip String': [
    {
      name: 'Royal Temple Center Clip String',
      description: 'Material: Faux Jasmine & Matte Temple Center Motif\nStyle: Ready-to-clip Center Clip Veni String\nFinish: Easy alligator/tic-tac clip attachment in center',
      price: 349,
      originalPrice: 449,
    },
    {
      name: 'Mogra Lakshmi Center Clip String',
      description: 'Material: Artificial Mogra Buds with Gold Lakshmi Center Clip\nStyle: Bridal & Half-Saree Hair Styling\nFinish: Durable reusable floral strand',
      price: 399,
      originalPrice: 499,
    },
    {
      name: 'Bridal Stone Center Clip String',
      description: 'Material: Pearl Flower String with AD Stone Center Clip\nStyle: Reception & Muhurtham Braid String\nFinish: Sparkling stone center piece with flexible ends',
      price: 429,
      originalPrice: 549,
    },
    {
      name: 'Gold Pearl Center Clip String',
      description: 'Material: Layered Pearl Buds & Gold Beaded Center Clip\nStyle: Classic Festive Hair String\nFinish: Easy snap-on center clip for quick styling',
      price: 369,
      originalPrice: 479,
    },
  ],
  'Center Clips': [
    {
      name: 'Rose Cluster Center Clip',
      description: 'Material: Silk Finish Artificial Roses\nStyle: Decorative Hair Center Clip\nFinish: Gentle grip clip ideal for half-updos and braids',
      price: 179,
      originalPrice: 249,
    },
    {
      name: 'Jasmine Pearl Center Clip',
      description: 'Material: Artificial Jasmine Florets & Faux Pearls\nStyle: Traditional Floral Center Clip\nFinish: Lightweight everyday & festive accessory',
      price: 159,
      originalPrice: 229,
    },
    {
      name: 'Temple Floral Center Clip',
      description: 'Material: Artificial Floral Motif with Gold Foil Accent\nStyle: Classical Dance & Puja Center Clip\nFinish: Firm hold clasp',
      price: 199,
      originalPrice: 269,
    },
    {
      name: 'Velvet Rose Bridal Clip',
      description: 'Material: Rich Velvet Finish Petals & Gold Buds\nStyle: Statement Floral Center Clip\nFinish: Smooth satin-wrapped clip base',
      price: 219,
      originalPrice: 299,
    },
  ],
  'Jada Billa': [
    {
      name: 'Bridal Floral Jada Billa',
      description: 'Material: Antique Matte Finish & Faux Floral Borders\nStyle: Traditional South Indian Braid Jada Billa\nFinish: Easy hook & loop pinning along plait',
      price: 499,
      originalPrice: 649,
    },
    {
      name: 'Traditional Jasmine Jada Billa',
      description: 'Material: Faux Jasmine Rings & Temple Gold Center\nStyle: Muhurtham Braid Ornament\nFinish: Lightweight comfortable bridal wear',
      price: 549,
      originalPrice: 699,
    },
    {
      name: 'Gold Coin Temple Jada Billa',
      description: 'Material: Gold-Toned Kasu Accents & Floral Petals\nStyle: Bharatanatyam & Bridal Jada Billa\nFinish: Rich heritage look',
      price: 579,
      originalPrice: 749,
    },
    {
      name: 'Pearl Rose Jada Billa',
      description: 'Material: Micro Pearls & Artificial Rose Accent\nStyle: Elegant Reception Braid Billa\nFinish: Secure rear hair pin loops',
      price: 529,
      originalPrice: 689,
    },
  ],
  Kemp: [
    {
      name: 'Antique Ruby Kemp Hair Pin',
      description: 'Material: Authentic Matte Gold Finish & Synthetic Ruby Kemp Stones\nStyle: Traditional Hair Ornament\nFinish: Classic bridal & dance hair accessory',
      price: 329,
      originalPrice: 449,
    },
    {
      name: 'Temple Peacock Kemp Clip',
      description: 'Material: Green & Pink Kemp Stones in Matte Polish\nStyle: Sacred Peacock Hair Accent\nFinish: Lightweight hair clip backing',
      price: 379,
      originalPrice: 499,
    },
    {
      name: 'Bridal Lakshmi Kemp Brooch',
      description: 'Material: Hand-Set Kemp Stones & Pearl Drops\nStyle: Veni Centerpiece / Jada Kemp\nFinish: Fine South Indian temple artistry',
      price: 449,
      originalPrice: 599,
    },
    {
      name: 'Traditional Sun & Moon Kemp Set',
      description: 'Material: Matte Gold Alloy with Classic Kemp Work\nStyle: Surya & Chandra Hair Kemp Accent\nFinish: Ideal for weddings and Classical dance',
      price: 419,
      originalPrice: 549,
    },
  ],
};

async function run() {
  await connectDB();

  console.log('--- 1. Restoring stock for existing orders ---');
  const existingOrders = await Order.find({}).sort({ createdAt: 1 });
  let restoredCount = 0;
  for (const order of existingOrders) {
    if (!order.stockDeducted || order.stockRestored) continue;

    // First run standard restoration (records logs for items matched by ID or top-level size)
    const res = await processOrderRestoration({
      orderId: order.orderId,
      admin: { username: 'SystemResetScript' },
      reason: 'Full order cleanup stock restoration',
    });
    const restoredIds = new Set(
      (res.restored || []).map((l) => `${l.productId}::${l.colorName || ''}::${l.size || ''}`.toLowerCase())
    );
    restoredCount += res.restored?.length || 0;

    // Handle colorVariant items whose subdocument _ids changed after order creation (fallback by colorName + size)
    for (const item of order.items || []) {
      if (!item.product) continue;
      const product = await Product.findById(item.product);
      if (!product || !Array.isArray(product.colorVariants) || product.colorVariants.length === 0) continue;

      const fallbackKey = `${product._id}::${item.colorName || ''}::${item.size || ''}`.toLowerCase();
      if (restoredIds.has(fallbackKey)) continue;

      const cVar =
        product.colorVariants.find((c) => item.colorVariantId && c._id?.toString() === item.colorVariantId.toString()) ||
        product.colorVariants.find((c) => item.colorName && c.colorName?.toLowerCase() === item.colorName.toLowerCase());
      if (!cVar || !Array.isArray(cVar.sizes)) continue;

      const sObj =
        cVar.sizes.find((s) => item.sizeVariantId && s._id?.toString() === item.sizeVariantId.toString()) ||
        cVar.sizes.find((s) => item.size && s.size === item.size);
      if (!sObj || typeof sObj.stockCount !== 'number') continue;

      const previousStock = sObj.stockCount;
      const updatedStock = previousStock + (Number(item.quantity) || 1);
      sObj.stockCount = updatedStock;
      sObj.inStock = updatedStock > 0;
      cVar.inStock = cVar.sizes.some((s) => s.inStock && (typeof s.stockCount !== 'number' || s.stockCount > 0));
      product.inStock = product.colorVariants.some((c) => c.inStock);
      product.stockVersion = (product.stockVersion || 0) + 1;
      await product.save();

      await InventoryLog.create({
        productId: product._id,
        productName: product.name,
        category: product.category,
        subcategoryId: product.subcategoryId || null,
        variantType: 'COLOR_SIZE',
        colorVariantId: cVar._id,
        sizeVariantId: sObj._id,
        colorName: cVar.colorName,
        size: sObj.size,
        previousStock,
        updatedStock,
        quantityChanged: Number(item.quantity) || 1,
        operation: 'ORDER_CANCEL_RESTORE',
        source: 'ORDER_CANCEL_RESTORE',
        reason: `Full order cleanup stock restoration (fallback) (#${order.orderId})`,
        referenceId: order.orderId,
        adminUsername: 'SystemResetScript',
      });
      restoredCount += 1;
      console.log(`  Restored via fallback: ${order.orderId} -> ${product.name} [${cVar.colorName}/${sObj.size}] (${previousStock} -> ${updatedStock})`);
    }
  }
  console.log(`Processed ${existingOrders.length} orders; restored ${restoredCount} item stock entries.`);

  console.log('--- 2. Deleting existing orders & order payment/notification records ---');
  const [deletedOrders, deletedTx, deletedNotifs] = await Promise.all([
    Order.deleteMany({}),
    PaymentTransaction.deleteMany({}),
    Notification.deleteMany({ type: { $in: ['NEW_ORDER_REQUEST', 'ORDER_UPDATE', 'PAYMENT_REFUND_ALERT'] } }),
  ]);
  console.log(
    `Deleted orders: ${deletedOrders.deletedCount}, transactions: ${deletedTx.deletedCount}, order notifications: ${deletedNotifs.deletedCount}`
  );

  console.log('--- 3. Replacing Artificial Flowers subcategories ---');
  await Subcategory.deleteMany({ category: /^artificial\s+flowers$/i });
  const createdSubs = await Subcategory.insertMany(
    FLOWER_SUBCATEGORIES.map((s) => ({
      name: s.name,
      category: 'Artificial Flowers',
      order: s.order,
      bannerImage: '',
    }))
  );
  const subByName = new Map(createdSubs.map((s) => [s.name, s]));
  console.log('Created subcategories:', createdSubs.map((s) => s.name).join(', '));

  console.log('--- 4. Deleting existing Artificial Flowers products & inserting 4 per subcategory ---');
  const deletedFlowers = await Product.deleteMany({ category: /^artificial\s+flowers$/i });
  console.log(`Deleted existing Artificial Flowers products: ${deletedFlowers.deletedCount}`);

  const docsToInsert = [];
  let globalOrder = 0;
  for (const subMeta of FLOWER_SUBCATEGORIES) {
    const subDoc = subByName.get(subMeta.name);
    const hasInchSizes = subMeta.name === 'Strings' || subMeta.name === 'Center Clip String';
    const items = FLOWER_PRODUCTS_BY_SUB[subMeta.name] || [];
    for (const item of items) {
      docsToInsert.push({
        name: item.name,
        description: item.description,
        price: item.price,
        originalPrice: item.originalPrice,
        category: 'Artificial Flowers',
        subcategoryId: subDoc._id,
        packagingType: 'Pieces',
        packagingQuantity: 1,
        images: [],
        colorVariants: [],
        sizes: hasInchSizes ? FLOWER_INCH_SIZES : [],
        pieceCounts: [],
        isActive: true,
        inStock: true,
        inStockCount: hasInchSizes ? null : 20,
        order: globalOrder++,
      });
    }
  }

  const inserted = await Product.insertMany(docsToInsert);
  console.log(`Inserted ${inserted.length} new Artificial Flowers products (4 per subcategory).`);
}

run()
  .then(async () => {
    await mongoose.disconnect();
    console.log('Done.');
    process.exit(0);
  })
  .catch(async (err) => {
    console.error('Migration failed:', err);
    try {
      await mongoose.disconnect();
    } catch {}
    process.exit(1);
  });
