const crypto = require('crypto');
const mongoose = require('mongoose');
const Order = require('../models/Order');
const User = require('../models/User');
const Product = require('../models/Product');
const InventoryLog = require('../models/InventoryLog');
const Notification = require('../models/Notification');
const { sendPushToAllAdmins } = require('../services/pushService');
const { sendFcmToCustomer } = require('../services/firebaseService');
const { emitToAdmin } = require('../config/socket');
const whatsappService = require('../services/whatsappService');
const jwt = require('jsonwebtoken');
const { escapeRegex } = require('../middleware/securityMiddleware');
const { normalizeCustomerMobile, buildMobileLookupVariants } = require('../utils/phoneHelper');

// Helper: Safely extract customer userId from optional authorization header
const extractUserId = (req) => {
  if (req.user && req.user.userId) return req.user.userId;
  const authHeader = req.headers.authorization;
  if (authHeader && authHeader.startsWith('Bearer ')) {
    try {
      const token = authHeader.split(' ')[1];
      const decoded = jwt.verify(token, process.env.JWT_SECRET);
      if (decoded && decoded.userId) return decoded.userId;
    } catch {
      // Invalid/expired token
    }
  }
  return null;
};

// ─── POST /api/orders (Direct unpaid order placement disabled) ────────────────
const createOrder = async (req, res) => {
  return res.status(403).json({
    success: false,
    message: 'Direct order placement is disabled. Orders are confirmed automatically after successful payment verification.',
  });
};

// ─── GET /api/orders (Admin lists orders with filters & pagination) ────────────
const getOrders = async (req, res) => {
  try {
    const {
      status = 'ALL',
      search = '',
      page = 1,
      limit = 25,
      sortBy = 'createdAt',
      sortOrder = 'desc',
    } = req.query;

    const query = {};

    if (status && status !== 'ALL') {
      query.status = status;
    }

    if (search && search.trim()) {
      const s = escapeRegex(search.trim());
      query.$or = [
        { orderId: { $regex: s, $options: 'i' } },
        { 'customer.name': { $regex: s, $options: 'i' } },
        { 'customer.mobile': { $regex: s, $options: 'i' } },
        { 'customer.city': { $regex: s, $options: 'i' } },
      ];
    }

    const pageNum = Math.max(1, parseInt(page, 10) || 1);
    const limitNum = Math.min(100, Math.max(1, parseInt(limit, 10) || 25));
    const skip = (pageNum - 1) * limitNum;

    const sortOption = {};
    sortOption[sortBy] = sortOrder === 'asc' ? 1 : -1;

    const [orders, total, allOrdersTotal] = await Promise.all([
      Order.find(query).sort(sortOption).skip(skip).limit(limitNum).lean(),
      Order.countDocuments(query),
      Order.countDocuments({}),
    ]);

    const userIds = [
      ...new Set(orders.map((o) => (o.userId ? String(o.userId) : '')).filter(Boolean)),
    ];
    if (userIds.length > 0) {
      const users = await User.find({ _id: { $in: userIds } }).select('mobile').lean();
      const userMobileMap = new Map(users.map((u) => [String(u._id), u.mobile || '']));
      orders.forEach((o) => {
        if (o.userId) {
          const acctMob = userMobileMap.get(String(o.userId));
          if (acctMob) o.accountMobile = acctMob;
        }
      });
    }

    // Aggregate status counts for dashboard tabs
    const statusCountsAgg = await Order.aggregate([
      {
        $group: {
          _id: '$status',
          count: { $sum: 1 },
        },
      },
    ]);
    const statusCounts = {
      ALL: allOrdersTotal,
      PENDING: 0,
      PENDING_WHATSAPP: 0,
      CONFIRMED: 0,
      PROCESSING: 0,
      DISPATCHED: 0,
      CANCELLED: 0,
    };
    statusCountsAgg.forEach((s) => {
      if (statusCounts[s._id] !== undefined) {
        statusCounts[s._id] = s.count;
      }
    });

    const totalPages = Math.ceil(total / limitNum) || 1;

    return res.status(200).json({
      success: true,
      orders,
      statusCounts,
      total,
      totalPages,
      pagination: {
        total,
        page: pageNum,
        limit: limitNum,
        totalPages,
      },
    });
  } catch (err) {
    console.error('[Orders] getOrders error:', err);
    return res.status(500).json({ message: 'Failed to fetch orders.' });
  }
};

// ─── GET /api/orders/:id (Admin get single order) ─────────────────────────────
const getOrderById = async (req, res) => {
  try {
    const { id } = req.params;
    const isObjectId = mongoose.Types.ObjectId.isValid(id);
    const query = isObjectId ? { _id: id } : { orderId: id.toUpperCase() };

    const order = await Order.findOne(query).populate('items.product', 'name images price');
    if (!order) {
      return res.status(404).json({ message: 'Order not found.' });
    }

    const orderObj = order.toObject();
    if (orderObj.userId) {
      const acctUser = await User.findById(orderObj.userId).select('mobile').lean();
      if (acctUser?.mobile) {
        orderObj.accountMobile = acctUser.mobile;
      }
    }

    return res.status(200).json({ order: orderObj });
  } catch (err) {
    console.error('[Orders] getOrderById error:', err);
    return res.status(500).json({ message: 'Failed to fetch order details.' });
  }
};

// Helper: Verifies whether the authenticated customer owns the target order
const isOrderOwnedByCustomer = (order, reqUser) => {
  if (!order || !reqUser) return false;
  const reqUserId = reqUser.userId ? reqUser.userId.toString() : null;
  const orderUserId = order.userId ? order.userId.toString() : null;
  if (reqUserId && orderUserId && reqUserId === orderUserId) {
    return true;
  }
  const reqMobile = normalizeCustomerMobile(reqUser.mobile || '') || String(reqUser.mobile || '').trim();
  const orderMobile = normalizeCustomerMobile(order.customer?.mobile || '') || String(order.customer?.mobile || '').trim();
  if (reqMobile && orderMobile && reqMobile === orderMobile) {
    return true;
  }
  return false;
};

// ─── GET /api/orders/my-orders/:orderId (Customer fetches single owned order) ─
const getMyOrderById = async (req, res) => {
  try {
    const reqUser = req.user;
    if (!reqUser?.userId) {
      return res.status(401).json({ success: false, message: 'Authentication required to view order details.' });
    }

    const { orderId } = req.params;
    if (!orderId) {
      return res.status(400).json({ success: false, message: 'Order ID is required.' });
    }

    const cleanId = orderId.trim().toUpperCase();
    const isObjectId = mongoose.Types.ObjectId.isValid(orderId);
    const query = isObjectId ? { $or: [{ _id: orderId }, { orderId: cleanId }] } : { orderId: cleanId };

    const order = await Order.findOne(query).lean();
    if (!order) {
      return res.status(404).json({ success: false, message: 'Order not found.' });
    }

    if (!isOrderOwnedByCustomer(order, reqUser)) {
      return res.status(403).json({
        success: false,
        message: 'Access denied. You can only view details for your own orders.',
      });
    }

    const computedItemsSum = (order.items || []).reduce(
      (sum, item) => sum + Number(item.price || 0) * Number(item.quantity || 1),
      0
    );
    const storedShipping = Number(order.shippingCharge || 0);
    const resolvedShipping =
      storedShipping > 0
        ? storedShipping
        : !order.isInternationalShipping &&
          computedItemsSum > 0 &&
          Number(order.totalAmount || 0) > computedItemsSum
        ? Math.max(0, Number(order.totalAmount || 0) - computedItemsSum)
        : 0;
    const resolvedSubtotal =
      Number(order.itemsSubtotal) > 0 &&
      Number(order.itemsSubtotal) + resolvedShipping === Number(order.totalAmount || 0)
        ? Number(order.itemsSubtotal)
        : computedItemsSum > 0
        ? computedItemsSum
        : Math.max(0, Number(order.totalAmount || 0) - resolvedShipping);

    return res.status(200).json({
      success: true,
      order: {
        _id: order._id,
        orderId: order.orderId,
        status: order.status,
        paymentStatus: order.paymentStatus || 'PENDING',
        paymentMethod: order.paymentMethod || null,
        paymentGatewayPaymentId: order.paymentGatewayPaymentId || null,
        paidAt: order.paidAt || null,
        itemsSubtotal: resolvedSubtotal,
        shippingCharge: resolvedShipping,
        isInternationalShipping: Boolean(order.isInternationalShipping),
        totalAmount: order.totalAmount,
        trackingId: order.trackingId || '',
        courierPartner: order.courierPartner || 'ST Courier',
        trackingUrl: resolveTrackingUrl(order.courierPartner, order.trackingId),
        confirmedAt: order.confirmedAt || null,
        processingAt: order.processingAt || null,
        dispatchedAt: order.dispatchedAt || null,
        deliveredAt: order.deliveredAt || null,
        cancelledAt: order.cancelledAt || null,
        createdAt: order.createdAt,
        customer: {
          name: order.customer?.name || 'Customer',
          mobile: order.customer?.mobile || '',
          address: order.customer?.address || '',
          city: order.customer?.city || '',
          state: order.customer?.state || '',
          country: order.customer?.country || 'India',
          pincode: order.customer?.pincode || '',
          notes: order.customer?.notes || '',
        },
        items: (order.items || []).map((item) => ({
          product: item.product || null,
          name: item.name,
          quantity: item.quantity,
          price: item.price,
          image: item.image,
          size: item.size,
          colorName: item.colorName,
          pieceCount: item.pieceCount,
        })),
      },
    });
  } catch (err) {
    console.error('[Orders] getMyOrderById error:', err);
    return res.status(500).json({ success: false, message: 'Failed to retrieve order details.' });
  }
};

// ─── GET /api/orders/track/:orderId (Owner-Only Customer Order Tracking) ───────
const trackOrderPublic = async (req, res) => {
  return getMyOrderById(req, res);
};

// Helper: Automatically check stock levels and toggle inStock to false if 0
const ST_COURIER_TRACK_URL = 'https://stcourier.com/track/shipment';

const resolveTrackingUrl = (courierPartner = 'ST Courier', trackingId = '') => {
  const cleanId = String(trackingId || '').trim();
  if (!cleanId) return '';
  if (String(courierPartner || '').toLowerCase().includes('blue')) {
    return `https://www.bluedart.com/tracking?trackNo=${encodeURIComponent(cleanId)}`;
  }
  return ST_COURIER_TRACK_URL;
};

const checkAndUpdateOutOfStock = async (productId) => {
  try {
    const product = await Product.findById(productId);
    if (!product) return;
    let modified = false;

    // Check colorVariants sizes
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
            if (s.inStock && s.stockCount > 0) anySizeInStock = true;
          });
          if (!anySizeInStock && cVar.inStock) {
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
      if (!anyVariantInStock && product.inStock) {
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
        if (s.inStock && s.stockCount > 0) anySizeInStock = true;
      });
      if (!anySizeInStock && product.inStock) {
        product.inStock = false;
        modified = true;
      }
    } else if (typeof product.inStockCount === 'number') {
      if (product.inStockCount <= 0 && product.inStock) {
        product.inStock = false;
        modified = true;
      }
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
            body: `Product "${product.name}" (${product.category || 'Jewellery'}) is now out of stock. Tap to review inventory.`,
            icon: '/pretty-glitz-logo.png',
            data: {
              productId: product._id.toString(),
              url: `/products`,
            },
          }).catch(() => {});
        } catch {
          // Non-critical
        }
      }
    }
  } catch (err) {
    console.error('[Orders] checkAndUpdateOutOfStock error:', err.message);
  }
};

// ─── GET /api/orders/my-orders (Customer lists their orders) ─────────────────
const getMyOrders = async (req, res) => {
  try {
    const userId = req.user?.userId || extractUserId(req);
    const cleanMobile = normalizeCustomerMobile(req.user?.mobile || '');
    if (!userId) {
      return res.status(401).json({ message: 'Authentication required to view orders.' });
    }
    const mobileVariants = buildMobileLookupVariants(cleanMobile);
    const query = mobileVariants.length > 0
      ? { $or: [{ userId }, { 'customer.mobile': { $in: mobileVariants } }] }
      : { userId };
    const orders = await Order.find(query).sort({ createdAt: -1 }).lean();
    return res.status(200).json({ orders });
  } catch (err) {
    console.error('[Orders] getMyOrders error:', err);
    return res.status(500).json({ message: 'Failed to fetch customer orders.' });
  }
};

// ─── PATCH /api/orders/:id/status (Admin updates order status) ─────────────────
const updateOrderStatus = async (req, res) => {
  try {
    const { id } = req.params;
    const { status, internalNotes, trackingId, courierPartner } = req.body;

    const validStatuses = [
      'PENDING',
      'PENDING_WHATSAPP',
      'CONFIRMED',
      'PROCESSING',
      'DISPATCHED',
      'CANCELLED',
    ];
    if (status && !validStatuses.includes(status)) {
      return res.status(400).json({ message: `Invalid status. Allowed: ${validStatuses.join(', ')}` });
    }

    const order = await Order.findOne({
      $or: [{ _id: mongoose.Types.ObjectId.isValid(id) ? id : null }, { orderId: id.toUpperCase() }],
    });

    if (!order) {
      return res.status(404).json({ message: 'Order not found.' });
    }

    const now = new Date();
    if (status) {
      order.status = status;
      if (status === 'CONFIRMED') order.confirmedAt = now;
      if (status === 'PROCESSING') order.processingAt = now;
      if (status === 'DISPATCHED') order.dispatchedAt = now;
      if (status === 'CANCELLED') {
        order.cancelledAt = now;
        try {
          const { processOrderRestoration } = require('../services/inventoryService');
          await processOrderRestoration({
            orderId: order.orderId,
            admin: req.admin || req.user || { username: 'Admin' },
            reason: internalNotes || 'Order status updated to CANCELLED',
          });
        } catch (restoreErr) {
          console.error('[Orders] Failed to restore stock for cancelled order:', restoreErr.message);
        }
      }
    }

    if (trackingId !== undefined) {
      order.trackingId = trackingId ? trackingId.trim() : '';
    }
    if (courierPartner !== undefined) {
      order.courierPartner = courierPartner ? courierPartner.trim() : 'ST Courier';
    }

    if (internalNotes !== undefined) {
      order.internalNotes = internalNotes;
    }

    await order.save();

    // Record status change notification for admin and customer polling
    try {
      await Notification.create({
        forRole: 'admin',
        type: 'ORDER_UPDATE',
        title: `Order #${order.orderId} ${order.status}`,
        message: `Order #${order.orderId} was updated to ${order.status}${order.trackingId ? ` (Tracking: ${order.trackingId})` : ''}.`,
        orderId: order.orderId,
        data: {
          orderId: order.orderId,
          status: order.status,
          trackingId: order.trackingId,
        },
        read: false,
      }).catch(() => {});

      if (status === 'CANCELLED') {
        sendPushToAllAdmins({
          title: `❌ Order Cancelled: #${order.orderId}`,
          body: `Order #${order.orderId} was marked as CANCELLED.`,
          icon: '/pretty-glitz-logo.png',
          data: {
            orderId: order.orderId,
            url: `/orders?id=${order.orderId}`,
          },
        }).catch(() => {});
      }

      // Trigger Customer Push Notification via Firebase Cloud Messaging (FCM)
      try {
        let pushTitle = `Order #${order.orderId} Update`;
        let pushBody = `Your order status has been updated to ${order.status}.`;

        if (order.status === 'DISPATCHED') {
          pushTitle = `📦 Order #${order.orderId} Dispatched!`;
          pushBody = `Your parcel is on its way via ${order.courierPartner || 'ST Courier'}.${
            order.trackingId ? ` Tracking ID: ${order.trackingId}.` : ''
          } Tap to track!`;
        } else if (order.status === 'CONFIRMED') {
          pushTitle = `✅ Order #${order.orderId} Confirmed!`;
          pushBody = 'Your order is confirmed and being prepared with care.';
        } else if (order.status === 'PROCESSING') {
          pushTitle = `⏳ Order #${order.orderId} Processing`;
          pushBody = 'Our atelier is assembling and packing your handcrafted pieces.';
        } else if (order.status === 'CANCELLED') {
          pushTitle = `Order #${order.orderId} Cancelled`;
          pushBody = 'Your order has been cancelled. Reach out if you have any questions.';
        } else if (trackingId && !status) {
          pushTitle = `🚚 Tracking Updated for #${order.orderId}`;
          pushBody = `Courier: ${order.courierPartner || 'ST Courier'}. Tracking ID: ${order.trackingId}. Tap to track!`;
        }

        sendFcmToCustomer(
          {
            orderId: order.orderId,
            mobile: order.customer?.mobile,
            userId: order.userId,
          },
          {
            title: pushTitle,
            body: pushBody,
            url: `/orders/${order.orderId}`,
            orderId: order.orderId,
            type: 'order_status_update',
            icon: '/pretty-glitz-logo.png',
            requireInteraction: true,
          }
        ).catch((fcmErr) => {
          console.warn('[Orders] Customer FCM dispatch caught error:', fcmErr.message);
        });
      } catch (fcmErr) {
        console.warn('[Orders] Could not dispatch customer FCM:', fcmErr.message);
      }

      if (order.userId) {
        // Customer in-app notification
        let notifTitle = `Order #${order.orderId} Update`;
        let notifMsg = `Your order #${order.orderId} status has been updated to ${order.status}.`;
        if (order.status === 'CONFIRMED') {
          notifTitle = `Order #${order.orderId} Confirmed`;
          notifMsg = `Your order #${order.orderId} is confirmed and being prepared with care.`;
        } else if (order.status === 'PROCESSING') {
          notifTitle = `Order #${order.orderId} Processing`;
          notifMsg = `Our artisans are carefully assembling and packing your order #${order.orderId}.`;
        } else if (order.status === 'DISPATCHED') {
          notifTitle = `Order #${order.orderId} Dispatched`;
          notifMsg = `Your order #${order.orderId} has been dispatched via ${order.courierPartner || 'ST Courier'}${
            order.trackingId ? `. Tracking ID: ${order.trackingId}` : ''
          }.`;
        } else if (order.status === 'CANCELLED') {
          notifTitle = `Order #${order.orderId} Cancelled`;
          notifMsg = `Your order #${order.orderId} has been cancelled. Reach out if you have any questions.`;
        }
        await Notification.create({
          userId: order.userId,
          forRole: 'customer',
          type: 'ORDER_UPDATE',
          title: notifTitle,
          message: notifMsg,
          orderId: order.orderId,
          data: {
            orderId: order.orderId,
            status: order.status,
            trackingId: order.trackingId,
            trackingUrl: resolveTrackingUrl(order.courierPartner, order.trackingId),
          },
          read: false,
        }).catch(() => {});
      }

      // Dispatch WhatsApp Order Confirmation / Status Update to customer's account/login number
      const recipientMobile = await whatsappService.resolveOrderRecipientMobile(order);
      const shouldSendWhatsApp = Boolean(
        recipientMobile &&
        (status || (trackingId !== undefined && trackingId.trim() && order.status === 'DISPATCHED'))
      );
      if (shouldSendWhatsApp) {
        try {
          let waRes;
          let sentType = `STATUS_${order.status}`;
          if (status === 'CONFIRMED' && !order.whatsappSentAt) {
            waRes = await whatsappService.sendOrderConfirmation(order);
            sentType = 'ORDER_CONFIRMATION';
          } else {
            waRes = await whatsappService.sendOrderStatusUpdate(order, status || order.status, {
              courierPartner: order.courierPartner,
              trackingId: order.trackingId,
            });
          }
          order.whatsappSentAt = new Date();
          order.whatsappSendCount = (order.whatsappSendCount || 0) + 1;
          order.whatsappDeliveryStatus = waRes.simulated ? 'SIMULATED' : 'SENT';
          order.whatsappLastMessageId = waRes.messageId || null;
          order.whatsappLastSentType = sentType;
          await order.save();
        } catch (waErr) {
          console.warn('[Orders] Automatic WhatsApp status update warning:', waErr.message);
        }
      }
    } catch {
      // Non-critical
    }

    return res.status(200).json({
      success: true,
      message: `Order status updated to ${order.status}`,
      order,
    });
  } catch (err) {
    console.error('[Orders] updateOrderStatus error:', err);
    return res.status(500).json({ message: 'Failed to update order status.' });
  }
};

// ─── POST /api/orders/:id/resend-whatsapp (Admin resends WhatsApp order message) ─
const resendWhatsAppOrderMessage = async (req, res) => {
  try {
    const { id } = req.params;
    const { messageType = 'AUTO', customText } = req.body;

    const isObjectId = mongoose.Types.ObjectId.isValid(id);
    const query = isObjectId ? { _id: id } : { orderId: id.toUpperCase() };

    const order = await Order.findOne(query);
    if (!order) {
      return res.status(404).json({ message: 'Order not found.' });
    }

    const recipientMobile = await whatsappService.resolveOrderRecipientMobile(order);
    if (!recipientMobile) {
      return res.status(400).json({ message: 'Customer phone number is missing on this order.' });
    }

    // Accidental repeat send protection: 30-second cooldown
    const COOLDOWN_MS = 30 * 1000;
    if (order.whatsappSentAt) {
      const elapsed = Date.now() - new Date(order.whatsappSentAt).getTime();
      if (elapsed < COOLDOWN_MS) {
        const remainingSec = Math.ceil((COOLDOWN_MS - elapsed) / 1000);
        return res.status(429).json({
          message: `Please wait ${remainingSec}s before resending another WhatsApp message.`,
          retryAfter: remainingSec,
        });
      }
    }

    let waRes;
    let sentType = messageType;

    if (customText && customText.trim()) {
      waRes = await whatsappService.dispatchWhatsApp({
        to: recipientMobile,
        text: customText.trim(),
      });
      sentType = 'CUSTOM';
    } else if (messageType === 'ORDER_CONFIRMATION' || order.status === 'PENDING_WHATSAPP' || order.status === 'CONFIRMED') {
      waRes = await whatsappService.sendOrderConfirmation(order);
      sentType = 'ORDER_CONFIRMATION';
    } else {
      waRes = await whatsappService.sendOrderStatusUpdate(order, order.status, {
        courierPartner: order.courierPartner,
        trackingId: order.trackingId,
      });
      sentType = `STATUS_${order.status}`;
    }

    order.whatsappSentAt = new Date();
    order.whatsappSendCount = (order.whatsappSendCount || 0) + 1;
    order.whatsappDeliveryStatus = waRes.simulated ? 'SIMULATED' : 'SENT';
    order.whatsappLastMessageId = waRes.messageId || null;
    order.whatsappLastSentType = sentType;
    await order.save();

    const waLink = whatsappService.generateWhatsAppDeepLink(
      recipientMobile,
      `Hello ${order.customer.name}! Following up on your order #${order.orderId} (Status: ${order.status}, Total: ₹${order.totalAmount}).`
    );

    return res.status(200).json({
      success: true,
      message: 'WhatsApp notification resent successfully.',
      simulated: waRes.simulated || false,
      messageId: waRes.messageId,
      order: {
        orderId: order.orderId,
        whatsappSentAt: order.whatsappSentAt,
        whatsappSendCount: order.whatsappSendCount,
        whatsappDeliveryStatus: order.whatsappDeliveryStatus,
        whatsappLastSentType: order.whatsappLastSentType,
      },
      waLink,
    });
  } catch (err) {
    console.error('[Orders] resendWhatsAppOrderMessage error:', err);
    return res.status(500).json({ message: err.message || 'Failed to resend WhatsApp message.' });
  }
};

module.exports = {
  createOrder,
  getOrders,
  getOrderById,
  getMyOrderById,
  trackOrderPublic,
  getMyOrders,
  updateOrderStatus,
  resendWhatsAppOrderMessage,
};

