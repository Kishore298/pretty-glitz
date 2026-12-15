const crypto = require('crypto');
const mongoose = require('mongoose');
const jwt = require('jsonwebtoken');
const PaymentTransaction = require('../models/PaymentTransaction');
const Order = require('../models/Order');
const Product = require('../models/Product');
const razorpayService = require('../services/razorpayService');
const { resolveAuthoritativeCart, finalizePaidOrder } = require('../services/orderFulfillmentService');
const {
  getShippingConfig,
  calculateCartShippingUnits,
  lookupPincodeAndShipping,
} = require('../services/shippingService');
const { isIndiaCountry, normalizeCustomerMobile, toE164Plus } = require('../utils/phoneHelper');

const extractUserId = (req) => {
  if (req.user && req.user.userId) return req.user.userId;
  const authHeader = req.headers.authorization;
  if (authHeader && authHeader.startsWith('Bearer ')) {
    try {
      const token = authHeader.split(' ')[1];
      const decoded = jwt.verify(token, process.env.JWT_SECRET);
      if (decoded && decoded.userId) return decoded.userId;
    } catch {
      // ignore invalid/expired token
    }
  }
  return null;
};

/**
 * GET /api/payments/config
 * Safe public payment configuration for checkout frontend.
 */
const getPaymentConfig = (req, res) => {
  const razorpayReady = razorpayService.isRazorpayConfigured();
  const testAllowed = razorpayService.isTestPaymentModeAllowed();

  return res.status(200).json({
    enabled: razorpayReady || testAllowed,
    mode: razorpayReady ? 'razorpay' : testAllowed ? 'test' : 'unavailable',
    keyId: razorpayReady ? razorpayService.getKeyId() : null,
    currency: 'INR',
  });
};

/**
 * GET /api/payments/shipping-rate/:pincode
 * Validates 6-digit Indian PIN code via India Post API and returns state & shipping fee.
 * Accepts optional ?units=<number> query param; defaults to 1.
 */
const getShippingRate = async (req, res) => {
  try {
    const units = req.query.units !== undefined ? Number(req.query.units) : 1;
    const info = await lookupPincodeAndShipping(req.params.pincode, {
      shippingUnits: Number.isFinite(units) ? units : 1,
    });
    if (!info.valid) {
      return res.status(400).json({ valid: false, message: info.message });
    }
    return res.status(200).json(info);
  } catch (err) {
    console.error('[Payment] getShippingRate error:', err.message);
    return res.status(500).json({ valid: false, message: 'Unable to verify PIN code right now.' });
  }
};

/**
 * POST /api/payments/shipping-quote
 * Authoritative PIN + Cart Item Unit shipping quote using live Product packaging and ShippingConfig.
 */
const getShippingQuote = async (req, res) => {
  try {
    const { pincode, items = [] } = req.body || {};
    const config = await getShippingConfig();

    const validIds = [
      ...new Set(
        (Array.isArray(items) ? items : [])
          .map((it) => it?.productId || it?.product?._id || it?.product)
          .filter((id) => id && mongoose.Types.ObjectId.isValid(id))
          .map((id) => String(id))
      ),
    ];

    const prodDocs =
      validIds.length > 0
        ? await Product.find({ _id: { $in: validIds } })
            .select('name category packagingType packagingQuantity')
            .lean()
        : [];
    const prodMap = new Map(prodDocs.map((p) => [String(p._id), p]));

    const unitInputs = (Array.isArray(items) ? items : []).map((it) => {
      const pid = String(it?.productId || it?.product?._id || it?.product || '');
      const prodDoc = prodMap.get(pid);
      return {
        product: prodDoc || null,
        name: prodDoc?.name || it?.name || 'Item',
        category: prodDoc?.category || '',
        packagingType: prodDoc?.packagingType ?? it?.packagingType ?? '',
        packagingQuantity: prodDoc?.packagingQuantity ?? it?.packagingQuantity ?? 1,
        pieceCount: it?.pieceCount || null,
        quantity: it?.quantity || 1,
      };
    });

    const unitSummary = calculateCartShippingUnits(unitInputs, config);
    const info = await lookupPincodeAndShipping(pincode, {
      shippingUnits: unitSummary.totalUnits,
      config,
    });

    if (!info.valid) {
      return res.status(400).json({
        valid: false,
        message: info.message,
        shippingUnits: unitSummary.totalUnits,
        bulkThreshold: unitSummary.bulkThreshold,
      });
    }

    return res.status(200).json({
      ...info,
      shippingUnits: unitSummary.totalUnits,
      bulkThreshold: unitSummary.bulkThreshold,
      bulkTierEnabled: unitSummary.bulkTierEnabled,
      unitBreakdown: unitSummary.breakdown,
    });
  } catch (err) {
    console.error('[Payment] getShippingQuote error:', err.message);
    return res.status(500).json({ valid: false, message: 'Unable to calculate shipping rate right now.' });
  }
};

/**
 * POST /api/payments/create-order
 * Validates shipping fields, verifies stock & computes authoritative price from MongoDB,
 * creates a PaymentTransaction + Razorpay Gateway Order BEFORE collecting payment.
 */
const createPaymentOrder = async (req, res) => {
  try {
    const userId = extractUserId(req);
    if (!userId) {
      return res.status(401).json({ message: 'Please log in to continue with checkout and payment.' });
    }

    const { customer, items, idempotencyKey, internationalShippingAgreed } = req.body;

    if (!customer || !customer.name?.trim() || !customer.mobile?.trim() || !customer.address?.trim()) {
      return res.status(400).json({ message: 'Full name, mobile number, and delivery address are required.' });
    }

    const cleanCountry = String(customer.country || 'India').trim() || 'India';
    const isIndia = isIndiaCountry(cleanCountry);

    const cleanMobile = normalizeCustomerMobile(customer.mobile, '', cleanCountry);
    if (!cleanMobile) {
      return res.status(400).json({ message: 'Please enter a valid contact mobile number (include country code for international).' });
    }

    const shippingConfig = await getShippingConfig();

    // First validate cart & compute authoritative item prices and effective shipping item units from DB
    const authoritativeCart = await resolveAuthoritativeCart(items, {
      shippingRupees: 0,
      shippingConfig,
    });

    let shippingInfo = null;
    if (isIndia) {
      if (!customer.pincode || !/^\d{6}$/.test(String(customer.pincode).trim())) {
        return res.status(400).json({ message: 'Please enter a valid 6-digit pincode.' });
      }

      shippingInfo = await lookupPincodeAndShipping(customer.pincode, {
        shippingUnits: authoritativeCart.shippingUnits,
        config: shippingConfig,
      });
      if (!shippingInfo.valid) {
        return res.status(400).json({ message: shippingInfo.message || 'Please enter a valid serviceable 6-digit PIN code.' });
      }
    } else {
      const postal = String(customer.pincode || '').trim();
      if (postal && !/^[a-zA-Z0-9\s\-]{2,12}$/.test(postal)) {
        return res.status(400).json({ message: 'Please enter a valid postal / ZIP code (2-12 characters) or leave blank.' });
      }
      if (!internationalShippingAgreed) {
        return res.status(400).json({
          message: 'Please agree to the international shipping terms (calculated on WhatsApp) before proceeding.',
        });
      }
      shippingInfo = {
        valid: true,
        pincode: postal,
        city: (customer.city || '').trim(),
        state: (customer.state || '').trim(),
        shippingCharge: 0,
      };
    }

    const razorpayReady = razorpayService.isRazorpayConfigured();
    const testAllowed = razorpayService.isTestPaymentModeAllowed();
    if (!razorpayReady && !testAllowed) {
      return res.status(503).json({
        message: 'Online payments are currently being configured. Please check back shortly.',
      });
    }

    // Check idempotency for duplicate clicks if same key already paid or still open
    if (idempotencyKey) {
      const existingTx = await PaymentTransaction.findOne({ idempotencyKey }).sort({ createdAt: -1 });
      if (existingTx && existingTx.status === 'PAID' && existingTx.orderId) {
        const existingOrder = await Order.findOne({ orderId: existingTx.orderId });
        return res.status(200).json({
          success: true,
          alreadyPaid: true,
          orderId: existingTx.orderId,
          order: existingOrder,
        });
      }
    }

    const finalShippingRupees = Math.max(0, Number(shippingInfo.shippingCharge) || 0);
    const totalAmountRupees = authoritativeCart.subtotalRupees + finalShippingRupees;
    const authoritative = {
      ...authoritativeCart,
      shippingRupees: finalShippingRupees,
      totalAmountRupees,
      amountPaise: Math.round(totalAmountRupees * 100),
    };
    const receiptId = `rcpt_${Date.now()}_${crypto.randomBytes(3).toString('hex')}`;

    const customerSnapshot = {
      name: customer.name.trim(),
      mobile: cleanMobile,
      address: customer.address.trim(),
      city: (customer.city || '').trim() || shippingInfo.city || '',
      state: isIndia ? (shippingInfo.state || (customer.state || '').trim()) : (customer.state || '').trim(),
      country: isIndia ? 'India' : cleanCountry,
      pincode: shippingInfo.pincode,
      notes: (customer.notes || '').trim(),
    };

    let gatewayOrderId;
    let gatewayMode;

    if (razorpayReady) {
      const rzpOrder = await razorpayService.createGatewayOrder({
        amountPaise: authoritative.amountPaise,
        currency: 'INR',
        receipt: receiptId,
        notes: {
          customerName: customerSnapshot.name,
          customerMobile: cleanMobile,
          itemCount: String(authoritative.items.length),
        },
      });
      gatewayOrderId = rzpOrder.id;
      gatewayMode = 'RAZORPAY';
    } else {
      gatewayOrderId = `order_test_${crypto.randomBytes(6).toString('hex')}`;
      gatewayMode = 'RAZORPAY_TEST';
    }

    const txDoc = await PaymentTransaction.create({
      receiptId,
      idempotencyKey: idempotencyKey || undefined,
      gateway: gatewayMode,
      razorpayOrderId: gatewayOrderId,
      userId: userId || null,
      customer: customerSnapshot,
      isInternationalShipping: !isIndia,
      items: authoritative.items,
      itemsSubtotal: authoritative.subtotalRupees,
      shippingCharge: authoritative.shippingRupees,
      amountRupees: authoritative.totalAmountRupees,
      amountPaise: authoritative.amountPaise,
      currency: 'INR',
      status: 'CREATED',
    });

    return res.status(201).json({
      success: true,
      mode: gatewayMode === 'RAZORPAY' ? 'razorpay' : 'test',
      paymentSessionId: txDoc._id,
      receiptId: txDoc.receiptId,
      razorpayOrderId: gatewayOrderId,
      keyId: razorpayReady ? razorpayService.getKeyId() : null,
      amount: authoritative.amountPaise,
      itemsSubtotal: authoritative.subtotalRupees,
      shippingCharge: authoritative.shippingRupees,
      shippingState: customerSnapshot.state,
      shippingCountry: customerSnapshot.country,
      isInternationalShipping: !isIndia,
      amountRupees: authoritative.totalAmountRupees,
      currency: 'INR',
      prefill: {
        name: customerSnapshot.name,
        contact: toE164Plus(cleanMobile),
      },
    });
  } catch (err) {
    const gatewayDetail = err.razorpayError
      ? ` (status=${err.statusCode || 'unknown'}, code=${err.razorpayError.code || 'UNKNOWN'}, reason=${err.razorpayError.reason || 'NA'})`
      : '';
    console.error(`[Payment] createPaymentOrder error: ${err.message}${gatewayDetail}`);
    return res.status(400).json({ message: err.message || 'Unable to initialize payment session.' });
  }
};

/**
 * POST /api/payments/verify
 * Verifies Razorpay signature + gateway payment capture state + amount,
 * then atomically places the Confirmed Order and triggers Admin + Customer alerts.
 */
const verifyPaymentAndCreateOrder = async (req, res) => {
  try {
    const {
      paymentSessionId,
      razorpay_order_id,
      razorpay_payment_id,
      razorpay_signature,
      simulateSuccess,
    } = req.body;

    if (!paymentSessionId && !razorpay_order_id) {
      return res.status(400).json({ message: 'Payment session or gateway order reference is required.' });
    }

    const txDoc = paymentSessionId
      ? await PaymentTransaction.findById(paymentSessionId)
      : await PaymentTransaction.findOne({ razorpayOrderId: razorpay_order_id });

    if (!txDoc) {
      return res.status(404).json({ message: 'Payment session not found.' });
    }

    const reqUserId = extractUserId(req);
    if (txDoc.userId && (!reqUserId || String(txDoc.userId) !== String(reqUserId))) {
      return res.status(403).json({ message: 'Not authorized to verify this payment session.' });
    }

    // Already paid? Return existing order idempotently
    if (txDoc.status === 'PAID' && txDoc.orderId) {
      const existingOrder = await Order.findOne({ orderId: txDoc.orderId });
      return res.status(200).json({
        success: true,
        alreadyProcessed: true,
        orderId: txDoc.orderId,
        order: existingOrder,
        paymentId: txDoc.razorpayPaymentId,
      });
    }

    if (txDoc.gateway === 'RAZORPAY_TEST') {
      if (!razorpayService.isTestPaymentModeAllowed()) {
        return res.status(403).json({ message: 'Test payment verification is disabled in live mode.' });
      }
      if (simulateSuccess === false) {
        await PaymentTransaction.findByIdAndUpdate(txDoc._id, {
          $set: { status: 'FAILED', failureReason: 'Simulated payment declined by tester.' },
        });
        return res.status(400).json({ message: 'Simulated payment failed. Order was not placed.' });
      }

      const testPayId = razorpay_payment_id || `pay_test_${crypto.randomBytes(6).toString('hex')}`;
      const result = await finalizePaidOrder({
        paymentTxId: txDoc._id,
        razorpayOrderId: txDoc.razorpayOrderId,
        razorpayPaymentId: testPayId,
        razorpaySignature: 'test_verified_signature',
        verifiedVia: 'TEST_MODE',
      });

      return res.status(200).json({
        success: true,
        orderId: result.order.orderId,
        paymentId: testPayId,
        amountPaid: result.order.totalAmount,
        order: result.order,
      });
    }

    // 1. Verify mandatory Razorpay Checkout params
    if (!razorpay_order_id || !razorpay_payment_id || !razorpay_signature) {
      return res.status(400).json({ message: 'Incomplete payment verification credentials.' });
    }

    if (razorpay_order_id !== txDoc.razorpayOrderId) {
      return res.status(400).json({ message: 'Payment order mismatch detected.' });
    }

    // 2. Cryptographic HMAC-SHA256 verification
    const isSigValid = razorpayService.verifyCheckoutSignature({
      razorpayOrderId: razorpay_order_id,
      razorpayPaymentId: razorpay_payment_id,
      razorpaySignature: razorpay_signature,
    });

    if (!isSigValid) {
      await PaymentTransaction.findByIdAndUpdate(txDoc._id, {
        $set: { status: 'FAILED', failureReason: 'Invalid Razorpay HMAC signature' },
      });
      return res.status(400).json({ message: 'Payment signature verification failed. Please contact support if money was debited.' });
    }

    // 3. Authoritative server-to-server check with Razorpay Payments API
    const gatewayPayment = await razorpayService.fetchGatewayPayment(razorpay_payment_id);

    if (gatewayPayment.order_id && gatewayPayment.order_id !== txDoc.razorpayOrderId) {
      return res.status(400).json({ message: 'Payment belongs to a different order reference.' });
    }
    if (Number(gatewayPayment.amount) !== Number(txDoc.amountPaise) || gatewayPayment.currency !== 'INR') {
      return res.status(400).json({ message: 'Payment amount mismatch detected.' });
    }

    let finalGatewayPayment = gatewayPayment;
    if (gatewayPayment.status === 'authorized') {
      finalGatewayPayment = await razorpayService.captureGatewayPayment(
        razorpay_payment_id,
        txDoc.amountPaise,
        'INR'
      );
    }

    if (finalGatewayPayment.status !== 'captured') {
      await PaymentTransaction.findByIdAndUpdate(txDoc._id, {
        $set: {
          status: 'FAILED',
          razorpayPaymentId: razorpay_payment_id,
          failureReason: `Gateway payment status is "${finalGatewayPayment.status}"`,
          gatewayPayload: finalGatewayPayment,
        },
      });
      return res.status(400).json({
        message: `Payment was not completed (Status: ${finalGatewayPayment.status}). Order has not been placed.`,
      });
    }

    // 4. Atomically deduct stock, create Order, send Admin Panel + Admin WhatsApp Template Alert + Customer Confirmation
    const result = await finalizePaidOrder({
      paymentTxId: txDoc._id,
      razorpayOrderId: razorpay_order_id,
      razorpayPaymentId: razorpay_payment_id,
      razorpaySignature: razorpay_signature,
      verifiedVia: 'CHECKOUT_VERIFY',
      gatewayPayload: finalGatewayPayment,
    });

    return res.status(200).json({
      success: true,
      alreadyProcessed: result.alreadyProcessed,
      orderId: result.order.orderId,
      paymentId: razorpay_payment_id,
      amountPaid: result.order.totalAmount,
      order: result.order,
    });
  } catch (err) {
    console.error('[Payment] verifyPaymentAndCreateOrder error:', err.message);
    return res.status(err.statusCode || 500).json({
      message: err.message || 'Payment verification failed.',
    });
  }
};

/**
 * POST /api/payments/mark-failed
 * Records payment cancellation or gateway failure cleanly without creating any Order.
 */
const markPaymentFailed = async (req, res) => {
  try {
    const { paymentSessionId, reason } = req.body;
    if (!paymentSessionId) {
      return res.status(400).json({ message: 'paymentSessionId is required.' });
    }

    const reqUserId = extractUserId(req);
    const filter = { _id: paymentSessionId, status: 'CREATED' };
    if (reqUserId) {
      filter.userId = reqUserId;
    }

    await PaymentTransaction.findOneAndUpdate(
      filter,
      { $set: { status: 'FAILED', failureReason: String(reason || 'Payment cancelled or failed').slice(0, 300) } }
    );

    return res.status(200).json({ success: true });
  } catch (err) {
    return res.status(500).json({ message: 'Could not update failed payment status.' });
  }
};

/**
 * GET /api/payments/status/:paymentSessionId
 * Allows frontend to reconcile/recover order state if customer network drops after paying
 * while Razorpay webhook completed fulfillment in the background.
 */
const getPaymentSessionStatus = async (req, res) => {
  try {
    const { paymentSessionId } = req.params;
    if (!mongoose.Types.ObjectId.isValid(paymentSessionId)) {
      return res.status(400).json({ message: 'Invalid payment session identifier.' });
    }
    const txDoc = await PaymentTransaction.findById(paymentSessionId).lean();
    if (!txDoc) {
      return res.status(404).json({ message: 'Payment session not found.' });
    }

    const reqUserId = extractUserId(req);
    if (txDoc.userId && (!reqUserId || String(txDoc.userId) !== String(reqUserId))) {
      return res.status(403).json({ message: 'Not authorized to access this payment session.' });
    }

    return res.status(200).json({
      success: true,
      status: txDoc.status,
      orderId: txDoc.orderId || null,
      paymentId: txDoc.razorpayPaymentId || null,
      amountPaid: txDoc.amountRupees,
      failureReason: txDoc.failureReason || null,
      refundId: txDoc.refundId || null,
    });
  } catch (err) {
    return res.status(500).json({ message: 'Failed to retrieve payment session status.' });
  }
};

/**
 * POST /api/payments/webhook
 * Razorpay Server-to-Server Webhook handler for real-world resiliency
 * (handles user closing tab after UPI PIN / mobile drop / delayed bank confirmation).
 */
const handleRazorpayWebhook = async (req, res) => {
  try {
    const signature = req.headers['x-razorpay-signature'];
    const rawBody = req.rawBody || (typeof req.body === 'string' ? req.body : JSON.stringify(req.body));

    if (!razorpayService.verifyWebhookSignature(rawBody, signature)) {
      console.warn('[Webhook] Invalid Razorpay webhook signature rejected.');
      return res.status(400).json({ message: 'Invalid webhook signature.' });
    }

    const eventPayload = typeof req.body === 'string' ? JSON.parse(req.body) : req.body;
    const event = eventPayload?.event;

    if (event === 'payment.captured' || event === 'order.paid') {
      const paymentEntity = eventPayload?.payload?.payment?.entity;
      const orderEntity = eventPayload?.payload?.order?.entity;
      const razorpayOrderId = paymentEntity?.order_id || orderEntity?.id;
      const razorpayPaymentId = paymentEntity?.id;

      if (!razorpayOrderId || !razorpayPaymentId) {
        return res.status(200).json({ received: true, ignored: 'missing_ids' });
      }

      const txDoc = await PaymentTransaction.findOne({ razorpayOrderId });
      if (!txDoc) {
        return res.status(200).json({ received: true, ignored: 'tx_not_found' });
      }

      if (paymentEntity?.amount && Number(paymentEntity.amount) !== Number(txDoc.amountPaise)) {
        console.error('[Webhook] Amount mismatch on webhook for order:', razorpayOrderId);
        return res.status(200).json({ received: true, ignored: 'amount_mismatch' });
      }

      await finalizePaidOrder({
        paymentTxId: txDoc._id,
        razorpayOrderId,
        razorpayPaymentId,
        verifiedVia: 'WEBHOOK',
        gatewayPayload: paymentEntity || eventPayload,
      });

      return res.status(200).json({ received: true, processed: true });
    }

    if (event === 'payment.failed') {
      const paymentEntity = eventPayload?.payload?.payment?.entity;
      const razorpayOrderId = paymentEntity?.order_id;
      if (razorpayOrderId) {
        await PaymentTransaction.findOneAndUpdate(
          { razorpayOrderId, status: { $in: ['CREATED'] } },
          {
            $set: {
              status: 'FAILED',
              razorpayPaymentId: paymentEntity?.id || null,
              failureReason: paymentEntity?.error_description || 'Payment failed at gateway',
              gatewayPayload: paymentEntity
                ? {
                    id: paymentEntity.id || null,
                    method: paymentEntity.method || null,
                    status: paymentEntity.status || null,
                    errorCode: paymentEntity.error_code || null,
                  }
                : null,
            },
          }
        );
      }
      return res.status(200).json({ received: true });
    }

    return res.status(200).json({ received: true });
  } catch (err) {
    console.error('[Webhook] Processing error:', err.message);
    return res.status(500).json({ message: 'Webhook handler error' });
  }
};

module.exports = {
  getPaymentConfig,
  getShippingRate,
  getShippingQuote,
  createPaymentOrder,
  verifyPaymentAndCreateOrder,
  markPaymentFailed,
  getPaymentSessionStatus,
  handleRazorpayWebhook,
};
