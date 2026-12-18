const crypto = require('crypto');
const mongoose = require('mongoose');
const Order = require('../models/Order');
const Product = require('../models/Product');
const Cart = require('../models/Cart');
const InventoryLog = require('../models/InventoryLog');
const Notification = require('../models/Notification');
const PaymentTransaction = require('../models/PaymentTransaction');
const { sendPushToAllAdmins } = require('./pushService');
const { sendFcmToCustomer } = require('./firebaseService');
const { emitToAdmin } = require('../config/socket');
const whatsappService = require('./whatsappService');
const razorpayService = require('./razorpayService');
const { getShippingConfig, calculateCartShippingUnits } = require('./shippingService');

/**
 * Generates sequential yearly Order IDs in `PG-YYYY-0000` format (starting at 0001).
 * Automatically reclaims the lowest deleted/missing slot if an order is deleted from DB.
 */
const generateOrderId = async () => {
  const year = new Date().getFullYear();
  const prefix = `PG-${year}-`;
  const regex = new RegExp(`^PG-${year}-(\\d+)$`);

  const existing = await Order.find({ orderId: { $regex: regex } })
    .select('orderId -_id')
    .lean();

  const usedNumbers = new Set();
  for (const doc of existing) {
    const match = String(doc.orderId || '').match(regex);
    if (match) {
      const num = parseInt(match[1], 10);
      if (!Number.isNaN(num) && num >= 1) {
        usedNumbers.add(num);
      }
    }
  }

  let nextNum = 1;
  while (usedNumbers.has(nextNum)) {
    nextNum += 1;
  }

  const padded = String(nextNum).padStart(4, '0');
  return `${prefix}${padded}`;
};

/**
 * Validates all cart items directly against MongoDB Product documents,
 * resolves authoritative unit prices (ignoring any client-supplied prices),
 * and verifies live stock availability prior to opening payment checkout.
 */
const resolveAuthoritativeCart = async (rawItems = [], { shippingRupees = 0, shippingConfig = null } = {}) => {
  if (!Array.isArray(rawItems) || rawItems.length === 0) {
    throw new Error('Order must contain at least one item.');
  }

  const productIds = [];
  for (const rawItem of rawItems) {
    const productId = rawItem.productId || rawItem.product?._id || rawItem.product;
    if (!productId || !mongoose.Types.ObjectId.isValid(productId)) {
      throw new Error('Invalid product reference in cart.');
    }
    productIds.push(productId.toString());
  }

  const uniqueProductIds = [...new Set(productIds)];
  const prodDocs = await Product.find({ _id: { $in: uniqueProductIds } });
  const prodMap = new Map(prodDocs.map((doc) => [doc._id.toString(), doc]));

  const resolvedItems = [];
  const shippingUnitInputs = [];
  const variantBucketTotals = new Map();

  for (const rawItem of rawItems) {
    const productId = (rawItem.productId || rawItem.product?._id || rawItem.product).toString();
    const quantity = Math.max(1, parseInt(rawItem.quantity, 10) || 1);
    const prodDoc = prodMap.get(productId);
    if (!prodDoc || prodDoc.isActive === false) {
      throw new Error(`"${rawItem.name || 'Item'}" is no longer available.`);
    }
    if (prodDoc.inStock === false) {
      throw new Error(`"${prodDoc.name}" is currently out of stock.`);
    }

    let authoritativePrice = Number(prodDoc.price);
    let resolvedColorVariantId = null;
    let resolvedColorName = null;
    let resolvedSizeVariantId = null;
    let resolvedSize = rawItem.size || null;
    let resolvedPieceCount = rawItem.pieceCount ? Number(rawItem.pieceCount) : null;
    let resolvedImage = rawItem.image || prodDoc.images?.[0]?.url || '';
    let stockBucketKey = `${productId}::SIMPLE`;
    let stockLimit = typeof prodDoc.inStockCount === 'number' ? prodDoc.inStockCount : null;
    let stockLabel = `"${prodDoc.name}"`;

    // 1. Validate Colour + Size or Standalone Size variant
    if (Array.isArray(prodDoc.colorVariants) && prodDoc.colorVariants.length > 0) {
      if (!rawItem.colorVariantId && !rawItem.colorName) {
        throw new Error(`Please select a colour for "${prodDoc.name}".`);
      }

      let colorVar = null;
      if (rawItem.colorVariantId) {
        colorVar = prodDoc.colorVariants.id?.(rawItem.colorVariantId) ||
          prodDoc.colorVariants.find((c) => c._id?.toString() === rawItem.colorVariantId.toString());
      }
      if (!colorVar && rawItem.colorName) {
        const targetName = String(rawItem.colorName).trim().toLowerCase();
        colorVar = prodDoc.colorVariants.find(
          (c) => (c.colorName || '').trim().toLowerCase() === targetName
        );
      }

      if (!colorVar) {
        throw new Error(`Selected colour variant is no longer available for "${prodDoc.name}".`);
      }
      if (colorVar.inStock === false) {
        throw new Error(`Colour "${colorVar.colorName}" for "${prodDoc.name}" is currently out of stock.`);
      }

      resolvedColorVariantId = colorVar._id;
      resolvedColorName = colorVar.colorName;
      if (colorVar.images?.[0]?.url) {
        resolvedImage = colorVar.images[0].url;
      }

      if (Array.isArray(colorVar.sizes) && colorVar.sizes.length > 0) {
        const sizeVar = rawItem.sizeVariantId
          ? colorVar.sizes.id?.(rawItem.sizeVariantId) ||
            colorVar.sizes.find((s) => s._id?.toString() === rawItem.sizeVariantId.toString() || s.size === rawItem.size)
          : colorVar.sizes.find((s) => s.size === rawItem.size);

        if (!sizeVar) {
          throw new Error(`Selected size "${rawItem.size || 'N/A'}" is not available for "${prodDoc.name}".`);
        }
        if (sizeVar.inStock === false) {
          throw new Error(`Size "${sizeVar.size}" (${colorVar.colorName}) is currently out of stock.`);
        }

        resolvedSizeVariantId = sizeVar._id;
        resolvedSize = sizeVar.size;
        stockBucketKey = `${productId}::${colorVar._id.toString()}::${sizeVar._id?.toString() || sizeVar.size}`;
        stockLimit = typeof sizeVar.stockCount === 'number' ? sizeVar.stockCount : null;
        stockLabel = `"${prodDoc.name}" (${colorVar.colorName} - Size ${sizeVar.size})`;
        if (typeof sizeVar.price === 'number' && sizeVar.price > 0) {
          authoritativePrice = sizeVar.price;
        }
      } else {
        stockBucketKey = `${productId}::${colorVar._id.toString()}::NOSIZE`;
        stockLimit = typeof colorVar.stockCount === 'number' ? colorVar.stockCount : null;
        stockLabel = `"${prodDoc.name}" (${colorVar.colorName})`;
      }
    } else if (Array.isArray(prodDoc.sizes) && prodDoc.sizes.length > 0) {
      if (!rawItem.size && !rawItem.sizeVariantId) {
        throw new Error(`Please select a size for "${prodDoc.name}".`);
      }
      const matchedSize = prodDoc.sizes.find(
        (s) => s.size === rawItem.size || (rawItem.sizeVariantId && s._id?.toString() === rawItem.sizeVariantId.toString())
      );
      if (!matchedSize) {
        throw new Error(`Size "${rawItem.size || 'N/A'}" is no longer available for "${prodDoc.name}".`);
      }
      if (matchedSize.inStock === false) {
        throw new Error(`Size "${matchedSize.size}" of "${prodDoc.name}" is currently out of stock.`);
      }
      resolvedSizeVariantId = matchedSize._id || null;
      resolvedSize = matchedSize.size;
      stockBucketKey = `${productId}::NOSIZE_COLOR::${matchedSize.size}`;
      stockLimit = typeof matchedSize.stockCount === 'number' ? matchedSize.stockCount : null;
      stockLabel = `"${prodDoc.name}" (Size ${matchedSize.size})`;
      if (typeof matchedSize.price === 'number' && matchedSize.price > 0) {
        authoritativePrice = matchedSize.price;
      }
    }

    const totalBucketQty = (variantBucketTotals.get(stockBucketKey) || 0) + quantity;
    variantBucketTotals.set(stockBucketKey, totalBucketQty);
    if (typeof stockLimit === 'number' && stockLimit < totalBucketQty) {
      throw new Error(`Insufficient stock for ${stockLabel}. Only ${stockLimit} available.`);
    }

    // 2. Apply authoritative piece-count pricing if selected & defined
    if (resolvedPieceCount && Array.isArray(prodDoc.pieceCounts) && prodDoc.pieceCounts.length > 0) {
      const pcEntry = prodDoc.pieceCounts.find((pc) => Number(pc.count) === resolvedPieceCount);
      if (pcEntry && typeof pcEntry.price === 'number' && pcEntry.price > 0) {
        authoritativePrice = pcEntry.price;
      }
    }

    if (!Number.isFinite(authoritativePrice) || authoritativePrice <= 0) {
      throw new Error(`Invalid pricing configuration for "${prodDoc.name}".`);
    }

    resolvedItems.push({
      product: prodDoc._id,
      name: prodDoc.name,
      price: authoritativePrice,
      quantity,
      colorVariantId: resolvedColorVariantId,
      colorName: resolvedColorName,
      sizeVariantId: resolvedSizeVariantId,
      size: resolvedSize,
      pieceCount: resolvedPieceCount,
      image: resolvedImage,
      variantKey: rawItem.variantKey || '',
    });

    shippingUnitInputs.push({
      product: prodDoc,
      name: prodDoc.name,
      category: prodDoc.category,
      packagingType: prodDoc.packagingType || '',
      packagingQuantity: prodDoc.packagingQuantity || 1,
      pieceCount: resolvedPieceCount,
      quantity,
    });
  }

  const resolvedConfig = shippingConfig || (await getShippingConfig());
  const shippingUnitsSummary = calculateCartShippingUnits(shippingUnitInputs, resolvedConfig);

  const subtotalRupees = resolvedItems.reduce((sum, it) => sum + it.price * it.quantity, 0);
  const safeShippingRupees = Math.max(0, Number(shippingRupees) || 0);
  const totalAmountRupees = subtotalRupees + safeShippingRupees;
  const amountPaise = Math.round(totalAmountRupees * 100);

  return {
    items: resolvedItems,
    subtotalRupees,
    shippingRupees: safeShippingRupees,
    totalAmountRupees,
    amountPaise,
    shippingUnits: shippingUnitsSummary.totalUnits,
    isBulkShippingTier: shippingUnitsSummary.isBulkTier,
    shippingUnitsSummary,
  };
};

/**
 * Checks stock levels after deduction and marks product/variant out of stock if 0.
 */
const checkAndUpdateOutOfStock = async (productId) => {
  try {
    const product = await Product.findById(productId);
    if (!product) return;
    let modified = false;

    if (Array.isArray(product.colorVariants) && product.colorVariants.length > 0) {
      let anyVariantInStock = false;
      product.colorVariants.forEach((cVar) => {
        if (Array.isArray(cVar.sizes) && cVar.sizes.length > 0) {
          let anySizeInStock = false;
          cVar.sizes.forEach((s) => {
            if (typeof s.stockCount === 'number' && s.stockCount <= 0 && s.inStock) {
              s.inStock = false;
              modified = true;
            }
            if (s.inStock !== false && (typeof s.stockCount !== 'number' || s.stockCount > 0)) {
              anySizeInStock = true;
            }
          });
          if (anySizeInStock && !cVar.inStock) {
            cVar.inStock = true;
            modified = true;
          } else if (!anySizeInStock && cVar.inStock) {
            cVar.inStock = false;
            modified = true;
          }
        } else if (typeof cVar.stockCount === 'number') {
          const shouldBeInStock = cVar.stockCount > 0;
          if (cVar.inStock !== shouldBeInStock) {
            cVar.inStock = shouldBeInStock;
            modified = true;
          }
        }
        if (cVar.inStock) anyVariantInStock = true;
      });
      if (anyVariantInStock && !product.inStock) {
        product.inStock = true;
        modified = true;
      } else if (!anyVariantInStock && product.inStock) {
        product.inStock = false;
        modified = true;
      }
    } else if (Array.isArray(product.sizes) && product.sizes.length > 0) {
      let anySizeInStock = false;
      product.sizes.forEach((s) => {
        if (typeof s.stockCount === 'number' && s.stockCount <= 0 && s.inStock) {
          s.inStock = false;
          modified = true;
        }
        if (s.inStock !== false && (typeof s.stockCount !== 'number' || s.stockCount > 0)) {
          anySizeInStock = true;
        }
      });
      if (anySizeInStock && !product.inStock) {
        product.inStock = true;
        modified = true;
      } else if (!anySizeInStock && product.inStock) {
        product.inStock = false;
        modified = true;
      }
    } else if (typeof product.inStockCount === 'number' && product.inStockCount <= 0 && product.inStock) {
      product.inStock = false;
      modified = true;
    }

    if (modified) {
      await product.save();
      if (!product.inStock) {
        try {
          emitToAdmin('product_out_of_stock', {
            productId: product._id,
            name: product.name,
            category: product.category,
          });
          await Notification.create({
            type: 'STOCK_ALERT',
            title: 'Out of Stock Alert',
            message: `Product "${product.name}" is now OUT OF STOCK.`,
            data: { productId: product._id },
            read: false,
          });
          sendPushToAllAdmins({
            title: `⚠️ Out of Stock: ${product.name}`,
            body: `Product "${product.name}" (${product.category || 'Jewellery'}) is now out of stock.`,
            icon: '/pretty-glitz-logo.png',
            data: { productId: product._id.toString(), url: '/products' },
          }).catch(() => {});
        } catch {
          // Non-critical
        }
      }
    }
  } catch (err) {
    console.error('[Fulfillment] checkAndUpdateOutOfStock error:', err.message);
  }
};

/**
 * Atomically finalizes a verified paid payment transaction into a Confirmed Order:
 *  1. Distributed state-transition lock prevents duplicate orders from concurrent verify + webhook.
 *  2. Transactionally deducts inventory; if sold out mid-payment, triggers automatic Razorpay refund.
 *  3. Creates Order (status: CONFIRMED, paymentStatus: PAID) and clears authenticated server cart.
 *  4. Sends Admin Panel notification + Web Push + Customer WhatsApp confirmation + Admin WhatsApp template alert.
 */
const finalizePaidOrder = async ({
  paymentTxId,
  razorpayOrderId,
  razorpayPaymentId,
  razorpaySignature = null,
  verifiedVia = 'CHECKOUT_VERIFY',
  gatewayPayload = null,
}) => {
  // Locate the payment session
  let existingTx = paymentTxId
    ? await PaymentTransaction.findById(paymentTxId)
    : await PaymentTransaction.findOne({ razorpayOrderId });

  if (!existingTx) {
    const err = new Error('Payment transaction record not found.');
    err.statusCode = 404;
    throw err;
  }

  // Already completed by webhook or prior request -> return idempotently
  if (existingTx.status === 'PAID' && existingTx.orderId) {
    const existingOrder = await Order.findOne({ orderId: existingTx.orderId });
    return { success: true, alreadyProcessed: true, order: existingOrder, payment: existingTx };
  }

const summarizeGatewayPayload = (payload) => {
  if (!payload || typeof payload !== 'object') return null;
  return {
    id: payload.id || null,
    method: payload.method || null,
    status: payload.status || null,
    amount: payload.amount || null,
    currency: payload.currency || null,
    bank: payload.bank || null,
    wallet: payload.wallet || null,
    vpa: payload.vpa || null,
    cardLast4: payload.card?.last4 || payload.cardLast4 || null,
    errorCode: payload.error_code || payload.errorCode || null,
    createdAt: payload.created_at || payload.createdAt || null,
  };
};

// Acquire exclusive atomic lock
  let lockedTx = await PaymentTransaction.findOneAndUpdate(
    { _id: existingTx._id, status: { $in: ['CREATED', 'FAILED'] } },
    {
      $set: {
        status: 'PROCESSING_ORDER',
        razorpayPaymentId: razorpayPaymentId || existingTx.razorpayPaymentId,
        razorpaySignature: razorpaySignature || existingTx.razorpaySignature,
        verifiedVia,
        ...(gatewayPayload ? { gatewayPayload: summarizeGatewayPayload(gatewayPayload) } : {}),
      },
    },
    { new: true }
  );

  // If another worker (e.g., webhook) holds PROCESSING_ORDER right now, wait briefly & return result
  if (!lockedTx) {
    for (let i = 0; i < 15; i++) {
      await new Promise((r) => setTimeout(r, 120));
      const latest = await PaymentTransaction.findById(existingTx._id);
      if (latest?.status === 'PAID' && latest.orderId) {
        const ord = await Order.findOne({ orderId: latest.orderId });
        return { success: true, alreadyProcessed: true, order: ord, payment: latest };
      }
      if (latest && !['PROCESSING_ORDER', 'CREATED', 'FAILED'].includes(latest.status)) {
        const err = new Error(latest.failureReason || 'Payment cannot be finalized in its current state.');
        err.statusCode = 409;
        throw err;
      }
    }
    const err = new Error('Payment is currently being finalized. Please wait a moment and check My Orders.');
    err.statusCode = 409;
    throw err;
  }

  const orderId = await generateOrderId();
  let session = null;
  let useTransaction = false;
  const deductedItemsLog = [];

  try {
    session = await mongoose.startSession();
    session.startTransaction();
    useTransaction = true;
  } catch {
    session = null;
    useTransaction = false;
  }

  try {
    // Atomic stock deduction for every snapshot line item
    for (const item of lockedTx.items) {
      const prodDoc = await Product.findById(item.product).session(useTransaction && session ? session : null);
      if (!prodDoc || prodDoc.isActive === false || prodDoc.inStock === false) {
        const stockErr = new Error(`"${item.name}" went out of stock during payment.`);
        stockErr.code = 'INSUFFICIENT_STOCK';
        throw stockErr;
      }

      if (item.colorVariantId && item.sizeVariantId) {
        const colorVar = prodDoc.colorVariants?.id?.(item.colorVariantId) ||
          prodDoc.colorVariants?.find((c) => c._id?.toString() === item.colorVariantId.toString());
        const sizeVar = colorVar?.sizes?.id?.(item.sizeVariantId) ||
          colorVar?.sizes?.find((s) => s._id?.toString() === item.sizeVariantId.toString() || s.size === item.size);

        if (!colorVar || !sizeVar || colorVar.inStock === false || sizeVar.inStock === false) {
          const stockErr = new Error(`"${item.name}" (${item.colorName || ''} ${item.size || ''}) sold out during payment.`);
          stockErr.code = 'INSUFFICIENT_STOCK';
          throw stockErr;
        }

        if (typeof sizeVar.stockCount === 'number') {
          const stockQuery = {
            _id: item.product,
            colorVariants: {
              $elemMatch: {
                _id: item.colorVariantId,
                inStock: true,
                sizes: {
                  $elemMatch: {
                    _id: item.sizeVariantId,
                    inStock: true,
                    stockCount: { $gte: item.quantity },
                  },
                },
              },
            },
          };
          const stockUpdate = {
            $inc: {
              'colorVariants.$[c].sizes.$[s].stockCount': -item.quantity,
              stockVersion: 1,
            },
          };
          const options = {
            arrayFilters: [{ 'c._id': item.colorVariantId }, { 's._id': item.sizeVariantId }],
            ...(useTransaction && session ? { session } : {}),
          };
          const updateRes = await Product.updateOne(stockQuery, stockUpdate, options);
          if (updateRes.modifiedCount === 0) {
            const stockErr = new Error(`"${item.name}" (${item.colorName || ''} Size ${item.size || ''}) just sold out.`);
            stockErr.code = 'INSUFFICIENT_STOCK';
            throw stockErr;
          }

          await new InventoryLog({
            productId: item.product,
            productName: item.name,
            category: prodDoc.category || 'Designer Glass Bangles',
            variantType: 'COLOR_SIZE',
            colorVariantId: item.colorVariantId,
            sizeVariantId: item.sizeVariantId,
            colorName: item.colorName || colorVar.colorName,
            size: item.size || sizeVar.size,
            previousStock: sizeVar.stockCount,
            updatedStock: sizeVar.stockCount - item.quantity,
            quantityChanged: -item.quantity,
            operation: 'ORDER_DEDUCTION',
            source: 'ORDER_DEDUCTION',
            reason: `Paid Order #${orderId}`,
            referenceId: orderId,
            adminUsername: 'System',
          })
            .save(useTransaction && session ? { session } : {})
            .catch(() => {});

          deductedItemsLog.push({
            type: 'colorVariant',
            productId: item.product,
            colorVariantId: item.colorVariantId,
            sizeVariantId: item.sizeVariantId,
            quantity: item.quantity,
          });
        }
      } else if (item.colorVariantId) {
        const colorVar = prodDoc.colorVariants?.id?.(item.colorVariantId) ||
          prodDoc.colorVariants?.find((c) => c._id?.toString() === item.colorVariantId.toString());

        if (!colorVar || colorVar.inStock === false) {
          const stockErr = new Error(`"${item.name}" (${item.colorName || ''}) sold out during payment.`);
          stockErr.code = 'INSUFFICIENT_STOCK';
          throw stockErr;
        }

        if (typeof colorVar.stockCount === 'number') {
          const stockQuery = {
            _id: item.product,
            colorVariants: {
              $elemMatch: {
                _id: item.colorVariantId,
                inStock: true,
                stockCount: { $gte: item.quantity },
              },
            },
          };
          const stockUpdate = {
            $inc: {
              'colorVariants.$[c].stockCount': -item.quantity,
              stockVersion: 1,
            },
          };
          const options = {
            arrayFilters: [{ 'c._id': item.colorVariantId }],
            ...(useTransaction && session ? { session } : {}),
          };
          const updateRes = await Product.updateOne(stockQuery, stockUpdate, options);
          if (updateRes.modifiedCount === 0) {
            const stockErr = new Error(`"${item.name}" (${item.colorName || colorVar.colorName}) just sold out.`);
            stockErr.code = 'INSUFFICIENT_STOCK';
            throw stockErr;
          }

          await new InventoryLog({
            productId: item.product,
            productName: item.name,
            category: prodDoc.category || 'Jumkhas',
            variantType: 'COLOR_ONLY',
            colorVariantId: item.colorVariantId,
            colorName: item.colorName || colorVar.colorName,
            previousStock: colorVar.stockCount,
            updatedStock: colorVar.stockCount - item.quantity,
            quantityChanged: -item.quantity,
            operation: 'ORDER_DEDUCTION',
            source: 'ORDER_DEDUCTION',
            reason: `Paid Order #${orderId}`,
            referenceId: orderId,
            adminUsername: 'System',
          })
            .save(useTransaction && session ? { session } : {})
            .catch(() => {});

          deductedItemsLog.push({
            type: 'colorOnlyVariant',
            productId: item.product,
            colorVariantId: item.colorVariantId,
            quantity: item.quantity,
          });
        }
      } else if (item.size && Array.isArray(prodDoc.sizes) && prodDoc.sizes.length > 0) {
        const matchedSize = prodDoc.sizes.find(
          (s) => s.size === item.size || (item.sizeVariantId && s._id?.toString() === item.sizeVariantId.toString())
        );
        if (!matchedSize || matchedSize.inStock === false) {
          const stockErr = new Error(`Size "${item.size}" of "${item.name}" sold out during payment.`);
          stockErr.code = 'INSUFFICIENT_STOCK';
          throw stockErr;
        }
        if (typeof matchedSize.stockCount === 'number') {
          const updateRes = await Product.updateOne(
            {
              _id: item.product,
              sizes: { $elemMatch: { size: matchedSize.size, inStock: true, stockCount: { $gte: item.quantity } } },
            },
            { $inc: { 'sizes.$[s].stockCount': -item.quantity, stockVersion: 1 } },
            {
              arrayFilters: [{ 's.size': matchedSize.size }],
              ...(useTransaction && session ? { session } : {}),
            }
          );
          if (updateRes.modifiedCount === 0) {
            const stockErr = new Error(`"${item.name}" (Size ${item.size}) just sold out.`);
            stockErr.code = 'INSUFFICIENT_STOCK';
            throw stockErr;
          }

          await new InventoryLog({
            productId: item.product,
            productName: item.name,
            category: prodDoc.category || 'Bangles',
            variantType: 'SIZE',
            size: item.size,
            previousStock: matchedSize.stockCount,
            updatedStock: matchedSize.stockCount - item.quantity,
            quantityChanged: -item.quantity,
            operation: 'ORDER_DEDUCTION',
            source: 'ORDER_DEDUCTION',
            reason: `Paid Order #${orderId}`,
            referenceId: orderId,
            adminUsername: 'System',
          })
            .save(useTransaction && session ? { session } : {})
            .catch(() => {});

          deductedItemsLog.push({
            type: 'sizeStock',
            productId: item.product,
            size: matchedSize.size,
            quantity: item.quantity,
          });
        }
      } else if (typeof prodDoc.inStockCount === 'number') {
        const updateRes = await Product.updateOne(
          { _id: item.product, inStock: true, inStockCount: { $gte: item.quantity } },
          { $inc: { inStockCount: -item.quantity, stockVersion: 1 } },
          useTransaction && session ? { session } : {}
        );
        if (updateRes.modifiedCount === 0) {
          const stockErr = new Error(`"${item.name}" just sold out.`);
          stockErr.code = 'INSUFFICIENT_STOCK';
          throw stockErr;
        }

        await new InventoryLog({
          productId: item.product,
          productName: item.name,
          category: prodDoc.category || 'Jewellery',
          variantType: 'SIMPLE',
          previousStock: prodDoc.inStockCount,
          updatedStock: prodDoc.inStockCount - item.quantity,
          quantityChanged: -item.quantity,
          operation: 'ORDER_DEDUCTION',
          source: 'ORDER_DEDUCTION',
          reason: `Paid Order #${orderId}`,
          referenceId: orderId,
          adminUsername: 'System',
        })
          .save(useTransaction && session ? { session } : {})
          .catch(() => {});

        deductedItemsLog.push({
          type: 'standard',
          productId: item.product,
          quantity: item.quantity,
        });
      }
    }

    const paidNow = new Date();
    const orderPayload = {
      orderId,
      idempotencyKey: lockedTx.idempotencyKey || undefined,
      userId: lockedTx.userId || null,
      customer: {
        name: lockedTx.customer.name,
        mobile: lockedTx.customer.mobile,
        address: lockedTx.customer.address,
        city: lockedTx.customer.city || '',
        state: lockedTx.customer.state || '',
        country: lockedTx.customer.country || 'India',
        pincode: lockedTx.customer.pincode || '',
        notes: lockedTx.customer.notes || '',
      },
      isInternationalShipping: Boolean(lockedTx.isInternationalShipping),
      items: lockedTx.items,
      itemsSubtotal: lockedTx.itemsSubtotal || lockedTx.amountRupees,
      shippingCharge: lockedTx.shippingCharge || 0,
      totalAmount: lockedTx.amountRupees,
      paymentStatus: 'PAID',
      paymentMethod: lockedTx.gateway === 'RAZORPAY_TEST' ? 'RAZORPAY_TEST' : 'RAZORPAY',
      paymentGatewayOrderId: lockedTx.razorpayOrderId || null,
      paymentGatewayPaymentId: razorpayPaymentId || lockedTx.razorpayPaymentId || null,
      paymentGatewaySignature: razorpaySignature || lockedTx.razorpaySignature || null,
      paymentTransactionId: lockedTx._id,
      paidAt: paidNow,
      status: 'CONFIRMED',
      confirmedAt: paidNow,
      stockDeducted: deductedItemsLog.length > 0,
      stockRestored: false,
    };

    let createdOrder = null;
    for (let idAttempt = 0; idAttempt < 5; idAttempt++) {
      try {
        if (useTransaction && session) {
          const [created] = await Order.create([orderPayload], { session });
          createdOrder = created;
          await session.commitTransaction();
        } else {
          createdOrder = await Order.create(orderPayload);
        }
        break;
      } catch (createErr) {
        const isOrderIdCollision = createErr?.code === 11000 && createErr?.keyPattern?.orderId;
        if (isOrderIdCollision && idAttempt < 4) {
          orderPayload.orderId = await generateOrderId();
          continue;
        }
        throw createErr;
      }
    }

    // Persist final PAID state on PaymentTransaction
    await PaymentTransaction.findByIdAndUpdate(lockedTx._id, {
      $set: {
        status: 'PAID',
        orderId: createdOrder.orderId,
        paidAt: paidNow,
        razorpayPaymentId: orderPayload.paymentGatewayPaymentId,
        razorpaySignature: orderPayload.paymentGatewaySignature,
      },
    });

    // Clear authenticated user's server cart automatically after paid order creation
    if (lockedTx.userId) {
      Cart.updateOne({ userId: lockedTx.userId }, { $set: { items: [] } }).catch(() => {});
    }

    // ─── Post-Commit Asynchronous Notifications (non-blocking for fast checkout response) ───
    const uniquePids = [...new Set(deductedItemsLog.map((d) => d.productId?.toString()).filter(Boolean))];
    setImmediate(() => {
      (async () => {
        try {
          await Promise.allSettled(uniquePids.map((pid) => checkAndUpdateOutOfStock(pid)));
        } catch {}

        try {
          await Notification.create({
            forRole: 'admin',
            type: 'NEW_ORDER_REQUEST',
            title: `New Paid Order: ${createdOrder.orderId}`,
            message: `${createdOrder.customer.name} paid ₹${createdOrder.totalAmount} (${createdOrder.items.length} items)`,
            orderId: createdOrder.orderId,
            data: {
              orderId: createdOrder.orderId,
              customerName: createdOrder.customer.name,
              customerMobile: createdOrder.customer.mobile,
              totalAmount: createdOrder.totalAmount,
              paymentStatus: 'PAID',
              paymentId: createdOrder.paymentGatewayPaymentId,
              itemsCount: createdOrder.items.length,
            },
            read: false,
          });
          if (createdOrder.userId) {
            await Notification.create({
              userId: createdOrder.userId,
              forRole: 'customer',
              type: 'ORDER_UPDATE',
              title: `Order #${createdOrder.orderId} Confirmed`,
              message: `Thank you! Your order #${createdOrder.orderId} (₹${createdOrder.totalAmount}) is confirmed and being prepared with care.`,
              orderId: createdOrder.orderId,
              data: {
                orderId: createdOrder.orderId,
                status: 'CONFIRMED',
              },
              read: false,
            }).catch(() => {});
          }
        } catch (notifErr) {
          console.error('[Fulfillment] Notification.create failed:', notifErr.message);
        }

        try {
          emitToAdmin('new_order', { orderId: createdOrder.orderId, totalAmount: createdOrder.totalAmount });
          sendPushToAllAdmins({
            title: `💳 New Paid Order: ${createdOrder.orderId}`,
            body: `${createdOrder.customer.name} • Paid ₹${createdOrder.totalAmount} (${createdOrder.items.length} items)`,
            icon: '/pretty-glitz-logo.png',
            data: {
              orderId: createdOrder.orderId,
              url: `/order/${String(createdOrder.orderId || '').toLowerCase()}`,
            },
          }).catch((pushErr) => console.warn('[Fulfillment] sendPushToAllAdmins warning:', pushErr?.message));

          sendFcmToCustomer(
            {
              orderId: createdOrder.orderId,
              mobile: createdOrder.customer?.mobile,
              userId: createdOrder.userId,
            },
            {
              title: `✅ Order #${createdOrder.orderId} Confirmed!`,
              body: `Thank you for your payment! Your order (₹${createdOrder.totalAmount}) is confirmed and being prepared with care.`,
              url: `/orders/${createdOrder.orderId}`,
              orderId: createdOrder.orderId,
              type: 'order_status_update',
              icon: '/pretty-glitz-logo.png',
              requireInteraction: true,
            }
          ).catch((fcmErr) => console.warn('[Fulfillment] Customer FCM warning:', fcmErr?.message));
        } catch (pushOuterErr) {
          console.warn('[Fulfillment] Admin push dispatch warning:', pushOuterErr.message);
        }

        const waUpdates = {};
        await Promise.allSettled([
          (async () => {
            try {
              const waRes = await whatsappService.sendOrderConfirmation(createdOrder);
              waUpdates.whatsappSentAt = new Date();
              waUpdates.whatsappSendCount = 1;
              waUpdates.whatsappDeliveryStatus = waRes.simulated ? 'SIMULATED' : 'SENT';
              waUpdates.whatsappLastMessageId = waRes.messageId || null;
              waUpdates.whatsappLastSentType = 'ORDER_CONFIRMATION';
            } catch (waErr) {
              waUpdates.whatsappDeliveryStatus = 'FAILED';
              console.warn('[Fulfillment] Customer WhatsApp confirmation warning:', waErr.message);
            }
          })(),
          (async () => {
            try {
              const adminWaRes = await whatsappService.sendAdminNewOrderAlert(createdOrder);
              waUpdates.adminWhatsappNotifiedAt = new Date();
              waUpdates.adminWhatsappStatus = adminWaRes.simulated ? 'SIMULATED' : 'SENT';
              waUpdates.adminWhatsappMessageId = adminWaRes.messageId || null;
            } catch (adminWaErr) {
              waUpdates.adminWhatsappStatus = 'FAILED';
              console.warn('[Fulfillment] Admin WhatsApp template alert warning:', adminWaErr.message);
            }
          })(),
        ]);

        if (Object.keys(waUpdates).length > 0) {
          await Order.updateOne({ _id: createdOrder._id }, { $set: waUpdates }).catch(() => {});
        }
      })().catch((bgErr) => {
        console.error('[Fulfillment] Post-commit background pipeline error:', bgErr?.message || bgErr);
      });
    });

    return {
      success: true,
      alreadyProcessed: false,
      order: createdOrder,
      payment: lockedTx,
    };
  } catch (innerErr) {
    if (useTransaction && session) {
      try {
        await session.abortTransaction();
      } catch {}
    } else if (deductedItemsLog.length > 0) {
      for (const d of deductedItemsLog) {
        if (d.type === 'colorVariant') {
          await Product.updateOne(
            { _id: d.productId },
            { $inc: { 'colorVariants.$[c].sizes.$[s].stockCount': d.quantity } },
            { arrayFilters: [{ 'c._id': d.colorVariantId }, { 's._id': d.sizeVariantId }] }
          ).catch(() => {});
        } else if (d.type === 'colorOnlyVariant') {
          await Product.updateOne(
            { _id: d.productId },
            { $inc: { 'colorVariants.$[c].stockCount': d.quantity } },
            { arrayFilters: [{ 'c._id': d.colorVariantId }] }
          ).catch(() => {});
        } else if (d.type === 'sizeStock') {
          await Product.updateOne(
            { _id: d.productId },
            { $inc: { 'sizes.$[s].stockCount': d.quantity } },
            { arrayFilters: [{ 's.size': d.size }] }
          ).catch(() => {});
        } else if (d.type === 'standard') {
          await Product.updateOne({ _id: d.productId }, { $inc: { inStockCount: d.quantity } }).catch(() => {});
        }
      }
    }

    // Real-world mid-payment sold-out handling: auto-refund via Razorpay!
    if (innerErr.code === 'INSUFFICIENT_STOCK') {
      let refundId = null;
      let nextStatus = 'NEEDS_MANUAL_REFUND';

      if (lockedTx.gateway === 'RAZORPAY' && (razorpayPaymentId || lockedTx.razorpayPaymentId)) {
        try {
          const refundRes = await razorpayService.refundGatewayPayment(
            razorpayPaymentId || lockedTx.razorpayPaymentId,
            lockedTx.amountPaise,
            { reason: 'Item sold out during checkout window', receiptId: lockedTx.receiptId }
          );
          refundId = refundRes.id || null;
          nextStatus = 'REFUNDED_STOCK_UNAVAILABLE';
        } catch (refundErr) {
          console.error('[Fulfillment] Auto-refund failed:', refundErr.message);
        }
      } else {
        refundId = `test_rfnd_${Date.now()}`;
        nextStatus = 'REFUNDED_STOCK_UNAVAILABLE';
      }

      await PaymentTransaction.findByIdAndUpdate(lockedTx._id, {
        $set: {
          status: nextStatus,
          refundId,
          failureReason: innerErr.message,
        },
      });

      await Notification.create({
        forRole: 'admin',
        type: 'PAYMENT_REFUND_ALERT',
        title: nextStatus === 'REFUNDED_STOCK_UNAVAILABLE'
          ? `Auto-Refunded Sold-Out Payment (${lockedTx.receiptId})`
          : `ACTION NEEDED: Manual Refund Required (${lockedTx.receiptId})`,
        message: `${lockedTx.customer.name} paid ₹${lockedTx.amountRupees}, but stock ran out (${innerErr.message}). Status: ${nextStatus}`,
        read: false,
      }).catch(() => {});

      const conflictErr = new Error(
        nextStatus === 'REFUNDED_STOCK_UNAVAILABLE'
          ? `${innerErr.message} Your payment has been automatically refunded (${refundId || 'processed'}).`
          : `${innerErr.message} Our team has been alerted to process an immediate refund.`
      );
      conflictErr.statusCode = 409;
      throw conflictErr;
    }

    // Revert lock to FAILED so webhook/user can inspect/retry if unexpected DB error occurred
    await PaymentTransaction.findByIdAndUpdate(lockedTx._id, {
      $set: { status: 'FAILED', failureReason: innerErr.message },
    }).catch(() => {});

    throw innerErr;
  } finally {
    if (session) {
      session.endSession();
    }
  }
};

module.exports = {
  generateOrderId,
  resolveAuthoritativeCart,
  checkAndUpdateOutOfStock,
  finalizePaidOrder,
};
