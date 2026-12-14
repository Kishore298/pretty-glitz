const mongoose = require('mongoose');

const orderItemSchema = new mongoose.Schema(
  {
    product: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'Product',
      required: false,
    },
    name: {
      type: String,
      required: true,
    },
    price: {
      type: Number,
      required: true,
    },
    quantity: {
      type: Number,
      required: true,
      min: 1,
      default: 1,
    },
    // Variation tracking for immutable audit trail
    colorVariantId: {
      type: mongoose.Schema.Types.ObjectId,
      default: null,
    },
    colorName: {
      type: String,
      default: null,
    },
    sizeVariantId: {
      type: mongoose.Schema.Types.ObjectId,
      default: null,
    },
    size: {
      type: String,
      default: null,
    },
    pieceCount: {
      type: Number,
      default: null,
    },
    image: {
      type: String,
      default: '',
    },
    variantKey: {
      type: String,
      default: '',
    },
  },
  { _id: true }
);

const orderSchema = new mongoose.Schema(
  {
    orderId: {
      type: String,
      required: true,
      unique: true,
      trim: true,
      uppercase: true,
      index: true,
    },
    idempotencyKey: {
      type: String,
      index: true,
      sparse: true,
    },
    userId: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'User',
      default: null,
      index: true,
    },
    customer: {
      name: { type: String, required: true, trim: true },
      mobile: { type: String, required: true, trim: true },
      address: { type: String, required: true, trim: true },
      city: { type: String, required: true, trim: true },
      state: { type: String, default: '', trim: true },
      country: { type: String, default: 'India', trim: true },
      pincode: { type: String, default: '', trim: true },
      notes: { type: String, default: '', trim: true },
    },
    isInternationalShipping: {
      type: Boolean,
      default: false,
    },
    items: {
      type: [orderItemSchema],
      validate: [(val) => val && val.length > 0, 'Order must contain at least one item.'],
    },
    itemsSubtotal: {
      type: Number,
      default: 0,
      min: 0,
    },
    shippingCharge: {
      type: Number,
      default: 0,
      min: 0,
    },
    totalAmount: {
      type: Number,
      required: true,
      min: 0,
    },
    // Payment verification & audit trail
    paymentStatus: {
      type: String,
      enum: ['PENDING', 'PAID', 'FAILED', 'REFUNDED'],
      default: 'PENDING',
      index: true,
    },
    paymentMethod: {
      type: String,
      enum: ['RAZORPAY', 'RAZORPAY_TEST', 'WHATSAPP_LEGACY'],
      default: 'RAZORPAY',
    },
    paymentGatewayOrderId: {
      type: String,
      default: null,
      index: true,
      sparse: true,
    },
    paymentGatewayPaymentId: {
      type: String,
      default: null,
      index: true,
      sparse: true,
    },
    paymentGatewaySignature: {
      type: String,
      default: null,
    },
    paymentTransactionId: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'PaymentTransaction',
      default: null,
    },
    paidAt: {
      type: Date,
      default: null,
    },
    status: {
      type: String,
      enum: ['PENDING', 'PENDING_WHATSAPP', 'CONFIRMED', 'PROCESSING', 'DISPATCHED', 'CANCELLED'],
      default: 'CONFIRMED',
      index: true,
    },
    trackingId: {
      type: String,
      default: '',
      trim: true,
    },
    courierPartner: {
      type: String,
      default: 'ST Courier',
      trim: true,
    },
    whatsappSentAt: {
      type: Date,
      default: null,
    },
    whatsappSendCount: {
      type: Number,
      default: 0,
    },
    whatsappDeliveryStatus: {
      type: String,
      enum: ['PENDING', 'SENT', 'DELIVERED', 'FAILED', 'SIMULATED'],
      default: 'PENDING',
    },
    whatsappLastMessageId: {
      type: String,
      default: null,
    },
    whatsappLastSentType: {
      type: String,
      default: null,
    },
    adminWhatsappNotifiedAt: {
      type: Date,
      default: null,
    },
    adminWhatsappStatus: {
      type: String,
      enum: ['PENDING', 'SENT', 'FAILED', 'SIMULATED'],
      default: 'PENDING',
    },
    adminWhatsappMessageId: {
      type: String,
      default: null,
    },
    confirmedAt: {
      type: Date,
      default: null,
    },
    dispatchedAt: {
      type: Date,
      default: null,
    },
    deliveredAt: {
      type: Date,
      default: null,
    },
    cancelledAt: {
      type: Date,
      default: null,
    },
    stockDeducted: {
      type: Boolean,
      default: false,
    },
    stockRestored: {
      type: Boolean,
      default: false,
    },
    internalNotes: {
      type: String,
      default: '',
    },
  },
  { timestamps: true }
);

// Helpful index for admin querying by status and date
orderSchema.index({ status: 1, createdAt: -1 });

module.exports = mongoose.model('Order', orderSchema);
