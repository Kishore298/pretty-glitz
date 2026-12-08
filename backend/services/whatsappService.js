const https = require('https');
const { generateOrderInvoicePdf } = require('./pdfInvoiceService');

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
 * Formats an Indian/international phone into readable `+91 XXXXX XXXXX` display format.
 */
const formatSupportDisplayNumber = (raw) => {
  const digits = String(raw || '').replace(/\D/g, '');
  if (digits.length === 12 && digits.startsWith('91')) {
    return `+91 ${digits.slice(2, 7)} ${digits.slice(7)}`;
  }
  if (digits.length === 10) {
    return `+91 ${digits.slice(0, 5)} ${digits.slice(5)}`;
  }
  return String(raw || '+91 70107 37706').trim();
};

/**
 * Appends standard admin-support contact notice to customer-facing WhatsApp messages,
 * clarifying that Cloud API replies are unmonitored.
 */
const appendSupportInfo = (messageText) => {
  const supportNum = formatSupportDisplayNumber(
    process.env.BUSINESS_WHATSAPP_NUMBER || getAdminWhatsAppNumber()
  );
  const supportLine = `ℹ️ _Replies to this automated alert are not monitored. For any queries, kindly message our admin WhatsApp at ${supportNum}._`;
  if (!messageText || typeof messageText !== 'string') return supportLine;
  if (messageText.includes('kindly message') || messageText.includes('For support, contact:')) {
    return messageText;
  }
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
  if (options.headerDocument && (options.headerDocument.id || options.headerDocument.link)) {
    components.push({
      type: 'header',
      parameters: [
        {
          type: 'document',
          document: {
            ...(options.headerDocument.id
              ? { id: String(options.headerDocument.id).trim() }
              : { link: String(options.headerDocument.link).trim() }),
            ...(options.headerDocument.filename
              ? { filename: String(options.headerDocument.filename).trim() }
              : {}),
          },
        },
      ],
    });
  }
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
 * Uploads a binary file buffer (e.g., generated PDF invoice) to Meta WhatsApp Media API
 * and returns the Meta `media_id` so document headers work from any environment (including localhost).
 */
const uploadWhatsAppMedia = ({ buffer, filename = 'document.pdf', mimeType = 'application/pdf' }) => {
  const phoneNumberId = (process.env.WHATSAPP_PHONE_NUMBER_ID || '').trim();
  const accessToken = (process.env.WHATSAPP_ACCESS_TOKEN || '').trim();
  const apiVersion = (process.env.WHATSAPP_API_VERSION || 'v21.0').trim();

  if (!phoneNumberId || !accessToken) {
    return Promise.resolve({ simulated: true, id: `sim_media_${Date.now()}` });
  }
  if (!Buffer.isBuffer(buffer) || buffer.length === 0) {
    return Promise.reject(new Error('Valid media Buffer is required for Meta upload.'));
  }

  const boundary = `----PrettyGlitzBoundary${Date.now().toString(16)}`;
  const part1 = Buffer.from(
    `--${boundary}\r\n` +
      `Content-Disposition: form-data; name="messaging_product"\r\n\r\nwhatsapp\r\n` +
      `--${boundary}\r\n` +
      `Content-Disposition: form-data; name="type"\r\n\r\n${mimeType}\r\n` +
      `--${boundary}\r\n` +
      `Content-Disposition: form-data; name="file"; filename="${filename}"\r\n` +
      `Content-Type: ${mimeType}\r\n\r\n`,
    'utf8'
  );
  const part2 = Buffer.from(`\r\n--${boundary}--\r\n`, 'utf8');
  const body = Buffer.concat([part1, buffer, part2]);

  return new Promise((resolve, reject) => {
    const req = https.request(
      {
        hostname: 'graph.facebook.com',
        port: 443,
        path: `/${apiVersion}/${phoneNumberId}/media`,
        method: 'POST',
        headers: {
          Authorization: `Bearer ${accessToken}`,
          'Content-Type': `multipart/form-data; boundary=${boundary}`,
          'Content-Length': body.length,
        },
      },
      (res) => {
        let data = '';
        res.on('data', (chunk) => {
          data += chunk;
        });
        res.on('end', () => {
          try {
            const parsed = JSON.parse(data);
            if (res.statusCode >= 200 && res.statusCode < 300 && parsed.id) {
              resolve({ simulated: false, id: parsed.id });
            } else {
              const details = parsed.error?.error_data?.details;
              const errMsg = parsed.error?.message || `Media upload HTTP ${res.statusCode}`;
              reject(new Error(details ? `${errMsg} — ${details}` : errMsg));
            }
          } catch {
            reject(new Error(`Invalid Meta Media upload response: ${data}`));
          }
        });
      }
    );

    req.on('error', reject);
    req.write(body);
    req.end();
  });
};

/**
 * Low-level dispatch to Meta WhatsApp Cloud API or safe development simulation.
 */
const dispatchWhatsApp = async ({ to, text = '', template = null, imageUrl = '', skipSupportNote = false }) => {
  const cleanPhone = normalizeWhatsAppPhone(to);
  if (!cleanPhone) {
    throw new Error('Valid recipient WhatsApp phone number is required.');
  }

  const phoneNumberId = (process.env.WHATSAPP_PHONE_NUMBER_ID || '').trim();
  const accessToken = (process.env.WHATSAPP_ACCESS_TOKEN || '').trim();
  const apiVersion = (process.env.WHATSAPP_API_VERSION || 'v21.0').trim();

  const fullText = text ? (skipSupportNote ? text.trim() : appendSupportInfo(text)) : '';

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
            console.warn('[WhatsApp Cloud API] Meta API response error:', JSON.stringify(parsed));
            const details = parsed.error?.error_data?.details;
            const errMsg = parsed.error?.message || `Meta API HTTP ${res.statusCode}`;
            reject(new Error(details ? `${errMsg} — ${details}` : errMsg));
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

  const fallbackText =
    `🔐 *PrettyGlitz Login Code*\n\n` +
    `Your verification code is *${otpStr}*.\n` +
    `Valid for 5 minutes. Please do not share this code with anyone.`;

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
      if (item.colorName) details.push(item.colorName);
      if (item.size) details.push(`Size ${item.size}`);
      const detailStr = details.length > 0 ? ` (${details.join(', ')})` : '';
      return `• ${item.name}${detailStr} × ${item.quantity} — *₹${item.price * item.quantity}*`;
    })
    .join('\n');

  const compactItems = (order.items || [])
    .map((item) => `${item.name}${item.size ? ` (${item.size})` : ''} × ${item.quantity}`)
    .join(', ')
    .slice(0, 300);

  const templateName = (process.env.WHATSAPP_ORDER_CONFIRM_TEMPLATE_NAME || '').trim();
  const hasButton = process.env.WHATSAPP_ORDER_CONFIRM_HAS_BUTTON === 'true';
  const confirmLang = (
    process.env.WHATSAPP_ORDER_CONFIRM_TEMPLATE_LANGUAGE ||
    process.env.WHATSAPP_TEMPLATE_LANGUAGE ||
    'en_US'
  ).trim();
  const includeDocHeader = process.env.WHATSAPP_ORDER_CONFIRM_HAS_DOCUMENT_HEADER !== 'false';

  let headerDocument = null;
  if (templateName && includeDocHeader) {
    const invoiceFilename = `${String(order.orderId || 'order').toUpperCase()}-Invoice.pdf`;
    const pdfBuffer = generateOrderInvoicePdf(order);
    const uploaded = await uploadWhatsAppMedia({
      buffer: pdfBuffer,
      filename: invoiceFilename,
      mimeType: 'application/pdf',
    });
    if (uploaded?.id) {
      headerDocument = {
        id: uploaded.id,
        filename: invoiceFilename,
      };
    }
  }

  const template = templateName
    ? buildTemplatePayload(
        templateName,
        [
          order.customer?.name || 'Customer',
          order.orderId,
          `₹${order.totalAmount}`,
          compactItems || 'Handcrafted Jewellery',
          order.paymentGatewayPaymentId || 'Paid Online',
        ],
        {
          languageCode: confirmLang,
          ...(headerDocument ? { headerDocument } : {}),
          ...(hasButton ? { urlButtonParam: String(order.orderId || '').toLowerCase() } : {}),
        }
      )
    : null;

  const appBase = (process.env.CUSTOMER_APP_URL || 'https://www.prettyglitz.in').replace(/\/$/, '');
  const addressLine = [
    order.customer?.address,
    order.customer?.city,
    order.customer?.pincode,
  ]
    .filter(Boolean)
    .join(', ');

  const text =
    `✨ *Order Confirmed — PrettyGlitz*\n\n` +
    `Hi *${order.customer?.name || 'Customer'}*,\n` +
    `Thank you for your payment! Your handcrafted pieces are now confirmed.\n\n` +
    `• *Order ID:* #${order.orderId}\n` +
    `• *Total Paid:* ₹${order.totalAmount}\n` +
    `${order.paymentGatewayPaymentId ? `• *Payment Ref:* ${order.paymentGatewayPaymentId}\n` : ''}` +
    `\n💎 *Items*\n` +
    `${itemsList || '• Handcrafted Jewellery'}\n\n` +
    `📍 *Delivery To*\n` +
    `${addressLine || 'Saved Delivery Address'}\n\n` +
    `🔗 *Track Order:* ${appBase}/order/${String(order.orderId || '').toLowerCase()}`;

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
 *   {{4}} Amount & Status
 *   {{5}} Ordered Items Summary
 *   {{6}} Delivery Address
 * Optional Dynamic URL button ({{1}}): lowercase orderId (`pg-2026-0001`)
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
        .join(', ');
      return `${item.name}${attrs ? ` (${attrs})` : ''} × ${item.quantity}`;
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

  const cleanCustMobile = `+91 ${String(order.customer?.mobile || '').replace(/\D/g, '').slice(-10)}`;
  const paymentSummary = `₹${order.totalAmount} (${order.paymentStatus === 'PAID' ? 'Paid Online' : order.paymentStatus || 'Paid'})`;

  const adminTemplateName = (
    process.env.WHATSAPP_ADMIN_ORDER_TEMPLATE_NAME || 'prettyglitz_admin_new_order'
  ).trim();
  const hasButton = process.env.WHATSAPP_ADMIN_ORDER_HAS_BUTTON === 'true';
  const adminLang = (
    process.env.WHATSAPP_ADMIN_ORDER_TEMPLATE_LANGUAGE ||
    process.env.WHATSAPP_TEMPLATE_LANGUAGE ||
    'en_US'
  ).trim();

  const template = adminTemplateName
    ? buildTemplatePayload(
        adminTemplateName,
        [
          order.orderId,
          order.customer?.name || 'Customer',
          cleanCustMobile,
          paymentSummary,
          compactItems || 'Jewellery Order',
          deliveryAddr || 'See Admin Panel',
        ],
        {
          languageCode: adminLang,
          ...(hasButton ? { urlButtonParam: String(order.orderId || '').toLowerCase() } : {}),
        }
      )
    : null;

  const fallbackText =
    `🛍️ *New Paid Order Received*\n\n` +
    `• *Order ID:* #${order.orderId}\n` +
    `• *Customer:* ${order.customer?.name || 'Customer'}\n` +
    `• *Phone:* ${cleanCustMobile}\n` +
    `• *Amount:* ${paymentSummary}\n` +
    `• *Items:* ${compactItems}\n` +
    `• *Address:* ${deliveryAddr}` +
    `${order.customer?.notes ? `\n• *Note:* ${order.customer.notes}` : ''}`;

  return await dispatchWhatsApp({
    to: adminMobile,
    text: fallbackText,
    template,
    skipSupportNote: true,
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

  const readableStatusMap = {
    CONFIRMED: 'Confirmed',
    PROCESSING: 'Crafting in Atelier',
    DISPATCHED: 'Dispatched',
    DELIVERED: 'Delivered',
    CANCELLED: 'Cancelled',
  };
  const readableStatus = readableStatusMap[status] || status;

  let statusDescription = `Your order status is now ${readableStatus}.`;
  if (status === 'CONFIRMED') {
    statusDescription = 'Your order is confirmed and our artisans are preparing your handcrafted pieces.';
  } else if (status === 'PROCESSING') {
    statusDescription = 'Your jewellery is currently being handcrafted, polished, and gift-packed in our atelier.';
  } else if (status === 'DISPATCHED') {
    statusDescription = `Your parcel is on its way via ${courier}!${trackingId ? ` Tracking ID: ${trackingId}.` : ''}`;
  } else if (status === 'DELIVERED') {
    statusDescription = 'Your parcel has been delivered! Thank you for choosing PrettyGlitz.';
  } else if (status === 'CANCELLED') {
    statusDescription = 'Your order has been cancelled. Reach out to our support team for any help.';
  }

  const statusTemplateName = (process.env.WHATSAPP_ORDER_STATUS_TEMPLATE_NAME || '').trim();
  const hasButton = process.env.WHATSAPP_ORDER_STATUS_HAS_BUTTON === 'true';
  const statusLang = (
    process.env.WHATSAPP_ORDER_STATUS_TEMPLATE_LANGUAGE ||
    process.env.WHATSAPP_TEMPLATE_LANGUAGE ||
    'en_US'
  ).trim();
  const template = statusTemplateName
    ? buildTemplatePayload(
        statusTemplateName,
        [
          order.customer?.name || 'Customer',
          statusDescription,
          order.orderId,
          readableStatus,
          trackingId ? `${courier} • ${trackingId}` : 'Updating shortly',
        ],
        {
          languageCode: statusLang,
          ...(hasButton ? { urlButtonParam: String(order.orderId || '').toLowerCase() } : {}),
        }
      )
    : null;

  const trackBase = (process.env.CUSTOMER_APP_URL || 'https://www.prettyglitz.in').replace(/\/$/, '');
  const text =
    `📦 *Order Update — PrettyGlitz*\n\n` +
    `Hi *${order.customer?.name || 'Customer'}*,\n\n` +
    `• *Order ID:* #${order.orderId}\n` +
    `• *Status:* ${readableStatus}\n` +
    `${trackingId ? `• *Courier:* ${courier} (${trackingId})\n` : ''}` +
    `\n${statusDescription}\n\n` +
    `🔗 *View Order:* ${trackBase}/order/${String(order.orderId || '').toLowerCase()}`;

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
  const offerLang = (
    process.env.WHATSAPP_CUSTOM_OFFER_TEMPLATE_LANGUAGE ||
    process.env.WHATSAPP_TEMPLATE_LANGUAGE ||
    'en'
  ).trim();
  const template = chosenTemplate
    ? buildTemplatePayload(
        chosenTemplate,
        [customerName || 'Valued Customer', offerText.trim()],
        { languageCode: offerLang }
      )
    : null;

  const greeting = customerName ? `Hi *${customerName}*,\n\n` : '';
  const messageBody = `✨ *PrettyGlitz Exclusive* ✨\n\n${greeting}${offerText.trim()}`;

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
  uploadWhatsAppMedia,
  dispatchWhatsApp,
  sendWhatsAppOtp,
  sendOrderConfirmation,
  sendAdminNewOrderAlert,
  sendOrderStatusUpdate,
  sendCustomOffer,
};
