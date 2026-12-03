const https = require('https');

/**
 * Retrieves the business support WhatsApp number configured in the environment.
 */
const getBusinessWhatsAppNumber = () => {
  return (
    process.env.BUSINESS_WHATSAPP_NUMBER ||
    process.env.WHATSAPP_NUMBER ||
    process.env.REACT_APP_WHATSAPP_NUMBER ||
    '+91 70107 37706'
  ).trim();
};

/**
 * Retrieves the Admin's personal/operations WhatsApp number to receive new paid order alerts.
 */
const getAdminWhatsAppNumber = () => {
  return (
    process.env.ADMIN_WHATSAPP_NUMBER ||
    process.env.BUSINESS_WHATSAPP_NUMBER ||
    process.env.WHATSAPP_NUMBER ||
    '+91 70107 37706'
  ).trim();
};

/**
 * Normalizes a phone number into E.164 digit format required by Meta WhatsApp Cloud API.
 * Defaults 10-digit Indian numbers to country code 91.
 */
const normalizeWhatsAppPhone = (raw) => {
  const digits = String(raw || '').replace(/\D/g, '');
  if (!digits) return '';
  if (digits.length === 10 && /^[6-9]\d{9}$/.test(digits)) {
    return `91${digits}`;
  }
  return digits;
};

/**
 * Appends standard support contact information to any WhatsApp text message string.
 */
const appendSupportInfo = (messageText) => {
  const businessNumber = getBusinessWhatsAppNumber();
  const supportLine = `For support, contact: ${businessNumber}`;
  if (!messageText || typeof messageText !== 'string') return supportLine;
  if (messageText.includes('For support, contact:')) return messageText;
  return `${messageText.trim()}\n\n${supportLine}`;
};

/**
 * Checks whether Meta WhatsApp Cloud API credentials are configured.
 */
const isWhatsAppConfigured = () => {
  return Boolean(
    process.env.WHATSAPP_PHONE_NUMBER_ID &&
    process.env.WHATSAPP_PHONE_NUMBER_ID.trim() &&
    process.env.WHATSAPP_ACCESS_TOKEN &&
    process.env.WHATSAPP_ACCESS_TOKEN.trim()
  );
};

/**
 * Builds a Meta WhatsApp Cloud API template object.
 * Sanitizes parameter values (Meta rejects newlines/tabs/excessive spaces inside template params).
 */
const buildTemplatePayload = (templateName, bodyParams = [], options = {}) => {
  const cleanParam = (val) =>
    String(val ?? '')
      .replace(/[\r\n\t]+/g, ' ')
      .replace(/\s{4,}/g, ' ')
      .trim() || '-';

  const components = [];
  if (Array.isArray(bodyParams) && bodyParams.length > 0) {
    components.push({
      type: 'body',
      parameters: bodyParams.map((p) => ({
        type: 'text',
        text: cleanParam(p),
      })),
    });
  }

  if (options.urlButtonParam) {
    components.push({
      type: 'button',
      sub_type: 'url',
      index: String(options.urlButtonIndex ?? 0),
      parameters: [{ type: 'text', text: cleanParam(options.urlButtonParam) }],
    });
  }

  return {
    name: templateName,
    language: {
      code: options.languageCode || process.env.WHATSAPP_TEMPLATE_LANGUAGE || 'en_US',
    },
    ...(components.length > 0 ? { components } : {}),
  };
};

/**
 * Formats a WhatsApp deep-link URL (wa.me) for manual Admin follow-up chat if ever needed.
 */
const generateWhatsAppDeepLink = (mobile, messageText = '') => {
  const cleanPhone = normalizeWhatsAppPhone(mobile);
  const formattedText = appendSupportInfo(messageText);
  return `https://wa.me/${cleanPhone}?text=${encodeURIComponent(formattedText)}`;
};

/**
 * Low-level dispatch to Meta WhatsApp Cloud API or safe development simulation.
 */
const dispatchWhatsApp = async ({ to, text = '', template = null, imageUrl = '' }) => {
  const cleanPhone = normalizeWhatsAppPhone(to);
  if (!cleanPhone) {
    throw new Error('Valid recipient WhatsApp phone number is required.');
  }

  const phoneNumberId = (process.env.WHATSAPP_PHONE_NUMBER_ID || '').trim();
  const accessToken = (process.env.WHATSAPP_ACCESS_TOKEN || '').trim();
  const apiVersion = (process.env.WHATSAPP_API_VERSION || 'v21.0').trim();

  const fullText = text ? appendSupportInfo(text) : '';

  // If Meta Cloud API credentials are unconfigured, run in safe simulation mode
  if (!phoneNumberId || !accessToken) {
    const preview = template
      ? `[TEMPLATE: ${template.name} (${template.language?.code || 'en_US'})]\nParams: ${JSON.stringify(
          template.components?.[0]?.parameters?.map((p) => p.text) || []
        )}\n${fullText ? `Preview:\n${fullText}` : ''}`
      : fullText;

    console.log(
      `\x1b[36m[WhatsApp Cloud API Simulation]\x1b[0m To: \x1b[32m+${cleanPhone}\x1b[0m\n` +
      `-----------------------------------------\n` +
      `${preview}\n` +
      `-----------------------------------------`
    );
    return {
      success: true,
      simulated: true,
      templateUsed: template?.name || null,
      messageId: `sim_${Date.now()}_${Math.random().toString(36).substring(2, 7)}`,
      to: cleanPhone,
      text: preview,
    };
  }

  let payloadObj;
  if (template) {
    payloadObj = {
      messaging_product: 'whatsapp',
      recipient_type: 'individual',
      to: cleanPhone,
      type: 'template',
      template,
    };
  } else if (imageUrl && imageUrl.trim()) {
    payloadObj = {
      messaging_product: 'whatsapp',
      recipient_type: 'individual',
      to: cleanPhone,
      type: 'image',
      image: {
        link: imageUrl.trim(),
        caption: fullText,
      },
    };
  } else {
    payloadObj = {
      messaging_product: 'whatsapp',
      recipient_type: 'individual',
      to: cleanPhone,
      type: 'text',
      text: {
        preview_url: false,
        body: fullText,
      },
    };
  }

  const postData = JSON.stringify(payloadObj);

  return new Promise((resolve, reject) => {
    const options = {
      hostname: 'graph.facebook.com',
      port: 443,
      path: `/${apiVersion}/${phoneNumberId}/messages`,
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${accessToken}`,
        'Content-Length': Buffer.byteLength(postData),
      },
    };

    const req = https.request(options, (res) => {
      let data = '';
      res.on('data', (chunk) => {
        data += chunk;
      });
      res.on('end', () => {
        try {
          const parsed = JSON.parse(data);
          if (res.statusCode >= 200 && res.statusCode < 300) {
            console.log(`[WhatsApp Cloud API] Dispatched to +${cleanPhone}:`, parsed.messages?.[0]?.id);
            resolve({
              success: true,
              simulated: false,
              templateUsed: template?.name || null,
              messageId: parsed.messages?.[0]?.id,
              to: cleanPhone,
            });
          } else {
            console.warn('[WhatsApp Cloud API] Meta API response error:', parsed);
            reject(new Error(parsed.error?.message || `Meta API HTTP ${res.statusCode}`));
          }
        } catch {
          reject(new Error(`Failed to parse Meta API response: ${data}`));
        }
      });
    });

    req.on('error', (err) => {
      console.error('[WhatsApp Cloud API] Network error:', err.message);
      reject(err);
    });

    req.write(postData);
    req.end();
  });
};

/**
 * 1. 6-Digit OTP Verification Message
 * Uses Meta Authentication Template (`WHATSAPP_OTP_TEMPLATE_NAME`) when configured.
 */
const sendWhatsAppOtp = async (mobile, otp) => {
  const otpStr = String(otp).trim();
  const otpTemplateName = (process.env.WHATSAPP_OTP_TEMPLATE_NAME || '').trim();
  const includeAuthButton = process.env.WHATSAPP_OTP_TEMPLATE_HAS_BUTTON === 'true';

  const template = otpTemplateName
    ? buildTemplatePayload(otpTemplateName, [otpStr], {
        languageCode: process.env.WHATSAPP_OTP_TEMPLATE_LANGUAGE || process.env.WHATSAPP_TEMPLATE_LANGUAGE || 'en_US',
        urlButtonParam: includeAuthButton ? otpStr : undefined,
      })
    : null;

  const fallbackText = `Your PrettyGlitz verification code is: ${otpStr}. Valid for 5 minutes. Please do not share this code with anyone.`;

  return await dispatchWhatsApp({
    to: mobile,
    text: fallbackText,
    template,
  });
};

/**
 * 2. Customer Order Confirmation Message (after verified payment)
 * Uses Meta Template (`WHATSAPP_ORDER_CONFIRM_TEMPLATE_NAME`) if configured.
 */
const sendOrderConfirmation = async (order) => {
  if (!order || !order.customer?.mobile) {
    throw new Error('Order customer mobile is missing');
  }

  const itemsList = (order.items || [])
    .map((item) => {
      const details = [];
      if (item.size) details.push(`Size: ${item.size}`);
      if (item.colorName) details.push(`Colour: ${item.colorName}`);
      const detailStr = details.length > 0 ? ` (${details.join(', ')})` : '';
      return `• ${item.name}${detailStr} x ${item.quantity} — ₹${item.price * item.quantity}`;
    })
    .join('\n');

  const compactItems = (order.items || [])
    .map((item) => `${item.name}${item.size ? ` (${item.size})` : ''} x${item.quantity}`)
    .join(', ')
    .slice(0, 300);

  const templateName = (process.env.WHATSAPP_ORDER_CONFIRM_TEMPLATE_NAME || '').trim();
  const template = templateName
    ? buildTemplatePayload(templateName, [
        order.customer?.name || 'Customer',
        order.orderId,
        `₹${order.totalAmount}`,
        compactItems || 'Handcrafted Jewellery',
        order.paymentGatewayPaymentId || 'Paid Online',
      ])
    : null;

  const text =
    `✨ PrettyGlitz Order Confirmation ✨\n\n` +
    `Dear ${order.customer?.name || 'Customer'},\n` +
    `Thank you for your payment! Your order is confirmed and our atelier is preparing it with utmost care.\n\n` +
    `📦 Order Details:\n` +
    `• Order ID: #${order.orderId}\n` +
    `• Amount Paid: ₹${order.totalAmount}\n` +
    `${order.paymentGatewayPaymentId ? `• Payment Ref: ${order.paymentGatewayPaymentId}\n` : ''}` +
    `• Order Status: CONFIRMED\n\n` +
    `💎 Items Ordered:\n` +
    `${itemsList || '• Handcrafted Jewellery Piece'}\n\n` +
    `📍 Delivery Address:\n` +
    `${order.customer?.address || ''}${order.customer?.city ? `, ${order.customer.city}` : ''}${order.customer?.pincode ? ` - ${order.customer.pincode}` : ''}\n\n` +
    `🔗 Track your order anytime:\n` +
    `${(process.env.CUSTOMER_APP_URL || 'https://prettyglitz.com').replace(/\/$/, '')}/track-order?id=${order.orderId}`;

  return await dispatchWhatsApp({
    to: order.customer.mobile,
    text,
    template,
  });
};

/**
 * 3. Admin New Paid Order Template Alert (sent FROM Cloud API number TO Admin WhatsApp number)
 * Expected Meta Template (`WHATSAPP_ADMIN_ORDER_TEMPLATE_NAME`, e.g. `prettyglitz_admin_new_order`)
 * Body variables:
 *   {{1}} Order ID
 *   {{2}} Customer Name
 *   {{3}} Customer Mobile (+91...)
 *   {{4}} Total Paid & Payment ID
 *   {{5}} Ordered Items Summary
 *   {{6}} Delivery Address
 */
const sendAdminNewOrderAlert = async (order) => {
  const adminMobile = getAdminWhatsAppNumber();
  if (!adminMobile) {
    throw new Error('ADMIN_WHATSAPP_NUMBER is not configured.');
  }
  if (!order) {
    throw new Error('Order payload is required for admin WhatsApp alert.');
  }

  const compactItems = (order.items || [])
    .map((item) => {
      const attrs = [item.colorName, item.size ? `Sz ${item.size}` : null, item.pieceCount ? `${item.pieceCount}pcs` : null]
        .filter(Boolean)
        .join('/');
      return `${item.name}${attrs ? ` (${attrs})` : ''} x${item.quantity}`;
    })
    .join('; ')
    .slice(0, 500);

  const deliveryAddr = [
    order.customer?.address,
    order.customer?.city,
    order.customer?.pincode,
  ]
    .filter(Boolean)
    .join(', ');

  const paymentSummary = `₹${order.totalAmount} (${order.paymentStatus || 'PAID'}${
    order.paymentGatewayPaymentId ? ` | Ref: ${order.paymentGatewayPaymentId}` : ''
  })`;

  const adminTemplateName = (
    process.env.WHATSAPP_ADMIN_ORDER_TEMPLATE_NAME || 'prettyglitz_admin_new_order'
  ).trim();

  const template = adminTemplateName
    ? buildTemplatePayload(adminTemplateName, [
        order.orderId,
        order.customer?.name || 'Customer',
        `+91${String(order.customer?.mobile || '').replace(/\D/g, '').slice(-10)}`,
        paymentSummary,
        compactItems || 'Jewellery Order',
        deliveryAddr || 'See Admin Panel',
      ])
    : null;

  const fallbackText =
    `🛍️ NEW PAID ORDER RECEIVED\n` +
    `• Order ID: #${order.orderId}\n` +
    `• Customer: ${order.customer?.name || 'Customer'} (+91${String(order.customer?.mobile || '').replace(/\D/g, '').slice(-10)})\n` +
    `• Payment: ${paymentSummary}\n` +
    `• Items: ${compactItems}\n` +
    `• Address: ${deliveryAddr}\n` +
    `${order.customer?.notes ? `• Notes: ${order.customer.notes}` : ''}`;

  return await dispatchWhatsApp({
    to: adminMobile,
    text: fallbackText,
    template,
  });
};

/**
 * 4. Order Status Update Message (Customer)
 * Supports optional Meta template (`WHATSAPP_ORDER_STATUS_TEMPLATE_NAME`) outside 24h window.
 */
const sendOrderStatusUpdate = async (order, newStatus, details = {}) => {
  if (!order || !order.customer?.mobile) {
    throw new Error('Order customer mobile is missing');
  }

  const status = newStatus || order.status;
  const courier = details.courierPartner || order.courierPartner || 'ST Courier';
  const trackingId = details.trackingId || order.trackingId || '';

  let statusDescription = `Your order status has been updated to: ${status}.`;
  if (status === 'CONFIRMED') {
    statusDescription = 'Your order is confirmed and our artisans are preparing your handcrafted jewellery with care.';
  } else if (status === 'PROCESSING') {
    statusDescription = 'Your order is currently being handcrafted, polished, and packaged in our atelier.';
  } else if (status === 'DISPATCHED') {
    statusDescription = `Your parcel has been dispatched via ${courier}!${trackingId ? ` Tracking ID: ${trackingId}.` : ''}`;
  } else if (status === 'DELIVERED') {
    statusDescription = 'Your parcel has been delivered! We hope you love your sparkling PrettyGlitz jewellery.';
  } else if (status === 'CANCELLED') {
    statusDescription = 'Your order has been cancelled. If you have questions or need assistance, please contact us.';
  }

  const statusTemplateName = (process.env.WHATSAPP_ORDER_STATUS_TEMPLATE_NAME || '').trim();
  const template = statusTemplateName
    ? buildTemplatePayload(statusTemplateName, [
        order.customer?.name || 'Customer',
        order.orderId,
        status,
        trackingId ? `${courier}: ${trackingId}` : 'Updating shortly',
        statusDescription,
      ])
    : null;

  const trackBase = (process.env.CUSTOMER_APP_URL || 'https://prettyglitz.com').replace(/\/$/, '');
  const text =
    `📦 PrettyGlitz Order Update 📦\n\n` +
    `Dear ${order.customer?.name || 'Customer'},\n\n` +
    `• Order ID: #${order.orderId}\n` +
    `• Status: ${status}\n` +
    `${trackingId ? `• Tracking ID: ${trackingId} (${courier})\n` : ''}` +
    `\n${statusDescription}\n\n` +
    `🔗 Live Tracking: ${trackBase}/track-order?id=${order.orderId}`;

  return await dispatchWhatsApp({
    to: order.customer.mobile,
    text,
    template,
  });
};

/**
 * 5. Custom Customer Offer / Custom Message
 */
const sendCustomOffer = async ({ phone, customerName, offerText, imageUrl = '', templateName = '' }) => {
  if (!phone) {
    throw new Error('Customer phone number is required');
  }
  if (!offerText || !offerText.trim()) {
    throw new Error('Offer message text cannot be empty');
  }

  const chosenTemplate = (templateName || process.env.WHATSAPP_CUSTOM_OFFER_TEMPLATE_NAME || '').trim();
  const template = chosenTemplate
    ? buildTemplatePayload(chosenTemplate, [
        customerName || 'Valued Customer',
        offerText.trim(),
      ])
    : null;

  const greeting = customerName ? `Dear ${customerName},\n\n` : '';
  const messageBody = `✨ PrettyGlitz Special Offer ✨\n\n${greeting}${offerText.trim()}`;

  return await dispatchWhatsApp({
    to: phone,
    text: messageBody,
    imageUrl,
    template,
  });
};

module.exports = {
  getBusinessWhatsAppNumber,
  getAdminWhatsAppNumber,
  normalizeWhatsAppPhone,
  appendSupportInfo,
  isWhatsAppConfigured,
  buildTemplatePayload,
  generateWhatsAppDeepLink,
  dispatchWhatsApp,
  sendWhatsAppOtp,
  sendOrderConfirmation,
  sendAdminNewOrderAlert,
  sendOrderStatusUpdate,
  sendCustomOffer,
};
