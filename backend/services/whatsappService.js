const https = require('https');
const User = require('../models/User');
const { generateOrderInvoicePdf } = require('./pdfInvoiceService');
const { toWhatsAppDigits, formatDisplayPhone } = require('../utils/phoneHelper');
const { stripWwwFromOrigin } = require('../utils/slugHelper');

/**
 * Resolves the customer's WhatsApp recipient mobile for an order.
 * Prefers the logged-in customer account's mobile number (not the delivery address phone),
 * falling back to order.customer.mobile only if no account mobile exists.
 */
const resolveOrderRecipientMobile = async (order) => {
  if (!order) return '';
  if (order.accountMobile && String(order.accountMobile).trim()) {
    return String(order.accountMobile).trim();
  }
  if (order.userId) {
    try {
      const user = await User.findById(order.userId).select('mobile').lean();
      if (user?.mobile && String(user.mobile).trim()) {
        return String(user.mobile).trim();
      }
    } catch (err) {
      console.warn('[WhatsApp] Could not resolve customer account mobile:', err.message);
    }
  }
  return String(order.customer?.mobile || '').trim();
};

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
 * Defaults 10-digit Indian numbers to country code 91 while preserving any international prefix.
 */
const normalizeWhatsAppPhone = (raw) => toWhatsAppDigits(raw);

/**
 * Formats an Indian/international phone into readable display format.
 */
const formatSupportDisplayNumber = (raw) => {
  const formatted = formatDisplayPhone(raw);
  return formatted === '-' ? '+91 70107 37706' : formatted;
};

/**
 * Returns the standard admin-support contact notice clarifying that Cloud API replies are unmonitored.
 */
const getSupportNote = () => {
  const supportNum = formatSupportDisplayNumber(
    process.env.BUSINESS_WHATSAPP_NUMBER || getAdminWhatsAppNumber()
  );
  return `Note: Replies to this automated alert are not monitored. For any queries, kindly message our admin WhatsApp at ${supportNum}.`;
};

/**
 * Appends standard admin-support contact notice to customer-facing WhatsApp messages,
 * clarifying that Cloud API replies are unmonitored.
 */
const appendSupportInfo = (messageText) => {
  const supportLine = getSupportNote();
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

  const sendAttempt = () =>
    new Promise((resolve, reject) => {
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
            const parsed = JSON.parse(data || '{}');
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
              const err = new Error(details ? `${errMsg} — ${details}` : errMsg);
              err.metaCode = parsed.error?.code;
              err.statusCode = res.statusCode;
              err.fbtraceId = parsed.error?.fbtrace_id;
              reject(err);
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

  // Retry once after brief backoff if Meta returns transient catch-all #131000 or 5xx
  const maxAttempts = 2;
  let lastErr;
  for (let attempt = 1; attempt <= maxAttempts; attempt++) {
    try {
      return await sendAttempt();
    } catch (err) {
      lastErr = err;
      const isTransientMeta = err.metaCode === 131000 || (err.statusCode >= 500 && err.statusCode < 600);
      if (attempt < maxAttempts && isTransientMeta) {
        await new Promise((r) => setTimeout(r, 700));
        continue;
      }
      throw err;
    }
  }
  throw lastErr;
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
 * Expected Meta Template (`WHATSAPP_ORDER_CONFIRM_TEMPLATE_NAME`, e.g. `prettyglitz_order_confirmation`)
 * Header (optional): PDF Invoice Document (`WHATSAPP_ORDER_CONFIRM_HAS_DOCUMENT_HEADER`)
 * Body variables:
 *   {{1}} Customer Name
 *   {{2}} Order ID (e.g. PG-2026-0012)
 *   {{3}} Payment Ref (e.g. pay_UAicUC24EGo1jA)
 * Support notice appears in the body before "Thank you for shopping with PrettyGlitz!"
 * Dynamic URL Button ("View Details", {{1}}): lowercase orderId (`pg-2026-0012`)
 */
const sendOrderConfirmation = async (order) => {
  const recipientMobile = await resolveOrderRecipientMobile(order);
  if (!order || !recipientMobile) {
    throw new Error('Customer WhatsApp mobile is missing');
  }

  const templateName = (process.env.WHATSAPP_ORDER_CONFIRM_TEMPLATE_NAME || '').trim();
  const hasButton = process.env.WHATSAPP_ORDER_CONFIRM_HAS_BUTTON !== 'false';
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

  const customerName = order.customer?.name || 'Customer';
  const paymentRef = order.paymentGatewayPaymentId || 'Paid Online';
  const lowerOrderId = String(order.orderId || '').toLowerCase();

  const template = templateName
    ? buildTemplatePayload(
        templateName,
        [customerName, order.orderId, paymentRef],
        {
          languageCode: confirmLang,
          ...(headerDocument ? { headerDocument } : {}),
          ...(hasButton ? { urlButtonParam: lowerOrderId } : {}),
        }
      )
    : null;

  const appBase = stripWwwFromOrigin(process.env.CUSTOMER_APP_URL || 'https://prettyglitz.in');

  const text =
    `Hi *${customerName}*, Your order is confirmed and we are preparing your order for dispatch.\n\n` +
    `• *Order ID:* #${order.orderId}\n` +
    `${order.paymentGatewayPaymentId ? `• *Payment Ref:* ${order.paymentGatewayPaymentId}\n` : ''}` +
    `\n${getSupportNote()}\n\n` +
    `Thank you for shopping with PrettyGlitz!\n\n` +
    `🔗 *View Details:* ${appBase}/order/${lowerOrderId}`;

  return await dispatchWhatsApp({
    to: recipientMobile,
    text,
    template,
  });
};

/**
 * 3. Admin New Paid Order Template Alert (sent FROM Cloud API number TO Admin WhatsApp number)
 * Expected Meta Template (`WHATSAPP_ADMIN_ORDER_TEMPLATE_NAME`, e.g. `prettyglitz_admin_new_order`)
 * Body variables (6 params matching approved Meta template):
 *   {{1}} Order ID (e.g. PG-2026-0012)
 *   {{2}} Customer Name
 *   {{3}} Customer Mobile (+91...)
 *   {{4}} Amount & Payment Status (e.g. ₹1299 (Paid Online))
 *   {{5}} Ordered Items Summary
 *   {{6}} Delivery Address
 * Optional Dynamic URL Button ("View Details", {{1}}): lowercase orderId (`pg-2026-0012`)
 */
const sendAdminNewOrderAlert = async (order) => {
  const adminMobile = getAdminWhatsAppNumber();
  if (!adminMobile) {
    throw new Error('ADMIN_WHATSAPP_NUMBER is not configured.');
  }
  if (!order) {
    throw new Error('Order payload is required for admin WhatsApp alert.');
  }

  const totalQty = (order.items || []).reduce((sum, item) => sum + (Number(item.quantity) || 1), 0);
  const customerName = order.customer?.name || 'Customer';
  const cleanCustMobile = formatDisplayPhone(order.customer?.mobile);
  const shippingLabel = order.isInternationalShipping ? ' | Intl Shipping: WhatsApp' : '';
  const paymentSummary = `₹${order.totalAmount} (${totalQty} ${totalQty === 1 ? 'item' : 'items'} • ${
    order.paymentStatus === 'PAID' ? 'Paid Online' : order.paymentStatus || 'Paid'
  }${shippingLabel})`;

  const compactItems = (order.items || [])
    .map((item) => {
      const attrs = [
        item.colorName,
        item.size ? `Sz ${item.size}` : null,
        item.pieceCount ? `${item.pieceCount}pcs` : null,
      ]
        .filter(Boolean)
        .join(', ');
      return `${item.name}${attrs ? ` (${attrs})` : ''} × ${item.quantity || 1}`;
    })
    .join('; ')
    .slice(0, 500);

  const deliveryAddr = [
    order.customer?.address,
    order.customer?.city,
    order.customer?.state,
    order.customer?.country && !/india/i.test(order.customer.country) ? order.customer.country : null,
    order.customer?.pincode,
  ]
    .filter(Boolean)
    .join(', ')
    .slice(0, 500);

  const lowerOrderId = String(order.orderId || '').toLowerCase();

  const adminTemplateName = (
    process.env.WHATSAPP_ADMIN_ORDER_TEMPLATE_NAME || 'prettyglitz_admin_new_order'
  ).trim();
  const hasButton = process.env.WHATSAPP_ADMIN_ORDER_HAS_BUTTON === 'true';
  const adminLang = (
    process.env.WHATSAPP_ADMIN_ORDER_TEMPLATE_LANGUAGE ||
    process.env.WHATSAPP_TEMPLATE_LANGUAGE ||
    'en_US'
  ).trim();

  const buildAdminTemplate = (includeButton) =>
    adminTemplateName
      ? buildTemplatePayload(
          adminTemplateName,
          [
            order.orderId,
            customerName,
            cleanCustMobile,
            paymentSummary,
            compactItems || 'Jewellery Order',
            deliveryAddr || 'See Admin Panel',
          ],
          {
            languageCode: adminLang,
            ...(includeButton ? { urlButtonParam: lowerOrderId } : {}),
          }
        )
      : null;

  const adminBase = stripWwwFromOrigin(process.env.ADMIN_APP_URL || process.env.CUSTOMER_APP_URL || 'https://prettyglitz.in');
  const fallbackText =
    `🛍️ *New Paid Order Received*\n\n` +
    `• *Order ID:* #${order.orderId}\n` +
    `• *Customer:* ${customerName} (${cleanCustMobile})\n` +
    `• *Amount:* ${paymentSummary}\n` +
    `• *Items:* ${compactItems || 'Jewellery Order'}\n` +
    `• *Address:* ${deliveryAddr || 'See Admin Panel'}\n\n` +
    `🔗 *View Details:* ${adminBase}/orders/${lowerOrderId}`;

  try {
    return await dispatchWhatsApp({
      to: adminMobile,
      text: fallbackText,
      template: buildAdminTemplate(hasButton),
      skipSupportNote: true,
    });
  } catch (err) {
    // Safety fallback: if Meta template was approved with a static URL button (expects no button param),
    // retry once without the dynamic URL button component so admin order alerts never silently drop.
    const msg = String(err?.message || '').toLowerCase();
    if (
      hasButton &&
      (err?.metaCode === 132000 || err?.metaCode === 132012) &&
      (msg.includes('button') || msg.includes('url'))
    ) {
      return await dispatchWhatsApp({
        to: adminMobile,
        text: fallbackText,
        template: buildAdminTemplate(false),
        skipSupportNote: true,
      });
    }
    throw err;
  }
};

/**
 * 4. Order Status Update Message (Customer)
 * Expected Meta Template (`WHATSAPP_ORDER_STATUS_TEMPLATE_NAME`, e.g. `order_status_update`)
 * Body variables:
 *   {{1}} Customer Name
 *   {{2}} Order ID
 *   {{3}} Compact Status Summary (e.g. Confirmed / Dispatched via ST Courier (TRK123))
 * Support notice appears in the body before "Thank you for shopping with PrettyGlitz!"
 * Dynamic URL Button ("View Details", {{1}}): lowercase orderId (`pg-2026-0012`)
 */
const sendOrderStatusUpdate = async (order, newStatus, details = {}) => {
  const recipientMobile = await resolveOrderRecipientMobile(order);
  if (!order || !recipientMobile) {
    throw new Error('Customer WhatsApp mobile is missing');
  }

  const status = newStatus || order.status;
  const courier = details.courierPartner || order.courierPartner || 'ST Courier';
  const trackingId = details.trackingId || order.trackingId || '';

  const readableStatusMap = {
    CONFIRMED: 'Confirmed',
    PROCESSING: 'Processing',
    DISPATCHED: 'Dispatched',
    CANCELLED: 'Cancelled',
  };
  const readableStatus = readableStatusMap[status] || status;

  let compactStatus = readableStatus;
  if (status === 'DISPATCHED') {
    compactStatus = trackingId
      ? `Dispatched via ${courier} (${trackingId})`
      : `Dispatched via ${courier}`;
  }

  const customerName = order.customer?.name || 'Customer';
  const lowerOrderId = String(order.orderId || '').toLowerCase();

  const statusTemplateName = (process.env.WHATSAPP_ORDER_STATUS_TEMPLATE_NAME || '').trim();
  const hasButton = process.env.WHATSAPP_ORDER_STATUS_HAS_BUTTON !== 'false';
  const statusLang = (
    process.env.WHATSAPP_ORDER_STATUS_TEMPLATE_LANGUAGE ||
    process.env.WHATSAPP_TEMPLATE_LANGUAGE ||
    'en_US'
  ).trim();
  const template = statusTemplateName
    ? buildTemplatePayload(
        statusTemplateName,
        [customerName, order.orderId, compactStatus],
        {
          languageCode: statusLang,
          ...(hasButton ? { urlButtonParam: lowerOrderId } : {}),
        }
      )
    : null;

  const trackBase = stripWwwFromOrigin(process.env.CUSTOMER_APP_URL || 'https://prettyglitz.in');
  const text =
    `Hi *${customerName}*, there is an update on your order.\n\n` +
    `• *Order ID:* #${order.orderId}\n` +
    `• *Status:* ${compactStatus}\n\n` +
    `${getSupportNote()}\n\n` +
    `Thank you for shopping with PrettyGlitz!\n\n` +
    `🔗 *View Details:* ${trackBase}/order/${lowerOrderId}`;

  return await dispatchWhatsApp({
    to: recipientMobile,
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
  resolveOrderRecipientMobile,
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
