const https = require('https');
const crypto = require('crypto');

const getKeyId = () => (process.env.RAZORPAY_KEY_ID || '').trim();
const getKeySecret = () => (process.env.RAZORPAY_KEY_SECRET || '').trim();
const getWebhookSecret = () => (process.env.RAZORPAY_WEBHOOK_SECRET || '').trim();

const isRazorpayConfigured = () => Boolean(getKeyId() && getKeySecret());

const isTestPaymentModeAllowed = () => {
  if (isRazorpayConfigured()) return false;
  if (process.env.ALLOW_TEST_PAYMENT === 'true') return true;
  if (process.env.ALLOW_TEST_PAYMENT === 'false') return false;
  return process.env.NODE_ENV !== 'production';
};

/**
 * Low-level HTTPS JSON request to Razorpay REST API v1.
 */
const razorpayRequest = (method, path, bodyObj = null) => {
  const keyId = getKeyId();
  const keySecret = getKeySecret();
  if (!keyId || !keySecret) {
    throw new Error('Razorpay API credentials (RAZORPAY_KEY_ID, RAZORPAY_KEY_SECRET) are not configured.');
  }

  const auth = Buffer.from(`${keyId}:${keySecret}`).toString('base64');
  const postData = bodyObj ? JSON.stringify(bodyObj) : null;

  return new Promise((resolve, reject) => {
    const headers = {
      Authorization: `Basic ${auth}`,
      'Content-Type': 'application/json',
    };
    if (postData) {
      headers['Content-Length'] = Buffer.byteLength(postData);
    }

    const req = https.request(
      {
        hostname: 'api.razorpay.com',
        port: 443,
        path: `/v1${path}`,
        method,
        headers,
      },
      (res) => {
        let data = '';
        res.on('data', (chunk) => {
          data += chunk;
        });
        res.on('end', () => {
          try {
            const parsed = JSON.parse(data || '{}');
            if (res.statusCode >= 200 && res.statusCode < 300) {
              resolve(parsed);
            } else {
              const errMsg = parsed?.error?.description || parsed?.error?.reason || `Razorpay HTTP ${res.statusCode}`;
              const err = new Error(errMsg);
              err.statusCode = res.statusCode;
              err.razorpayError = parsed?.error;
              reject(err);
            }
          } catch {
            reject(new Error(`Invalid JSON from Razorpay (HTTP ${res.statusCode}): ${data}`));
          }
        });
      }
    );

    req.on('error', (err) => reject(err));
    req.setTimeout(15000, () => {
      req.destroy(new Error('Razorpay API request timed out'));
    });

    if (postData) {
      req.write(postData);
    }
    req.end();
  });
};

const createGatewayOrder = async ({ amountPaise, currency = 'INR', receipt, notes = {} }) => {
  return await razorpayRequest('POST', '/orders', {
    amount: amountPaise,
    currency,
    receipt,
    payment_capture: 1,
    notes,
  });
};

const fetchGatewayPayment = async (paymentId) => {
  return await razorpayRequest('GET', `/payments/${encodeURIComponent(paymentId)}`);
};

const captureGatewayPayment = async (paymentId, amountPaise, currency = 'INR') => {
  return await razorpayRequest('POST', `/payments/${encodeURIComponent(paymentId)}/capture`, {
    amount: amountPaise,
    currency,
  });
};

const refundGatewayPayment = async (paymentId, amountPaise = null, notes = {}) => {
  const payload = { notes };
  if (amountPaise && Number.isFinite(amountPaise)) {
    payload.amount = amountPaise;
  }
  return await razorpayRequest('POST', `/payments/${encodeURIComponent(paymentId)}/refund`, payload);
};

/**
 * Constant-time HMAC-SHA256 verification for Razorpay Checkout handler callback:
 * HMAC_SHA256(razorpay_order_id + "|" + razorpay_payment_id, RAZORPAY_KEY_SECRET)
 */
const verifyCheckoutSignature = ({ razorpayOrderId, razorpayPaymentId, razorpaySignature }) => {
  const secret = getKeySecret();
  if (!secret || !razorpayOrderId || !razorpayPaymentId || !razorpaySignature) {
    return false;
  }

  const expected = crypto
    .createHmac('sha256', secret)
    .update(`${razorpayOrderId}|${razorpayPaymentId}`)
    .digest('hex');

  const expectedBuf = Buffer.from(expected, 'utf8');
  const receivedBuf = Buffer.from(String(razorpaySignature), 'utf8');
  if (expectedBuf.length !== receivedBuf.length) {
    return false;
  }
  return crypto.timingSafeEqual(expectedBuf, receivedBuf);
};

/**
 * Constant-time HMAC-SHA256 verification for Razorpay Webhook `X-Razorpay-Signature` header.
 */
const verifyWebhookSignature = (rawBodyBufferOrString, signatureHeader) => {
  const webhookSecret = getWebhookSecret();
  if (!webhookSecret || !rawBodyBufferOrString || !signatureHeader) {
    return false;
  }

  const expected = crypto
    .createHmac('sha256', webhookSecret)
    .update(rawBodyBufferOrString)
    .digest('hex');

  const expectedBuf = Buffer.from(expected, 'utf8');
  const receivedBuf = Buffer.from(String(signatureHeader), 'utf8');
  if (expectedBuf.length !== receivedBuf.length) {
    return false;
  }
  return crypto.timingSafeEqual(expectedBuf, receivedBuf);
};

module.exports = {
  getKeyId,
  isRazorpayConfigured,
  isTestPaymentModeAllowed,
  createGatewayOrder,
  fetchGatewayPayment,
  captureGatewayPayment,
  refundGatewayPayment,
  verifyCheckoutSignature,
  verifyWebhookSignature,
};
