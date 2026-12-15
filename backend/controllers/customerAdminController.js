const mongoose = require('mongoose');
const Order = require('../models/Order');
const User = require('../models/User');
const Cart = require('../models/Cart');
const Wishlist = require('../models/Wishlist');
const Product = require('../models/Product');
const whatsappService = require('../services/whatsappService');
const {
  normalizeCustomerMobile,
  formatDisplayPhone,
  buildMobileLookupVariants,
  toWhatsAppDigits,
} = require('../utils/phoneHelper');

const canonicalCustomerKey = (raw) => {
  const norm = normalizeCustomerMobile(raw);
  if (norm) return norm;
  return String(raw || '').replace(/\D/g, '').slice(-10);
};

/**
 * GET /api/admin/customers
 * Aggregates all customer accounts, order records, and saved cart/wishlist counts.
 */
const getCustomers = async (req, res) => {
  try {
    const { search, sortBy = 'totalSpend', sortOrder = 'desc' } = req.query;

    // Fetch orders, registered customers, carts, wishlists, and existing product IDs in parallel
    const [orders, registeredUsers, carts, wishlists, existingProducts] = await Promise.all([
      Order.find({}).sort({ createdAt: -1 }).lean(),
      User.find({ role: 'customer' }).lean(),
      Cart.find({}).select('userId items.product items.quantity').lean(),
      Wishlist.find({}).select('userId products').lean(),
      Product.find({}).select('_id').lean(),
    ]);

    const existingProductIds = new Set(existingProducts.map((p) => String(p._id)));

    const cartStatsByUserId = new Map();
    carts.forEach((c) => {
      if (!c.userId) return;
      const items = (Array.isArray(c.items) ? c.items : []).filter(
        (item) => item && item.product && existingProductIds.has(String(item.product))
      );
      const totalQty = items.reduce((sum, item) => sum + (Number(item.quantity) || 1), 0);
      cartStatsByUserId.set(String(c.userId), {
        totalQty,
        distinctCount: items.length,
      });
    });

    const wishlistCountByUserId = new Map();
    wishlists.forEach((w) => {
      if (!w.userId) return;
      const products = (Array.isArray(w.products) ? w.products : []).filter(
        (pid) => pid && existingProductIds.has(String(pid))
      );
      wishlistCountByUserId.set(String(w.userId), products.length);
    });

    // Map by canonical phone key (10-digit Indian or +<E.164> international)
    const customerMap = new Map();

    // Add registered users first
    registeredUsers.forEach((u) => {
      const key = canonicalCustomerKey(u.mobile);
      if (key) {
        const uid = String(u._id);
        const cartStats = cartStatsByUserId.get(uid) || { totalQty: 0, distinctCount: 0 };
        const wishlistCount = wishlistCountByUserId.get(uid) || 0;
        customerMap.set(key, {
          id: u._id,
          userId: u._id,
          name: u.name || 'Customer',
          phone: key,
          displayPhone: formatDisplayPhone(u.mobile || key),
          waDigits: toWhatsAppDigits(u.mobile || key),
          isRegistered: true,
          registeredAt: u.createdAt,
          totalOrders: 0,
          totalSpend: 0,
          orders: [],
          statusCounts: {},
          lastOrderDate: null,
          firstOrderDate: null,
          city: '',
          address: '',
          cartItemsCount: cartStats.totalQty,
          cartDistinctCount: cartStats.distinctCount,
          wishlistItemsCount: wishlistCount,
        });
      }
    });

    // Aggregate orders
    orders.forEach((ord) => {
      const rawPhone = ord.customer?.mobile || ord.customerPhone || ord.shippingAddress?.phone || '';
      const key = canonicalCustomerKey(rawPhone);
      if (!key) return;

      const ordCustomerName = ord.customer?.name || ord.customerName || ord.shippingAddress?.fullName || '';
      const ordCity = ord.customer?.city || ord.customerCity || ord.shippingAddress?.city || '';
      const ordAddress = ord.customer?.address || ord.customerAddress || ord.shippingAddress?.streetAddress || '';

      let cust = customerMap.get(key);
      if (!cust) {
        const uid = ord.userId ? String(ord.userId) : '';
        const cartStats = uid ? (cartStatsByUserId.get(uid) || { totalQty: 0, distinctCount: 0 }) : { totalQty: 0, distinctCount: 0 };
        const wishlistCount = uid ? (wishlistCountByUserId.get(uid) || 0) : 0;
        cust = {
          id: ord.userId || null,
          userId: ord.userId || null,
          name: ordCustomerName || 'Guest Customer',
          phone: key,
          displayPhone: formatDisplayPhone(rawPhone || key),
          waDigits: toWhatsAppDigits(rawPhone || key),
          isRegistered: false,
          registeredAt: null,
          totalOrders: 0,
          totalSpend: 0,
          orders: [],
          statusCounts: {},
          lastOrderDate: null,
          firstOrderDate: null,
          city: '',
          address: '',
          cartItemsCount: cartStats.totalQty,
          cartDistinctCount: cartStats.distinctCount,
          wishlistItemsCount: wishlistCount,
        };
        customerMap.set(key, cust);
      } else if (!cust.userId && ord.userId) {
        const uid = String(ord.userId);
        cust.id = ord.userId;
        cust.userId = ord.userId;
        const cartStats = cartStatsByUserId.get(uid) || { totalQty: 0, distinctCount: 0 };
        cust.cartItemsCount = cartStats.totalQty;
        cust.cartDistinctCount = cartStats.distinctCount;
        cust.wishlistItemsCount = wishlistCountByUserId.get(uid) || 0;
      }

      // Update name if customer has a more specific name on order
      if (ordCustomerName && (cust.name === 'Customer' || cust.name === 'Guest Customer')) {
        cust.name = ordCustomerName;
      }

      cust.totalOrders += 1;
      const orderAmount = Number(ord.totalAmount) || 0;
      cust.totalSpend += orderAmount;

      // Status breakdown
      const status = ord.status || 'PENDING';
      cust.statusCounts[status] = (cust.statusCounts[status] || 0) + 1;

      // Dates
      const ordDate = new Date(ord.createdAt);
      if (!cust.lastOrderDate || ordDate > new Date(cust.lastOrderDate)) {
        cust.lastOrderDate = ord.createdAt;
      }
      if (!cust.firstOrderDate || ordDate < new Date(cust.firstOrderDate)) {
        cust.firstOrderDate = ord.createdAt;
      }

      // Latest address & city
      if (!cust.city && ordCity) {
        cust.city = ordCity;
      }
      if (!cust.address && ordAddress) {
        cust.address = ordAddress;
      }
    });

    // Convert map to array and compute derived metrics
    let customerList = Array.from(customerMap.values()).map((c) => ({
      ...c,
      averageOrderValue: c.totalOrders > 0 ? Math.round(c.totalSpend / c.totalOrders) : 0,
      repeatCustomer: c.totalOrders > 1,
    }));

    // Filter by search query if provided
    if (search && search.trim()) {
      const q = search.trim().toLowerCase();
      customerList = customerList.filter(
        (c) =>
          c.name.toLowerCase().includes(q) ||
          c.phone.toLowerCase().includes(q) ||
          (c.displayPhone && c.displayPhone.toLowerCase().includes(q)) ||
          (c.city && c.city.toLowerCase().includes(q))
      );
    }

    // Sort customers
    customerList.sort((a, b) => {
      let valA = a[sortBy];
      let valB = b[sortBy];
      if (sortBy === 'lastOrderDate') {
        valA = a.lastOrderDate ? new Date(a.lastOrderDate).getTime() : 0;
        valB = b.lastOrderDate ? new Date(b.lastOrderDate).getTime() : 0;
      }
      if (sortOrder === 'asc') {
        return valA > valB ? 1 : -1;
      }
      return valA < valB ? 1 : -1;
    });

    // Overall KPI statistics
    const totalCustomers = customerMap.size;
    const repeatCustomers = Array.from(customerMap.values()).filter((c) => c.totalOrders > 1).length;
    const totalRevenue = Array.from(customerMap.values()).reduce((sum, c) => sum + c.totalSpend, 0);
    const totalOrdersCount = orders.length;
    const overallAOV = totalOrdersCount > 0 ? Math.round(totalRevenue / totalOrdersCount) : 0;
    const repeatRate = totalCustomers > 0 ? Math.round((repeatCustomers / totalCustomers) * 100) : 0;

    return res.status(200).json({
      success: true,
      stats: {
        totalCustomers,
        repeatCustomers,
        repeatRate,
        totalRevenue,
        totalOrdersCount,
        overallAOV,
      },
      customers: customerList,
    });
  } catch (err) {
    console.error('[customerAdminController] getCustomers error:', err);
    return res.status(500).json({ message: 'Failed to retrieve customer analytics.' });
  }
};

/**
 * GET /api/admin/customers/:phone/orders
 * Retrieves the complete order history and detailed line items for a specific customer.
 */
const getCustomerOrders = async (req, res) => {
  try {
    const { phone } = req.params;
    if (!phone) return res.status(400).json({ message: 'Phone number is required.' });

    const canonical = canonicalCustomerKey(phone);
    const variants = buildMobileLookupVariants(canonical);
    if (!variants.includes(phone)) variants.push(phone);

    const orders = await Order.find({
      $or: [
        { 'customer.mobile': { $in: variants } },
        { customerPhone: { $in: variants } },
        { 'shippingAddress.phone': { $in: variants } },
      ],
    })
      .sort({ createdAt: -1 })
      .lean();

    // Registered user profile if available
    const user = await User.findOne({ mobile: { $in: variants }, role: 'customer' }).select('-password').lean();

    return res.status(200).json({
      success: true,
      phone: canonical,
      user,
      orders,
    });
  } catch (err) {
    console.error('[customerAdminController] getCustomerOrders error:', err);
    return res.status(500).json({ message: 'Failed to retrieve customer order details.' });
  }
};

/**
 * GET /api/admin/customers/:identifier/bag-wishlist
 * Retrieves saved Cart items and Wishlist products for a customer (by userId or phone).
 */
const getCustomerBagAndWishlist = async (req, res) => {
  try {
    const { identifier } = req.params;
    const { userId: queryUserId } = req.query;

    let user = null;
    if (queryUserId && mongoose.Types.ObjectId.isValid(queryUserId)) {
      user = await User.findOne({ _id: queryUserId, role: 'customer' }).select('-password').lean();
    } else if (identifier && mongoose.Types.ObjectId.isValid(identifier)) {
      user = await User.findOne({ _id: identifier, role: 'customer' }).select('-password').lean();
    }

    if (!user && identifier) {
      const canonical = canonicalCustomerKey(identifier);
      const variants = buildMobileLookupVariants(canonical);
      if (!variants.includes(identifier)) variants.push(identifier);
      user = await User.findOne({ mobile: { $in: variants }, role: 'customer' }).select('-password').lean();
    }

    if (!user) {
      return res.status(200).json({
        success: true,
        isRegistered: false,
        cartItems: [],
        wishlistItems: [],
        cartTotal: 0,
      });
    }

    const [cart, wishlist] = await Promise.all([
      Cart.findOne({ userId: user._id })
        .populate('items.product', 'name price originalPrice images category inStock isActive colorVariants')
        .lean(),
      Wishlist.findOne({ userId: user._id })
        .populate('products', 'name price originalPrice images category inStock isActive colorVariants')
        .lean(),
    ]);

    const cartItems = (cart?.items || [])
      .filter((item) => item && item.product)
      .map((item) => {
        const p = item.product;
        let resolvedImage = p.images?.[0]?.url || '';
        if (Array.isArray(p.colorVariants) && p.colorVariants.length > 0) {
          const matchedColor =
            (item.colorVariantId &&
              p.colorVariants.find((c) => String(c._id) === String(item.colorVariantId))) ||
            (item.colorName &&
              p.colorVariants.find(
                (c) => String(c.colorName || '').trim().toLowerCase() === String(item.colorName).trim().toLowerCase()
              ));
          if (matchedColor?.images?.[0]?.url) {
            resolvedImage = matchedColor.images[0].url;
          } else if (!resolvedImage && p.colorVariants[0]?.images?.[0]?.url) {
            resolvedImage = p.colorVariants[0].images[0].url;
          }
        }
        const unitPrice = Number(item.price ?? p.price ?? 0);
        const qty = Number(item.quantity) || 1;
        return {
          _id: item._id,
          productId: p._id,
          name: p.name,
          category: p.category || '',
          image: resolvedImage,
          colorName: item.colorName || null,
          size: item.size || null,
          pieceCount: item.pieceCount || null,
          quantity: qty,
          price: unitPrice,
          lineTotal: unitPrice * qty,
          inStock: p.isActive !== false && p.inStock !== false,
        };
      });

    const wishlistItems = (wishlist?.products || [])
      .filter(Boolean)
      .map((p) => ({
        productId: p._id,
        name: p.name,
        category: p.category || '',
        price: Number(p.price || 0),
        originalPrice: p.originalPrice != null ? Number(p.originalPrice) : null,
        image: p.images?.[0]?.url || p.colorVariants?.[0]?.images?.[0]?.url || '',
        inStock: p.isActive !== false && p.inStock !== false,
        isActive: p.isActive !== false,
      }));

    const cartTotal = cartItems.reduce((sum, i) => sum + i.lineTotal, 0);

    return res.status(200).json({
      success: true,
      isRegistered: true,
      cartUpdatedAt: cart?.updatedAt || null,
      wishlistUpdatedAt: wishlist?.updatedAt || null,
      cartItems,
      wishlistItems,
      cartTotal,
    });
  } catch (err) {
    console.error('[customerAdminController] getCustomerBagAndWishlist error:', err);
    return res.status(500).json({ message: 'Failed to retrieve customer cart and wishlist.' });
  }
};

/**
 * POST /api/admin/customers/send-whatsapp-offer
 * Allows admins to dispatch custom offer WhatsApp messages to customers.
 */
const sendCustomerWhatsAppOffer = async (req, res) => {
  try {
    const { customerPhone, customerName, offerMessage } = req.body;

    if (!customerPhone) {
      return res.status(400).json({ message: 'Customer phone number is required.' });
    }

    const cleanPhone = String(customerPhone).replace(/\D/g, '').slice(-10);
    if (!/^[6-9]\d{9}$/.test(cleanPhone)) {
      return res.status(400).json({ message: 'Please enter a valid 10-digit Indian phone number.' });
    }

    if (!offerMessage || !offerMessage.trim()) {
      return res.status(400).json({ message: 'Offer message text cannot be empty.' });
    }

    const result = await whatsappService.sendCustomOffer({
      phone: cleanPhone,
      customerName: customerName ? customerName.trim() : '',
      offerText: offerMessage.trim(),
    });

    const waLink = whatsappService.generateWhatsAppDeepLink(
      cleanPhone,
      `✨ PrettyGlitz Special Offer ✨\n\n${customerName ? `Dear ${customerName},\n\n` : ''}${offerMessage.trim()}`
    );

    return res.status(200).json({
      success: true,
      message: 'Custom offer message sent successfully to customer WhatsApp.',
      simulated: result.simulated || false,
      messageId: result.messageId,
      waLink,
    });
  } catch (err) {
    console.error('[customerAdminController] sendCustomerWhatsAppOffer error:', err);
    return res.status(500).json({ message: err.message || 'Failed to dispatch WhatsApp offer message.' });
  }
};

module.exports = {
  getCustomers,
  getCustomerOrders,
  getCustomerBagAndWishlist,
  sendCustomerWhatsAppOffer,
};
