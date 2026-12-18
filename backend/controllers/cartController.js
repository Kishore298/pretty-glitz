const Cart              = require('../models/Cart');
const Product           = require('../models/Product');
const IdempotencyRecord = require('../models/IdempotencyRecord');
const mongoose          = require('mongoose');
const { getAllowedCategorySet, isProductInAllowedCategory } = require('../utils/categoryHelper');

// ─── Helpers ──────────────────────────────────────────────────────────────────

/**
 * Build a normalised variant key so that each product+size+pieceCount+colorVariantId
 * combination maps to exactly one string. Used for atomic conditional updates.
 */
const buildVariantKey = (productId, size, pieceCount, colorVariantId = null) => {
  const p = productId?.toString() || '';
  const s = size || 'NOSIZE';
  const pc = pieceCount != null ? pieceCount : 'NOCOUNT';
  return (colorVariantId && colorVariantId !== 'NOCOLOR') ? `${p}::${s}::${pc}::${colorVariantId}` : `${p}::${s}::${pc}`;
};

/**
 * Resolve authoritative live unit price and originalPrice from the database record.
 * Client-submitted or previously cached prices are NEVER trusted.
 */
const resolveItemPricing = (
  product,
  { pieceCount = null, colorVariantId = null, colorName = null, sizeVariantId = null, size = null } = {}
) => {
  if (!product) return { price: 0, originalPrice: 0 };

  if (pieceCount != null && Array.isArray(product.pieceCounts) && product.pieceCounts.length > 0) {
    const pc = product.pieceCounts.find((p) => Number(p.count) === Number(pieceCount));
    if (pc && pc.price != null) {
      return {
        price: Number(pc.price),
        originalPrice: pc.originalPrice != null ? Number(pc.originalPrice) : Number(product.originalPrice || 0),
      };
    }
  }

  if (Array.isArray(product.colorVariants) && product.colorVariants.length > 0) {
    let colorVar = null;
    if (colorVariantId) {
      colorVar = (product.colorVariants.id && product.colorVariants.id(colorVariantId)) ||
        product.colorVariants.find((c) => c._id?.toString() === colorVariantId.toString());
    }
    if (!colorVar && colorName) {
      const targetColor = String(colorName).trim().toLowerCase();
      colorVar = product.colorVariants.find((c) => (c.colorName || '').trim().toLowerCase() === targetColor);
    }
    if (colorVar && Array.isArray(colorVar.sizes) && colorVar.sizes.length > 0) {
      const sVar = (sizeVariantId && (
        (colorVar.sizes.id && colorVar.sizes.id(sizeVariantId)) ||
        colorVar.sizes.find((s) => s._id?.toString() === sizeVariantId.toString())
      )) || (size && colorVar.sizes.find((s) => s.size === size));
      if (sVar && sVar.price != null) {
        return {
          price: Number(sVar.price),
          originalPrice: sVar.originalPrice != null ? Number(sVar.originalPrice) : Number(product.originalPrice || 0),
        };
      }
    }
  }

  if (Array.isArray(product.sizes) && product.sizes.length > 0 && (sizeVariantId || size)) {
    const sVar = (sizeVariantId && (
      (product.sizes.id && product.sizes.id(sizeVariantId)) ||
      product.sizes.find((s) => s._id?.toString() === sizeVariantId.toString())
    )) || (size && product.sizes.find((s) => s.size === size));
    if (sVar && typeof sVar.price === 'number' && sVar.price > 0) {
      return {
        price: Number(sVar.price),
        originalPrice: sVar.originalPrice != null ? Number(sVar.originalPrice) : Number(product.originalPrice || 0),
      };
    }
  }

  return {
    price: Number(product.price || 0),
    originalPrice: Number(product.originalPrice || 0),
  };
};

const resolvePrice = (product, pieceCount, opts = {}) =>
  resolveItemPricing(product, { pieceCount, ...opts }).price;

/**
 * Validate a product can be added to cart.
 * Strict check — never treats inStockCount: 0 as a fallback.
 * Checks colorVariants and size-specific inventory where applicable.
 * Returns { ok: true, availableStock, allowedQty, colorVariantId, colorName, sizeVariantId, size, price }
 * or { ok: false, reason }.
 */
const isSizeAvailable = (s) =>
  Boolean(s) && s.inStock !== false && (typeof s.stockCount !== 'number' || s.stockCount > 0);

const POPULATE_PRODUCT_FIELDS =
  'name price originalPrice images inStock inStockCount category subcategoryId packagingType packagingQuantity pieceCounts sizes isActive colorVariants';

const validateStock = (product, requestedQty = 1, colorVariantId = null, sizeVariantId = null, size = null, colorName = null) => {
  if (!product || product.isActive === false || product.inStock === false) {
    return { ok: false, reason: 'Product is not available.' };
  }

  const hasColorVariants = Array.isArray(product.colorVariants) && product.colorVariants.length > 0;
  const hasTopSizes = Array.isArray(product.sizes) && product.sizes.length > 0;

  // 1. If product has color variations, enforce variant stock rules
  if (hasColorVariants) {
    let colorVar = null;
    if (colorVariantId) {
      colorVar = (product.colorVariants.id && product.colorVariants.id(colorVariantId)) ||
                 product.colorVariants.find((c) => c._id?.toString() === colorVariantId.toString());
    }
    if (!colorVar && colorName) {
      const targetColor = String(colorName).trim().toLowerCase();
      colorVar = product.colorVariants.find(
        (c) => (c.colorName || '').trim().toLowerCase() === targetColor
      );
    }
    if (!colorVar && !colorVariantId && !colorName) {
      const isColorOnlyAvail = (c) =>
        Boolean(c) &&
        c.inStock !== false &&
        (Array.isArray(c.sizes) && c.sizes.length > 0
          ? c.sizes.some(isSizeAvailable)
          : (typeof c.stockCount !== 'number' || c.stockCount > 0));
      const def = product.colorVariants.find((c) => c.isDefault);
      colorVar = isColorOnlyAvail(def)
        ? def
        : product.colorVariants.find(isColorOnlyAvail) || def || product.colorVariants[0];
    }

    if (!colorVar) {
      return { ok: false, reason: 'Selected colour variant is not available.' };
    }
    const colorHasInStockSize = Array.isArray(colorVar.sizes) && colorVar.sizes.length > 0 && colorVar.sizes.some(isSizeAvailable);
    if (colorVar.inStock === false && !colorHasInStockSize) {
      return { ok: false, reason: `Colour variant "${colorVar.colorName}" is currently out of stock.` };
    }

    let sizeVar = null;
    if (sizeVariantId) {
      sizeVar = (colorVar.sizes.id && colorVar.sizes.id(sizeVariantId)) ||
                colorVar.sizes.find((s) => s._id?.toString() === sizeVariantId.toString());
    }
    if (!sizeVar && size) {
      sizeVar = colorVar.sizes.find((s) => s.size === size);
    }

    if (sizeVar) {
      if (sizeVar.inStock === false || (typeof sizeVar.stockCount === 'number' && sizeVar.stockCount <= 0)) {
        return { ok: false, reason: `Size ${sizeVar.size} for ${colorVar.colorName} is out of stock.` };
      }
      const available = typeof sizeVar.stockCount === 'number' ? sizeVar.stockCount : 9999;
      const allowed = Math.min(requestedQty, available);
      return {
        ok: true,
        availableStock: available,
        allowedQty: allowed,
        colorVariantId: colorVar._id,
        colorName: colorVar.colorName,
        sizeVariantId: sizeVar._id,
        size: sizeVar.size,
        price: sizeVar.price != null ? sizeVar.price : product.price,
      };
    }

    // Color variant with no nested sizes (e.g. Jumkhas color variants)
    if (Array.isArray(colorVar.sizes) && colorVar.sizes.length > 0 && !colorHasInStockSize) {
      return { ok: false, reason: `Colour variant "${colorVar.colorName}" is currently out of stock.` };
    }
    if (!Array.isArray(colorVar.sizes) || colorVar.sizes.length === 0) {
      if (colorVar.inStock === false || (typeof colorVar.stockCount === 'number' && colorVar.stockCount <= 0)) {
        return { ok: false, reason: `Colour variant "${colorVar.colorName}" is currently out of stock.` };
      }
      if (typeof colorVar.stockCount === 'number') {
        const available = colorVar.stockCount;
        const allowed = Math.min(requestedQty, available);
        return {
          ok: true,
          availableStock: available,
          allowedQty: allowed,
          colorVariantId: colorVar._id,
          colorName: colorVar.colorName,
          sizeVariantId: null,
          size: size || null,
          price: product.price,
        };
      }
    }
    return {
      ok: true,
      availableStock: null,
      allowedQty: requestedQty,
      colorVariantId: colorVar._id,
      colorName: colorVar.colorName,
      sizeVariantId: null,
      size: size || null,
      price: product.price,
    };
  }

  // 2. If product has size-wise stock (e.g. Wedding Bangles, Antique Bangles, Valaikaappu Bangles)
  if (hasTopSizes) {
    if (size) {
      const matchedSize = product.sizes.find((s) => s.size === size);
      if (!matchedSize) {
        return { ok: false, reason: `Size ${size} is currently unavailable.` };
      }
      if (matchedSize.inStock === false || (typeof matchedSize.stockCount === 'number' && matchedSize.stockCount <= 0)) {
        return { ok: false, reason: `Size ${matchedSize.size} is currently out of stock.` };
      }
      const available = typeof matchedSize.stockCount === 'number' ? matchedSize.stockCount : 9999;
      const allowed = Math.min(requestedQty, available);
      return {
        ok: true,
        availableStock: available,
        allowedQty: allowed,
        colorVariantId: null,
        colorName: null,
        sizeVariantId: matchedSize._id || null,
        size: matchedSize.size,
        price: resolvePrice(product, null, { sizeVariantId: matchedSize._id || null, size: matchedSize.size }),
      };
    }
    const firstAvailableSize = product.sizes.find(isSizeAvailable);
    if (!firstAvailableSize) {
      return { ok: false, reason: 'All sizes for this product are currently out of stock.' };
    }
    return {
      ok: true,
      availableStock: typeof firstAvailableSize.stockCount === 'number' ? firstAvailableSize.stockCount : null,
      allowedQty: requestedQty,
      colorVariantId: null,
      colorName: null,
      sizeVariantId: firstAvailableSize._id || null,
      size: firstAvailableSize.size,
      price: resolvePrice(product, null, { sizeVariantId: firstAvailableSize._id || null, size: firstAvailableSize.size }),
    };
  }

  // 3. Standard product stock check
  if (typeof product.inStockCount === 'number') {
    if (product.inStockCount <= 0) {
      return { ok: false, reason: 'Product is out of stock.' };
    }
    const available = product.inStockCount;
    const allowed = Math.min(requestedQty, available);
    return {
      ok: true,
      availableStock: available,
      allowedQty: allowed,
      colorVariantId: null,
      colorName: null,
      sizeVariantId: null,
      size: size || null,
      price: resolvePrice(product),
    };
  }

  // inStockCount not tracked — rely on the boolean flag only.
  return {
    ok: true,
    availableStock: null,
    allowedQty: requestedQty,
    colorVariantId: null,
    colorName: null,
    sizeVariantId: null,
    size: size || null,
    price: resolvePrice(product),
  };
};

/**
 * Filter out any orphaned cart rows whose referenced Product or Category was deleted from DB,
 * and synchronize each item's price with the current authoritative product price in MongoDB.
 */
const sanitizePopulatedCart = async (cartDoc) => {
  if (!cartDoc || !Array.isArray(cartDoc.items)) return cartDoc;
  const originalLen = cartDoc.items.length;
  const allowedCategories = await getAllowedCategorySet();
  const validItems = cartDoc.items.filter(
    (item) =>
      item &&
      item.product &&
      typeof item.product === 'object' &&
      item.product._id &&
      isProductInAllowedCategory(item.product, allowedCategories)
  );

  const plain = typeof cartDoc.toObject === 'function' ? cartDoc.toObject() : { ...cartDoc };
  let hasPriceMismatch = false;

  const syncedItems = validItems.map((item) => {
    const plainItem = typeof item.toObject === 'function' ? item.toObject() : { ...item };
    const livePricing = resolveItemPricing(plainItem.product, {
      pieceCount: plainItem.pieceCount,
      colorVariantId: plainItem.colorVariantId,
      colorName: plainItem.colorName,
      sizeVariantId: plainItem.sizeVariantId,
      size: plainItem.size,
    });
    if (Number(plainItem.price) !== livePricing.price) {
      hasPriceMismatch = true;
    }
    plainItem.price = livePricing.price;
    return plainItem;
  });

  if (cartDoc._id && (validItems.length !== originalLen || hasPriceMismatch)) {
    const validKeys = syncedItems.map((i) => i.variantKey);
    const bulkOps = [];
    if (validItems.length !== originalLen) {
      bulkOps.push({
        updateOne: {
          filter: { _id: cartDoc._id },
          update: { $pull: { items: { variantKey: { $nin: validKeys } } } },
        },
      });
    }
    if (hasPriceMismatch) {
      for (const sItem of syncedItems) {
        bulkOps.push({
          updateOne: {
            filter: { _id: cartDoc._id, 'items.variantKey': sItem.variantKey },
            update: { $set: { 'items.$.price': sItem.price } },
          },
        });
      }
    }
    if (bulkOps.length > 0) {
      Cart.bulkWrite(bulkOps).catch(() => {});
    }
  }

  plain.items = syncedItems;
  return plain;
};

// ─── GET /api/cart ────────────────────────────────────────────────────────────

const getCart = async (req, res) => {
  try {
    const cart = await Cart.findOne({ userId: req.user.userId }).populate(
      'items.product',
      POPULATE_PRODUCT_FIELDS
    );
    const safeCart = cart ? await sanitizePopulatedCart(cart) : { userId: req.user.userId, items: [] };
    return res.status(200).json({ cart: safeCart });
  } catch (err) {
    console.error('[cart] getCart error:', err);
    return res.status(500).json({ message: 'Failed to fetch cart.' });
  }
};

// ─── POST /api/cart/items  (Add single item) ──────────────────────────────────

const addItem = async (req, res) => {
  try {
    const {
      productId,
      size = null,
      pieceCount = null,
      quantity = 1,
      colorVariantId = null,
      colorName = null,
      sizeVariantId = null,
    } = req.body;
    if (!productId) return res.status(400).json({ message: 'productId is required.' });

    const product = await Product.findById(productId);
    const check = validateStock(product, quantity, colorVariantId, sizeVariantId, size, colorName);
    if (!check.ok) return res.status(400).json({ message: check.reason });

    const effectiveColorId = check.colorVariantId || colorVariantId;
    const effectiveColorName = check.colorName || colorName;
    const effectiveSizeId = check.sizeVariantId || sizeVariantId;
    const effectiveSize = check.size || size;

    const variantKey = buildVariantKey(productId, effectiveSize, pieceCount, effectiveColorId);
    const authPrice = resolvePrice(product, pieceCount, {
      colorVariantId: effectiveColorId,
      colorName: effectiveColorName,
      sizeVariantId: effectiveSizeId,
      size: effectiveSize,
    });
    const allowedQty = check.allowedQty;
    const availableStock = check.availableStock;

    // Attempt to increment existing variant without exceeding stock.
    const stockCeil = availableStock ?? 9999;
    let updated = await Cart.findOneAndUpdate(
      {
        userId: req.user.userId,
        'items.variantKey': variantKey,
        'items.quantity': { $lte: stockCeil - allowedQty },
      },
      {
        $inc: { 'items.$.quantity': allowedQty },
        $set: {
          'items.$.price': authPrice,
          'items.$.colorVariantId': effectiveColorId || null,
          'items.$.colorName': effectiveColorName || null,
          'items.$.sizeVariantId': effectiveSizeId || null,
          'items.$.size': effectiveSize || null,
        },
      },
      { returnDocument: 'after' }
    ).populate('items.product', POPULATE_PRODUCT_FIELDS);

    if (!updated) {
      // Variant doesn't exist yet — push it (guarded against duplicate variantKey).
      updated = await Cart.findOneAndUpdate(
        { userId: req.user.userId, 'items.variantKey': { $ne: variantKey } },
        {
          $push: {
            items: {
              product: product._id,
              variantKey,
              colorVariantId: effectiveColorId || null,
              colorName: effectiveColorName || null,
              sizeVariantId: effectiveSizeId || null,
              size: effectiveSize || null,
              pieceCount,
              quantity: allowedQty,
              price: authPrice,
            },
          },
        },
        { returnDocument: 'after', upsert: true }
      ).populate('items.product', POPULATE_PRODUCT_FIELDS);
    }

    return res.status(200).json({ cart: await sanitizePopulatedCart(updated) });
  } catch (err) {
    console.error('[cart] addItem error:', err);
    return res.status(500).json({ message: 'Failed to add item to cart.' });
  }
};

// ─── PUT /api/cart/items/:variantKey  (Update quantity) ───────────────────────

const updateItem = async (req, res) => {
  try {
    const { variantKey } = req.params;
    const { quantity } = req.body;

    if (quantity == null) return res.status(400).json({ message: 'quantity is required.' });

    if (quantity <= 0) {
      // Treat as remove
      const updated = await Cart.findOneAndUpdate(
        { userId: req.user.userId },
        { $pull: { items: { variantKey } } },
        { returnDocument: 'after' }
      ).populate('items.product', POPULATE_PRODUCT_FIELDS);
      return res.status(200).json({ cart: await sanitizePopulatedCart(updated) });
    }

    // Fetch the product to validate stock
    const cartDoc = await Cart.findOne({ userId: req.user.userId, 'items.variantKey': variantKey });
    if (!cartDoc) return res.status(404).json({ message: 'Cart item not found.' });

    const item = cartDoc.items.find((i) => i.variantKey === variantKey);
    const product = await Product.findById(item.product);
    const check = validateStock(product, quantity, item.colorVariantId, item.sizeVariantId, item.size, item.colorName);
    if (!check.ok) return res.status(400).json({ message: check.reason });

    const finalQty = check.availableStock != null
      ? Math.min(quantity, check.availableStock)
      : quantity;
    const authPrice = resolvePrice(product, item.pieceCount, {
      colorVariantId: item.colorVariantId,
      colorName: item.colorName,
      sizeVariantId: item.sizeVariantId,
      size: item.size,
    });

    const updated = await Cart.findOneAndUpdate(
      { userId: req.user.userId, 'items.variantKey': variantKey },
      { $set: { 'items.$.quantity': finalQty, 'items.$.price': authPrice } },
      { returnDocument: 'after' }
    ).populate('items.product', POPULATE_PRODUCT_FIELDS);

    return res.status(200).json({ cart: await sanitizePopulatedCart(updated) });
  } catch (err) {
    console.error('[cart] updateItem error:', err);
    return res.status(500).json({ message: 'Failed to update cart item.' });
  }
};

// ─── DELETE /api/cart/items/:variantKey  (Remove single item) ─────────────────

const removeItem = async (req, res) => {
  try {
    const { variantKey } = req.params;
    const updated = await Cart.findOneAndUpdate(
      { userId: req.user.userId },
      { $pull: { items: { variantKey } } },
      { returnDocument: 'after' }
    ).populate('items.product', POPULATE_PRODUCT_FIELDS);
    return res.status(200).json({ cart: updated ? await sanitizePopulatedCart(updated) : { items: [] } });
  } catch (err) {
    console.error('[cart] removeItem error:', err);
    return res.status(500).json({ message: 'Failed to remove cart item.' });
  }
};

// ─── POST /api/cart/merge  (Idempotent guest→user merge) ──────────────────────

const mergeCart = async (req, res) => {
  const userId = req.user.userId;
  const { guestItems = [], idempotencyKey } = req.body;

  if (!idempotencyKey)
    return res.status(400).json({ message: 'idempotencyKey is required for cart merge.' });

  // 1. Check the durable ledger — return cached result for any retry of any key.
  const existing = await IdempotencyRecord.findOne({
    userId,
    operationType: 'cart_merge',
    idempotencyKey,
  });
  if (existing) {
    if (existing.status === 'completed')
      return res.status(existing.responseStatus).json(existing.responseBody);
    if (existing.status === 'pending')
      return res.status(409).json({ message: 'Merge already in progress. Please retry shortly.' });
  }

  // 2. Reserve the idempotency slot (unique index prevents duplicate concurrent inserts).
  let record;
  try {
    record = await IdempotencyRecord.create({
      userId,
      operationType: 'cart_merge',
      idempotencyKey,
      status: 'pending',
    });
  } catch (dupErr) {
    // Another concurrent request already created the record.
    return res.status(409).json({ message: 'Merge already in progress. Please retry shortly.' });
  }

  const session = await mongoose.startSession();
  try {
    session.startTransaction();

    let userCart = await Cart.findOne({ userId }).session(session);
    if (!userCart) {
      userCart = new Cart({ userId, items: [] });
    }

    // Heal any pre-existing server cart rows whose variant subdoc IDs changed after product edits
    for (const existingItem of userCart.items) {
      if (!existingItem?.product || !existingItem.colorName) continue;
      const liveProd = await Product.findById(existingItem.product).session(session);
      if (liveProd && Array.isArray(liveProd.colorVariants) && liveProd.colorVariants.length > 0) {
        const matchedColor =
          liveProd.colorVariants.find((c) => existingItem.colorVariantId && c._id?.toString() === existingItem.colorVariantId.toString()) ||
          liveProd.colorVariants.find((c) => (c.colorName || '').trim().toLowerCase() === existingItem.colorName.trim().toLowerCase());
        if (matchedColor) {
          existingItem.colorVariantId = matchedColor._id;
          existingItem.colorName = matchedColor.colorName;
          if (existingItem.size && Array.isArray(matchedColor.sizes)) {
            const matchedSize = matchedColor.sizes.find((s) => s.size === existingItem.size);
            if (matchedSize) existingItem.sizeVariantId = matchedSize._id;
          }
          existingItem.variantKey = buildVariantKey(
            liveProd._id,
            existingItem.size || null,
            existingItem.pieceCount ?? null,
            matchedColor._id
          );
        }
      }
    }

    const skipped = [];

    for (const gItem of guestItems) {
      const productId = gItem.product?._id || gItem.product;
      if (!productId) continue;

      const size = gItem.size || null;
      const pieceCount = gItem.pieceCount ?? null;
      const colorVariantId = gItem.colorVariantId || null;
      const sizeVariantId = gItem.sizeVariantId || null;

      const product = await Product.findById(productId).session(session);
      const check = validateStock(product, gItem.quantity || 1, colorVariantId, sizeVariantId, size, gItem.colorName);
      if (!check.ok) { skipped.push({ productId, reason: check.reason }); continue; }

      const effectiveColorId = check.colorVariantId || colorVariantId;
      const effectiveColorName = check.colorName || gItem.colorName;
      const effectiveSizeId = check.sizeVariantId || sizeVariantId;
      const effectiveSize = check.size || size;

      const variantKey = buildVariantKey(productId, effectiveSize, pieceCount, effectiveColorId);
      const authPrice = resolvePrice(product, pieceCount, {
        colorVariantId: effectiveColorId,
        colorName: effectiveColorName,
        sizeVariantId: effectiveSizeId,
        size: effectiveSize,
      });
      const gQty = gItem.quantity || 1;
      const stockCeil = check.availableStock ?? 9999;

      const idx = userCart.items.findIndex((i) => i.variantKey === variantKey);
      if (idx >= 0) {
        const combined = userCart.items[idx].quantity + gQty;
        userCart.items[idx].quantity = Math.min(combined, stockCeil);
        userCart.items[idx].price = authPrice; // refresh to live price
        userCart.items[idx].colorVariantId = effectiveColorId || userCart.items[idx].colorVariantId || null;
        userCart.items[idx].colorName = effectiveColorName || userCart.items[idx].colorName || null;
        userCart.items[idx].sizeVariantId = effectiveSizeId || userCart.items[idx].sizeVariantId || null;
        userCart.items[idx].size = effectiveSize || userCart.items[idx].size || null;
      } else {
        userCart.items.push({
          product: product._id,
          variantKey,
          colorVariantId: effectiveColorId || null,
          colorName: effectiveColorName || null,
          sizeVariantId: effectiveSizeId || null,
          size: effectiveSize || null,
          pieceCount,
          quantity: Math.min(gQty, stockCeil),
          price: authPrice,
        });
      }
    }

    await userCart.save({ session });

    const populated = await Cart.findById(userCart._id)
      .populate('items.product', POPULATE_PRODUCT_FIELDS)
      .session(session);

    const responsePayload = {
      cart:         await sanitizePopulatedCart(populated),
      mergedCount:  guestItems.length - skipped.length,
      skipped,
    };

    // 3. Mark ledger record as completed (inside same transaction).
    record.status         = 'completed';
    record.responseStatus = 200;
    record.responseBody   = responsePayload;
    await record.save({ session });

    await session.commitTransaction();
    session.endSession();

    return res.status(200).json(responsePayload);
  } catch (err) {
    await session.abortTransaction();
    session.endSession();
    // Roll back the pending record so the client can retry with the same key.
    await IdempotencyRecord.deleteOne({ _id: record._id }).catch(() => {});
    console.error('[cart] mergeCart error:', err);
    return res.status(500).json({ message: 'Failed to merge cart. Please try again.' });
  }
};

// ─── DELETE /api/cart  (Clear entire cart) ────────────────────────────────────

const clearCart = async (req, res) => {
  try {
    await Cart.findOneAndUpdate(
      { userId: req.user.userId },
      { $set: { items: [] } },
      { returnDocument: 'after' }
    );
    return res.status(200).json({ message: 'Cart cleared.' });
  } catch (err) {
    console.error('[cart] clearCart error:', err);
    return res.status(500).json({ message: 'Failed to clear cart.' });
  }
};

// ─── POST /api/cart/validate (Public cart stock check for guests & auth users) ─
const validateCartStock = async (req, res) => {
  try {
    const { items } = req.body;
    if (!Array.isArray(items)) {
      return res.status(400).json({ message: 'items array is required' });
    }

    const uniqueIds = [
      ...new Set(
        items
          .map((it) => it.productId || it.product?._id || it.product)
          .filter((id) => id && mongoose.Types.ObjectId.isValid(id))
          .map((id) => id.toString())
      ),
    ];
    const prodDocs = uniqueIds.length > 0 ? await Product.find({ _id: { $in: uniqueIds } }) : [];
    const prodMap = new Map(prodDocs.map((p) => [p._id.toString(), p]));

    const results = [];
    let allValid = true;

    for (const item of items) {
      const productId = item.productId || item.product?._id || item.product;
      if (!productId) continue;

      const product = prodMap.get(productId.toString());

      if (!product || product.isActive === false || product.inStock === false) {
        results.push({
          variantKey: item.variantKey,
          productId,
          isAvailable: false,
          isStockTracked: false,
          availableStock: 0,
          allowedQty: 0,
          currentPrice: 0,
          reason: !product || product.isActive === false
            ? 'This product is no longer available.'
            : `"${product.name}" is currently out of stock.`,
        });
        allValid = false;
        continue;
      }

      const check = validateStock(
        product,
        item.quantity || 1,
        item.colorVariantId,
        item.sizeVariantId,
        item.size,
        item.colorName
      );

      const livePricing = resolveItemPricing(product, {
        pieceCount: item.pieceCount,
        colorVariantId: item.colorVariantId,
        colorName: item.colorName,
        sizeVariantId: item.sizeVariantId,
        size: item.size,
      });

      if (!check.ok) {
        results.push({
          variantKey: item.variantKey,
          productId,
          isAvailable: false,
          isStockTracked: check.availableStock != null,
          availableStock: check.availableStock || 0,
          allowedQty: 0,
          currentPrice: livePricing.price,
          currentOriginalPrice: livePricing.originalPrice,
          reason: check.reason,
        });
        allValid = false;
      } else {
        const isTracked = typeof check.availableStock === 'number';
        const allowedQty = isTracked ? Math.min(item.quantity || 1, check.availableStock) : (item.quantity || 1);
        const exceedsStock = isTracked && (item.quantity || 1) > check.availableStock;

        if (exceedsStock) {
          allValid = false;
        }

        results.push({
          variantKey: item.variantKey,
          productId,
          isAvailable: true,
          isStockTracked: isTracked,
          availableStock: isTracked ? check.availableStock : null,
          allowedQty,
          currentPrice: livePricing.price,
          currentOriginalPrice: livePricing.originalPrice,
          reason: exceedsStock ? `Only ${check.availableStock} available` : '',
        });
      }
    }

    return res.status(200).json({
      isValid: allValid,
      items: results,
    });
  } catch (err) {
    console.error('[cart] validateCartStock error:', err);
    return res.status(500).json({ message: 'Failed to validate cart stock.' });
  }
};

module.exports = { getCart, addItem, updateItem, removeItem, mergeCart, clearCart, validateCartStock };
