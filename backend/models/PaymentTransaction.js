const mongoose = require('mongoose');

const paymentItemSnapshotSchema = new mongoose.Schema(
  {
    product: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'Product',
      required: true,
    },
    name: { type: String, required: true },
    price: { type: Number, required: true, min: 0 },
    quantity: { type: Number, required: true, min: 1 },
    colorVariantId: { type: mongoose.Schema.Types.ObjectId, default: null },
    colorName: { type: String, default: null },
    sizeVariantId: { type: mongoose.Schema.Types.ObjectId, default: null },
    size: { type: String, default: null },
    pieceCount: { type: Number, default: null },
    image: { type: String, default: '' },
    variantKey: { type: String, default: '' },
  },
  { _id: false }
);

const paymentTransactionSchema = new mongoose.Schema(
  {
    receiptId: {
      type: String,
      required: true,
      unique: true,
      trim: true,
      index: true,
    },
    idempotencyKey: {
      type: String,
      trim: true,
      index: true,
      sparse: true,
    },
    gateway: {
      type: String,
      enum: ['RAZORPAY', 'RAZORPAY_TEST'],
      default: 'RAZORPAY',
    },
    razorpayOrderId: {
      type: String,
      trim: true,
      unique: true,
      sparse: true,
      index: true,
    },
    razorpayPaymentId: {
      type: String,
      trim: true,
      index: true,
      sparse: true,
    },
    razorpaySignature: {
      type: String,
      default: null,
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
      city: { type: String, default: '', trim: true },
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
      type: [paymentItemSnapshotSchema],
      validate: [(val) => Array.isArray(val) && val.length > 0, 'Payment must include at least one item.'],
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
    amountRupees: {
      type: Number,
      required: true,
      min: 1,
    },
    amountPaise: {
      type: Number,
      required: true,
      min: 100,
    },
    currency: {
      type: String,
      default: 'INR',
      uppercase: true,
    },
    status: {
      type: String,
      enum: [
        'CREATED',
        'PROCESSING_ORDER',
        'PAID',
        'FAILED',
        'EXPIRED',
        'REFUNDED_STOCK_UNAVAILABLE',
        'NEEDS_MANUAL_REFUND',
      ],
      default: 'CREATED',
      index: true,
    },
    orderId: {
      type: String,
      default: null,
      index: true,
      sparse: true,
    },
    verifiedVia: {
      type: String,
      enum: ['CHECKOUT_VERIFY', 'WEBHOOK', 'TEST_MODE', null],
      default: null,
    },
    failureReason: {
      type: String,
      default: '',
    },
    refundId: {
      type: String,
      default: null,
    },
    paidAt: {
      type: Date,
      default: null,
    },
    gatewayPayload: {
      type: mongoose.Schema.Types.Mixed,
      default: null,
    },
  },
  { timestamps: true }
);

paymentTransactionSchema.index({ createdAt: -1 });
// Automatically purge abandoned / unpaid checkout attempts after 30 days (keep PAID & REFUNDED forever)
paymentTransactionSchema.index(
  { createdAt: 1 },
  {
    expireAfterSeconds: 30 * 24 * 60 * 60,
    partialFilterExpression: { status: { $in: ['CREATED', 'FAILED', 'EXPIRED'] } },
  }
);

module.exports = mongoose.model('PaymentTransaction', paymentTransactionSchema);
