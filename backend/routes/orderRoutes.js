const express = require('express');
const router = express.Router();
const { protectAdmin, protectCustomer } = require('../middleware/authMiddleware');
const {
  createOrder,
  getOrders,
  getOrderById,
  getMyOrderById,
  trackOrderPublic,
  getMyOrders,
  updateOrderStatus,
  resendWhatsAppOrderMessage,
} = require('../controllers/orderController');

// Customer places order request (disabled - payment required)
router.post('/', createOrder);

// Customer views only their own orders and single order details
router.get('/my-orders', protectCustomer, getMyOrders);
router.get('/my-orders/:orderId', protectCustomer, getMyOrderById);

// Owner-protected Order Tracking endpoint
router.get('/track/:orderId', protectCustomer, trackOrderPublic);

// Admin Order Management
router.get('/', protectAdmin, getOrders);
router.get('/:id', protectAdmin, getOrderById);
router.patch('/:id/status', protectAdmin, updateOrderStatus);
router.post('/:id/resend-whatsapp', protectAdmin, resendWhatsAppOrderMessage);

module.exports = router;

