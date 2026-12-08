const https = require('https');
const { normalizeWhatsAppPhone, buildTemplatePayload, appendSupportInfo } = require('./whatsappService');

/**
 * WhatsApp Campaign Service
 * Integrates with Meta WhatsApp Cloud API via environment variables:
 * - WHATSAPP_ACCESS_TOKEN
 * - WHATSAPP_PHONE_NUMBER_ID
 * - WHATSAPP_API_VERSION (default: v21.0)
 * - WHATSAPP_CAMPAIGN_TEMPLATE_NAME (optional Meta marketing template)
 *
 * If not configured, gracefully logs simulated dispatches without crashing.
 */
const sendWhatsAppMessage = async ({ to, message, imageUrl, templateName }) => {
  const token = process.env.WHATSAPP_ACCESS_TOKEN;
  const phoneId = process.env.WHATSAPP_PHONE_NUMBER_ID;
  const apiVersion = process.env.WHATSAPP_API_VERSION || 'v21.0';

  // Sanitize phone number to E.164 international digits (defaults 10-digit Indian numbers to 91...)
  const cleanPhone = normalizeWhatsAppPhone(to);
  const chosenTemplate = (templateName || process.env.WHATSAPP_CAMPAIGN_TEMPLATE_NAME || '').trim();
  const campaignLang = (
    process.env.WHATSAPP_CAMPAIGN_TEMPLATE_LANGUAGE ||
    process.env.WHATSAPP_TEMPLATE_LANGUAGE ||
    'en'
  ).trim();
  const textWithSupport = appendSupportInfo(message);

  if (token && phoneId && cleanPhone) {
    return new Promise((resolve) => {
      let payload;
      if (chosenTemplate) {
        payload = JSON.stringify({
          messaging_product: 'whatsapp',
          recipient_type: 'individual',
          to: cleanPhone,
          type: 'template',
          template: buildTemplatePayload(chosenTemplate, [message], { languageCode: campaignLang }),
        });
      } else if (imageUrl && imageUrl.trim()) {
        payload = JSON.stringify({
          messaging_product: 'whatsapp',
          recipient_type: 'individual',
          to: cleanPhone,
          type: 'image',
          image: {
            link: imageUrl.trim(),
            caption: textWithSupport,
          },
        });
      } else {
        payload = JSON.stringify({
          messaging_product: 'whatsapp',
          recipient_type: 'individual',
          to: cleanPhone,
          type: 'text',
          text: {
            preview_url: true,
            body: textWithSupport,
          },
        });
      }

      const options = {
        hostname: 'graph.facebook.com',
        port: 443,
        path: `/${apiVersion}/${phoneId}/messages`,
        method: 'POST',
        headers: {
          Authorization: `Bearer ${token}`,
          'Content-Type': 'application/json',
          'Content-Length': Buffer.byteLength(payload),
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
              resolve({
                success: true,
                messageId: parsed.messages?.[0]?.id || `wa-${Date.now()}`,
                simulated: false,
              });
            } else {
              resolve({
                success: false,
                error: parsed.error?.message || `HTTP ${res.statusCode}`,
                simulated: false,
              });
            }
          } catch {
            resolve({
              success: false,
              error: `Invalid JSON response (HTTP ${res.statusCode})`,
              simulated: false,
            });
          }
        });
      });

      req.on('error', (err) => {
        resolve({
          success: false,
          error: err.message,
          simulated: false,
        });
      });

      req.write(payload);
      req.end();
    });
  }

  // Simulated fallback
  console.log(`[WhatsAppService - SIMULATED] To: ${cleanPhone || to} | Image: ${imageUrl || 'None'} | Message: ${message}`);
  return Promise.resolve({
    success: true,
    messageId: `simulated-wa-${Date.now()}-${Math.random().toString(36).substring(7)}`,
    simulated: true,
  });
};

module.exports = {
  sendWhatsAppMessage,
};
