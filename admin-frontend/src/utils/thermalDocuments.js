/**
 * PrettyGlitz 3-Inch (80mm) Thermal Roll Document Engine
 * ---------------------------------------------------------------------------
 * Generates crisp monochrome 80mm-wide (3.15 inch, 300 DPI -> 945px wide)
 * Order Invoices (with Brand Logo) and Shipping Labels (NO Logo, From & To)
 * as exact-dimension 80mm PDF downloads and native @page 80mm print sheets.
 */

export const SENDER_STORAGE_KEY = 'prettyglitz_thermal_sender_v1';

export const DEFAULT_SENDER_INFO = {
  name: 'PrettyGlitz',
  tagline: 'Handcrafted Jewellery & Bangles',
  addressLine1: 'PrettyGlitz Atelier',
  addressLine2: 'Tamil Nadu, India',
  phone: '+91 70107 37706',
  email: 'PrettyGlitzcollections@gmail.com',
  website: 'www.prettyglitz.in',
  gstin: '',
};

export const getSavedSenderInfo = () => {
  try {
    if (typeof window === 'undefined' || !window.localStorage) {
      return { ...DEFAULT_SENDER_INFO };
    }
    const raw = window.localStorage.getItem(SENDER_STORAGE_KEY);
    if (!raw) return { ...DEFAULT_SENDER_INFO };
    const parsed = JSON.parse(raw);
    return { ...DEFAULT_SENDER_INFO, ...parsed };
  } catch {
    return { ...DEFAULT_SENDER_INFO };
  }
};

export const saveSenderInfo = (sender) => {
  const merged = { ...DEFAULT_SENDER_INFO, ...sender };
  try {
    if (typeof window !== 'undefined' && window.localStorage) {
      window.localStorage.setItem(SENDER_STORAGE_KEY, JSON.stringify(merged));
    }
  } catch {
    // Ignore storage quota errors cleanly
  }
  return merged;
};

// ---------------------------------------------------------------------------
// Code-39 Barcode Table (supports 0-9, A-Z, -, ., space, $, /, +, %, *)
// ---------------------------------------------------------------------------
const CODE39_MAP = {
  '0': 'nnnwwnwnn',
  '1': 'wnnwnnnnw',
  '2': 'nnwwnnnnw',
  '3': 'wnwwnnnnn',
  '4': 'nnnwwnnnw',
  '5': 'wnnwwnnnn',
  '6': 'nnwwwnnnn',
  '7': 'nnnwnnwnw',
  '8': 'wnnwnnwnn',
  '9': 'nnwwnnwnn',
  A: 'wnnnnwnnw',
  B: 'nnwnnwnnw',
  C: 'wnwnnwnnn',
  D: 'nnnnwwnnw',
  E: 'wnnnwwnnn',
  F: 'nnwnwwnnn',
  G: 'nnnnnwwnw',
  H: 'wnnnnwwnn',
  I: 'nnwnnwwnn',
  J: 'nnnnwwwnn',
  K: 'wnnnnnnww',
  L: 'nnwnnnnww',
  M: 'wnwnnnnwn',
  N: 'nnnnwnnww',
  O: 'wnnnwnnwn',
  P: 'nnwnwnnwn',
  Q: 'nnnnnnwww',
  R: 'wnnnnnwwn',
  S: 'nnwnnnwwn',
  T: 'nnnnwnwwn',
  U: 'wwnnnnnnw',
  V: 'nwwnnnnnw',
  W: 'wwwnnnnnn',
  X: 'nwnnwnnnw',
  Y: 'wwnnwnnnn',
  Z: 'nwwnwnnnn',
  '-': 'nwnnnnwnw',
  '.': 'wwnnnnwnn',
  ' ': 'nwwnnnwnn',
  $: 'nwnwnwnnn',
  '/': 'nwnwnnnwn',
  '+': 'nwnnnwnwn',
  '%': 'nnnwnwnwn',
  '*': 'nwnnwnwnn',
};

/**
 * Encodes string into Code-39 bar/space widths [ { black, units }, ... ].
 */
export const buildCode39Bars = (rawValue) => {
  const sanitized = String(rawValue || 'PG')
    .toUpperCase()
    .split('')
    .filter((ch) => Boolean(CODE39_MAP[ch]) && ch !== '*')
    .join('');

  const fullText = `*${sanitized || 'PG'}*`;
  const segments = [];

  for (let i = 0; i < fullText.length; i += 1) {
    const pattern = CODE39_MAP[fullText[i]];
    for (let j = 0; j < pattern.length; j += 1) {
      segments.push({
        black: j % 2 === 0,
        units: pattern[j] === 'w' ? 2.4 : 1,
      });
    }
    if (i < fullText.length - 1) {
      // Inter-character narrow gap
      segments.push({ black: false, units: 1 });
    }
  }

  const totalUnits = segments.reduce((sum, s) => sum + s.units, 0);
  return { segments, totalUnits, encodedText: sanitized || 'PG' };
};

export const drawCode39OnCanvas = (ctx, value, centerX, topY, maxWidth, height) => {
  const { segments, totalUnits } = buildCode39Bars(value);
  const unitWidth = Math.min(3.4, maxWidth / totalUnits);
  const totalPxWidth = totalUnits * unitWidth;
  let cursorX = centerX - totalPxWidth / 2;

  ctx.save();
  ctx.fillStyle = '#000000';
  for (const seg of segments) {
    const w = seg.units * unitWidth;
    if (seg.black) {
      ctx.fillRect(Math.round(cursorX), topY, Math.max(1, Math.round(w)), height);
    }
    cursorX += w;
  }
  ctx.restore();
};

export const generateCode39SvgDataUri = (value, width = 220, height = 38) => {
  const { segments, totalUnits } = buildCode39Bars(value);
  const unitW = width / totalUnits;
  let cursor = 0;
  const rects = [];

  for (const seg of segments) {
    const w = seg.units * unitW;
    if (seg.black) {
      rects.push(`<rect x="${cursor.toFixed(2)}" y="0" width="${w.toFixed(2)}" height="${height}" fill="#000"/>`);
    }
    cursor += w;
  }

  const svg = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${width} ${height}" width="${width}" height="${height}" shape-rendering="crispEdges">${rects.join('')}</svg>`;
  return `data:image/svg+xml;charset=utf-8,${encodeURIComponent(svg)}`;
};

// ---------------------------------------------------------------------------
// Formatting & Shared Helpers
// ---------------------------------------------------------------------------
export const formatThermalDate = (isoString) => {
  if (!isoString) return '—';
  const d = new Date(isoString);
  if (Number.isNaN(d.getTime())) return '—';
  return d.toLocaleString('en-IN', {
    day: '2-digit',
    month: 'short',
    year: 'numeric',
    hour: '2-digit',
    minute: '2-digit',
    hour12: true,
  });
};

export const formatThermalShortDate = (isoString) => {
  if (!isoString) return '—';
  const d = new Date(isoString);
  if (Number.isNaN(d.getTime())) return '—';
  return d.toLocaleDateString('en-IN', {
    day: '2-digit',
    month: 'short',
    year: 'numeric',
  });
};

export const formatInr = (num) => {
  const n = Number(num || 0);
  return `₹${n.toLocaleString('en-IN')}`;
};

export const formatReadableStatus = (status) => {
  const map = {
    CONFIRMED: 'Confirmed',
    PROCESSING: 'Processing',
    DISPATCHED: 'Dispatched',
    CANCELLED: 'Cancelled',
    PENDING_WHATSAPP: 'Awaiting Confirmation',
  };
  return map[status] || status || 'Confirmed';
};

const isIndiaAddrCountry = (country) => {
  const norm = String(country || 'India').trim().toLowerCase();
  return !norm || norm === 'india' || norm === 'in' || norm === 'bharat' || norm === 'republic of india';
};

const formatMobile10 = (mobile) => {
  const raw = String(mobile || '').trim();
  if (!raw) return '—';
  if (/^[6-9]\d{9}$/.test(raw)) {
    return `+91 ${raw.slice(0, 5)} ${raw.slice(5)}`;
  }
  if (raw.startsWith('+')) return raw;
  const digits = raw.replace(/\D/g, '');
  if (!digits) return '—';
  if (digits.length === 12 && digits.startsWith('91') && /^[6-9]\d{9}$/.test(digits.slice(2))) {
    return `+91 ${digits.slice(2, 7)} ${digits.slice(7)}`;
  }
  return digits.length === 10 ? `+91 ${digits.slice(0, 5)} ${digits.slice(5)}` : `+${digits}`;
};

const formatItemVariantLine = (item) => {
  const parts = [];
  if (item.colorName) parts.push(item.colorName);
  if (item.size) parts.push(`Size ${item.size}`);
  if (item.pieceCount) parts.push(`${item.pieceCount} Pcs`);
  return parts.join(' • ');
};

const wrapLines = (ctx, text, maxWidth) => {
  const clean = String(text || '').trim();
  if (!clean) return [];
  const paragraphs = clean.split(/\r?\n/);
  const lines = [];

  for (const para of paragraphs) {
    const words = para.trim().split(/\s+/).filter(Boolean);
    if (words.length === 0) continue;
    let current = words[0];

    for (let i = 1; i < words.length; i += 1) {
      const candidate = `${current} ${words[i]}`;
      if (ctx.measureText(candidate).width <= maxWidth) {
        current = candidate;
      } else {
        lines.push(current);
        current = words[i];
      }
    }
    if (current) lines.push(current);
  }
  return lines;
};

const loadImageSafe = (src) =>
  new Promise((resolve) => {
    if (typeof Image === 'undefined') {
      resolve(null);
      return;
    }
    const img = new Image();
    img.crossOrigin = 'anonymous';
    img.onload = () => resolve(img);
    img.onerror = () => resolve(null);
    img.src = src;
  });

const drawRoundedRect = (ctx, x, y, w, h, r) => {
  const radius = Math.min(r, w / 2, h / 2);
  ctx.beginPath();
  ctx.moveTo(x + radius, y);
  ctx.lineTo(x + w - radius, y);
  ctx.quadraticCurveTo(x + w, y, x + w, y + radius);
  ctx.lineTo(x + w, y + h - radius);
  ctx.quadraticCurveTo(x + w, y + h, x + w - radius, y + h);
  ctx.lineTo(x + radius, y + h);
  ctx.quadraticCurveTo(x, y + h, x, y + h - radius);
  ctx.lineTo(x, y + radius);
  ctx.quadraticCurveTo(x, y, x + radius, y);
  ctx.closePath();
};

const drawDashedLine = (ctx, x1, y, x2, dash = [8, 6], lineWidth = 2) => {
  ctx.save();
  ctx.strokeStyle = '#000000';
  ctx.lineWidth = lineWidth;
  ctx.setLineDash(dash);
  ctx.beginPath();
  ctx.moveTo(x1, y);
  ctx.lineTo(x2, y);
  ctx.stroke();
  ctx.restore();
};

const drawSolidLine = (ctx, x1, y, x2, lineWidth = 2) => {
  ctx.save();
  ctx.strokeStyle = '#000000';
  ctx.lineWidth = lineWidth;
  ctx.beginPath();
  ctx.moveTo(x1, y);
  ctx.lineTo(x2, y);
  ctx.stroke();
  ctx.restore();
};

// ---------------------------------------------------------------------------
// 1. Thermal Invoice Canvas Renderer (80mm / 3-inch @ 300 DPI -> 945px wide)
//    INCLUDES Brand Logo cleanly (per user request: "add logo on the invoice alone")
// ---------------------------------------------------------------------------
const THERMAL_WIDTH_PX = 945; // 80mm at 300 DPI
const MARGIN_X = 44; // ~3.7mm side margins
const CONTENT_W = THERMAL_WIDTH_PX - MARGIN_X * 2;
const FONT_SANS = '"Inter", "Segoe UI", "Roboto", Arial, sans-serif';
const FONT_MONO = '"Consolas", "Courier New", monospace';

export const renderThermalInvoiceCanvas = async (order, senderOverride = null) => {
  if (!order) throw new Error('Order data is required to build invoice.');

  const sender = { ...DEFAULT_SENDER_INFO, ...(senderOverride || getSavedSenderInfo()) };
  const logoSrc =
    typeof window !== 'undefined' ? `${window.location.origin}/pretty-glitz-logo.png` : '/pretty-glitz-logo.png';
  const logoImg = await loadImageSafe(logoSrc);

  // Two-pass approach: measure exact height on scratch context, then draw crisp final canvas
  const measureCanvas = document.createElement('canvas');
  measureCanvas.width = THERMAL_WIDTH_PX;
  measureCanvas.height = 100;
  const mCtx = measureCanvas.getContext('2d');

  const drawOrMeasure = (ctx, dryRun = true) => {
    let y = 36;

    if (!dryRun) {
      ctx.fillStyle = '#FFFFFF';
      ctx.fillRect(0, 0, THERMAL_WIDTH_PX, ctx.canvas.height);
      ctx.fillStyle = '#000000';
    }

    // ── Header with Brand Logo (Invoice ONLY) ─────────────────────────────
    if (logoImg) {
      const targetH = 140;
      const ratio = logoImg.width / Math.max(1, logoImg.height);
      const drawW = Math.round(targetH * ratio);
      if (!dryRun) {
        ctx.drawImage(logoImg, (THERMAL_WIDTH_PX - drawW) / 2, y, drawW, targetH);
      }
      y += targetH + 14;
    }

    ctx.textAlign = 'center';
    ctx.font = `800 44px ${FONT_SANS}`;
    if (!dryRun) ctx.fillText(sender.name.toUpperCase(), THERMAL_WIDTH_PX / 2, y + 36);
    y += 46;

    if (sender.tagline) {
      ctx.font = `600 20px ${FONT_SANS}`;
      if (!dryRun) ctx.fillText(sender.tagline.toUpperCase(), THERMAL_WIDTH_PX / 2, y + 18);
      y += 28;
    }

    const senderContactParts = [
      [sender.addressLine1, sender.addressLine2].filter(Boolean).join(', '),
      sender.phone ? `Ph: ${sender.phone}` : '',
      sender.website || '',
    ].filter(Boolean);

    ctx.font = `500 20px ${FONT_SANS}`;
    for (const part of senderContactParts) {
      const wrapped = wrapLines(ctx, part, CONTENT_W);
      for (const line of wrapped) {
        if (!dryRun) ctx.fillText(line, THERMAL_WIDTH_PX / 2, y + 18);
        y += 26;
      }
    }

    if (sender.gstin) {
      ctx.font = `700 20px ${FONT_SANS}`;
      if (!dryRun) ctx.fillText(`GSTIN: ${sender.gstin}`, THERMAL_WIDTH_PX / 2, y + 18);
      y += 26;
    }

    y += 14;

    // ── Solid Black Banner: RETAIL INVOICE ────────────────────────────────
    const bannerH = 48;
    if (!dryRun) {
      drawRoundedRect(ctx, MARGIN_X, y, CONTENT_W, bannerH, 8);
      ctx.fillStyle = '#000000';
      ctx.fill();
      ctx.fillStyle = '#FFFFFF';
      ctx.font = `800 24px ${FONT_SANS}`;
      ctx.textAlign = 'center';
      ctx.fillText('ORDER INVOICE', THERMAL_WIDTH_PX / 2, y + 32);
      ctx.fillStyle = '#000000';
    }
    y += bannerH + 22;

    // ── Order Meta Box ────────────────────────────────────────────────────
    const metaStartY = y;
    const colMid = MARGIN_X + CONTENT_W * 0.52;
    const payLabel =
      order.paymentStatus === 'PAID'
        ? `PAID (${order.paymentMethod === 'RAZORPAY_TEST' ? 'TEST' : 'ONLINE'})`
        : order.paymentStatus || 'PENDING';

    const metaH = order.paymentGatewayPaymentId ? 156 : 118;
    if (!dryRun) {
      ctx.strokeStyle = '#000000';
      ctx.lineWidth = 2.5;
      drawRoundedRect(ctx, MARGIN_X, metaStartY, CONTENT_W, metaH, 8);
      ctx.stroke();

      ctx.textAlign = 'left';
      ctx.font = `700 18px ${FONT_SANS}`;
      ctx.fillText('INVOICE / ORDER NO', MARGIN_X + 16, y + 26);
      ctx.font = `800 28px ${FONT_MONO}`;
      ctx.fillText(`#${order.orderId || '—'}`, MARGIN_X + 16, y + 58);

      ctx.textAlign = 'right';
      ctx.font = `700 18px ${FONT_SANS}`;
      ctx.fillText('ORDER DATE', MARGIN_X + CONTENT_W - 16, y + 26);
      ctx.font = `600 20px ${FONT_SANS}`;
      ctx.fillText(formatThermalDate(order.createdAt), MARGIN_X + CONTENT_W - 16, y + 56);

      drawDashedLine(ctx, MARGIN_X + 12, y + 74, MARGIN_X + CONTENT_W - 12, [6, 5], 1.5);

      ctx.textAlign = 'left';
      ctx.font = `700 18px ${FONT_SANS}`;
      ctx.fillText(`PAYMENT: ${payLabel}`, MARGIN_X + 16, y + 102);

      ctx.textAlign = 'right';
      ctx.fillText(`STATUS: ${formatReadableStatus(order.status).toUpperCase()}`, MARGIN_X + CONTENT_W - 16, y + 102);

      if (order.paymentGatewayPaymentId) {
        ctx.textAlign = 'left';
        ctx.font = `600 18px ${FONT_MONO}`;
        ctx.fillText(`REF: ${order.paymentGatewayPaymentId}`, MARGIN_X + 16, y + 136);
      }
      void colMid;
    }
    y += metaH + 22;

    // ── Billed To / Customer Address ──────────────────────────────────────
    ctx.textAlign = 'left';
    ctx.font = `800 19px ${FONT_SANS}`;
    if (!dryRun) ctx.fillText('BILLED TO', MARGIN_X, y + 18);
    y += 28;

    ctx.font = `800 26px ${FONT_SANS}`;
    const custNameLines = wrapLines(ctx, order.customer?.name || 'Customer', CONTENT_W);
    for (const l of custNameLines) {
      if (!dryRun) ctx.fillText(l, MARGIN_X, y + 24);
      y += 32;
    }

    ctx.font = `700 21px ${FONT_SANS}`;
    if (!dryRun) ctx.fillText(`Ph: ${formatMobile10(order.customer?.mobile)}`, MARGIN_X, y + 20);
    y += 28;

    const countryStr = (order.customer?.country || 'India').trim();
    const isIntl = Boolean(order.isInternationalShipping || !isIndiaAddrCountry(countryStr));
    const fullAddr = [
      order.customer?.address,
      [order.customer?.city, order.customer?.state, isIntl ? countryStr : '', order.customer?.pincode]
        .filter(Boolean)
        .join(' – '),
    ]
      .filter(Boolean)
      .join(', ');

    ctx.font = `500 21px ${FONT_SANS}`;
    const addrLines = wrapLines(ctx, fullAddr, CONTENT_W);
    for (const l of addrLines) {
      if (!dryRun) ctx.fillText(l, MARGIN_X, y + 20);
      y += 28;
    }

    y += 18;

    // ── Items Table Header ────────────────────────────────────────────────
    if (!dryRun) drawSolidLine(ctx, MARGIN_X, y, MARGIN_X + CONTENT_W, 3);
    y += 8;

    if (!dryRun) {
      ctx.font = `800 20px ${FONT_SANS}`;
      ctx.textAlign = 'left';
      ctx.fillText('ITEM & DETAILS', MARGIN_X, y + 22);
      ctx.textAlign = 'center';
      ctx.fillText('QTY', MARGIN_X + CONTENT_W - 210, y + 22);
      ctx.textAlign = 'right';
      ctx.fillText('AMOUNT', MARGIN_X + CONTENT_W, y + 22);
    }
    y += 34;
    if (!dryRun) drawSolidLine(ctx, MARGIN_X, y, MARGIN_X + CONTENT_W, 3);
    y += 16;

    // ── Item Rows ─────────────────────────────────────────────────────────
    const items = order.items || [];
    const nameColMaxW = CONTENT_W - 265;
    let totalPieces = 0;

    items.forEach((item, idx) => {
      const qty = Number(item.quantity || 1);
      totalPieces += qty;
      const lineTotal = Number(item.price || 0) * qty;

      ctx.font = `700 23px ${FONT_SANS}`;
      const titleLines = wrapLines(ctx, `${idx + 1}. ${item.name || 'Item'}`, nameColMaxW);
      const variantText = formatItemVariantLine(item);
      const unitHint = qty > 1 ? `${variantText ? `${variantText} • ` : ''}${formatInr(item.price)} ea` : variantText;

      if (!dryRun) {
        ctx.textAlign = 'center';
        ctx.font = `700 24px ${FONT_SANS}`;
        ctx.fillText(String(qty), MARGIN_X + CONTENT_W - 210, y + 24);

        ctx.textAlign = 'right';
        ctx.font = `800 24px ${FONT_SANS}`;
        ctx.fillText(formatInr(lineTotal), MARGIN_X + CONTENT_W, y + 24);
      }

      ctx.textAlign = 'left';
      ctx.font = `700 23px ${FONT_SANS}`;
      for (const tLine of titleLines) {
        if (!dryRun) ctx.fillText(tLine, MARGIN_X, y + 24);
        y += 30;
      }

      if (unitHint) {
        ctx.font = `500 19px ${FONT_SANS}`;
        const vLines = wrapLines(ctx, unitHint, nameColMaxW);
        for (const vLine of vLines) {
          if (!dryRun) ctx.fillText(`   ${vLine}`, MARGIN_X, y + 18);
          y += 24;
        }
      }

      y += 10;
      if (idx < items.length - 1) {
        if (!dryRun) drawDashedLine(ctx, MARGIN_X, y, MARGIN_X + CONTENT_W, [5, 5], 1.5);
        y += 14;
      }
    });

    y += 8;
    if (!dryRun) drawSolidLine(ctx, MARGIN_X, y, MARGIN_X + CONTENT_W, 3);
    y += 20;

    // ── Summary Totals ────────────────────────────────────────────────────
    const itemsSum = items.reduce((s, it) => s + Number(it.price || 0) * Number(it.quantity || 1), 0);
    const grandTotal = Number(order.totalAmount ?? itemsSum);
    const shippingAmt = Math.max(0, grandTotal - itemsSum);

    ctx.font = `600 22px ${FONT_SANS}`;
    if (!dryRun) {
      ctx.textAlign = 'left';
      ctx.fillText(`Items (${totalPieces} pcs)`, MARGIN_X, y + 20);
      ctx.textAlign = 'right';
      ctx.fillText(formatInr(itemsSum), MARGIN_X + CONTENT_W, y + 20);
    }
    y += 32;

    if (!dryRun) {
      const isIntlShip = Boolean(order.isInternationalShipping || !isIndiaAddrCountry(order.customer?.country));
      ctx.textAlign = 'left';
      ctx.fillText(isIntlShip ? 'International Shipping' : 'Shipping & Packaging', MARGIN_X, y + 20);
      ctx.textAlign = 'right';
      ctx.font = `700 22px ${FONT_SANS}`;
      const shipValText = shippingAmt > 0
        ? formatInr(shippingAmt)
        : isIntlShip
        ? 'Calc. on WhatsApp'
        : 'FREE';
      ctx.fillText(shipValText, MARGIN_X + CONTENT_W, y + 20);
    }
    y += 40;

    // Inverted Grand Total Bar
    const totalBarH = 66;
    if (!dryRun) {
      drawRoundedRect(ctx, MARGIN_X, y, CONTENT_W, totalBarH, 8);
      ctx.fillStyle = '#000000';
      ctx.fill();
      ctx.fillStyle = '#FFFFFF';
      ctx.textAlign = 'left';
      ctx.font = `800 26px ${FONT_SANS}`;
      ctx.fillText(order.paymentStatus === 'PAID' ? 'TOTAL PAID' : 'TOTAL AMOUNT', MARGIN_X + 20, y + 43);
      ctx.textAlign = 'right';
      ctx.font = `900 34px ${FONT_SANS}`;
      ctx.fillText(formatInr(grandTotal), MARGIN_X + CONTENT_W - 20, y + 45);
      ctx.fillStyle = '#000000';
    }
    y += totalBarH + 28;

    // ── Scannable Order ID Barcode ────────────────────────────────────────
    const barcodeH = 82;
    if (!dryRun) {
      drawCode39OnCanvas(ctx, order.orderId, THERMAL_WIDTH_PX / 2, y, CONTENT_W - 60, barcodeH);
    }
    y += barcodeH + 24;

    ctx.textAlign = 'center';
    ctx.font = `700 21px ${FONT_MONO}`;
    if (!dryRun) ctx.fillText(order.orderId || '', THERMAL_WIDTH_PX / 2, y);
    y += 28;

    // ── Footer Thank You ──────────────────────────────────────────────────
    if (!dryRun) drawDashedLine(ctx, MARGIN_X, y, MARGIN_X + CONTENT_W, [8, 6], 2);
    y += 28;

    ctx.font = `800 23px ${FONT_SANS}`;
    if (!dryRun) ctx.fillText('Thank you for shopping with PrettyGlitz!', THERMAL_WIDTH_PX / 2, y);
    y += 30;

    ctx.font = `500 19px ${FONT_SANS}`;
    const footerNotes = [
      `WhatsApp Concierge: ${sender.phone}`,
      'Note: Continuous unboxing video required for transit claims.',
    ];
    for (const note of footerNotes) {
      const lines = wrapLines(ctx, note, CONTENT_W);
      for (const l of lines) {
        if (!dryRun) ctx.fillText(l, THERMAL_WIDTH_PX / 2, y);
        y += 25;
      }
    }

    y += 14;
    if (!dryRun) drawDashedLine(ctx, MARGIN_X, y, MARGIN_X + CONTENT_W, [4, 8], 1.5);
    y += 30;

    return y;
  };

  const finalHeight = Math.ceil(drawOrMeasure(mCtx, true));
  const canvas = document.createElement('canvas');
  canvas.width = THERMAL_WIDTH_PX;
  canvas.height = finalHeight;
  const ctx = canvas.getContext('2d');
  drawOrMeasure(ctx, false);
  return canvas;
};

// ---------------------------------------------------------------------------
// 2. Thermal Shipping Label Canvas Renderer (80mm / 3-inch @ 300 DPI -> 945px)
//    NO LOGO (explicit user requirement: "add logo on the invoice alone")
// ---------------------------------------------------------------------------
export const renderThermalShippingLabelCanvas = async (order, senderOverride = null) => {
  if (!order) throw new Error('Order data is required to build shipping label.');

  const sender = { ...DEFAULT_SENDER_INFO, ...(senderOverride || getSavedSenderInfo()) };
  const measureCanvas = document.createElement('canvas');
  measureCanvas.width = THERMAL_WIDTH_PX;
  measureCanvas.height = 100;
  const mCtx = measureCanvas.getContext('2d');

  const drawOrMeasure = (ctx, dryRun = true) => {
    const outerPad = 30;
    const frameX = outerPad;
    const frameW = THERMAL_WIDTH_PX - outerPad * 2;
    const innerPad = 24;
    const innerW = frameW - innerPad * 2;
    const innerX = frameX + innerPad;

    let y = 32;

    if (!dryRun) {
      ctx.fillStyle = '#FFFFFF';
      ctx.fillRect(0, 0, THERMAL_WIDTH_PX, ctx.canvas.height);
      ctx.fillStyle = '#000000';
    }

    const frameTopY = y;

    // ── Top Black Carrier / Dispatch Header (NO LOGO) ───────────────────────
    const topBandH = 74;
    const isPaid = order.paymentStatus === 'PAID';
    const payBadge = isPaid ? 'PREPAID' : 'PARCEL';

    if (!dryRun) {
      ctx.fillStyle = '#000000';
      ctx.fillRect(frameX, y, frameW, topBandH);

      ctx.fillStyle = '#FFFFFF';
      ctx.textAlign = 'left';
      ctx.font = `900 28px ${FONT_SANS}`;
      ctx.fillText('SHIPPING LABEL', innerX, y + 47);

      // Right badge inside black bar
      const badgeW = 166;
      const badgeH = 44;
      drawRoundedRect(ctx, frameX + frameW - innerPad - badgeW, y + 15, badgeW, badgeH, 6);
      ctx.fillStyle = '#FFFFFF';
      ctx.fill();
      ctx.fillStyle = '#000000';
      ctx.textAlign = 'center';
      ctx.font = `900 22px ${FONT_SANS}`;
      ctx.fillText(payBadge, frameX + frameW - innerPad - badgeW / 2, y + 45);
      ctx.fillStyle = '#000000';
    }
    y += topBandH;

    // ── Courier Partner & Order ID Split Row ──────────────────────────────
    const splitH = 88;
    const splitMidX = frameX + frameW * 0.48;
    if (!dryRun) {
      drawSolidLine(ctx, frameX, y + splitH, frameX + frameW, 3);
      ctx.save();
      ctx.strokeStyle = '#000000';
      ctx.lineWidth = 2.5;
      ctx.beginPath();
      ctx.moveTo(splitMidX, y);
      ctx.lineTo(splitMidX, y + splitH);
      ctx.stroke();
      ctx.restore();

      ctx.textAlign = 'left';
      ctx.font = `700 18px ${FONT_SANS}`;
      ctx.fillText('COURIER PARTNER', innerX, y + 28);
      ctx.font = `900 26px ${FONT_SANS}`;
      ctx.fillText((order.courierPartner || 'ST Courier').toUpperCase(), innerX, y + 66);

      ctx.font = `700 18px ${FONT_SANS}`;
      ctx.fillText('ORDER ID', splitMidX + 20, y + 28);
      ctx.font = `800 26px ${FONT_MONO}`;
      ctx.fillText(`#${order.orderId || '—'}`, splitMidX + 20, y + 66);
    }
    y += splitH;

    // ── Barcode Strip (Tracking ID if assigned, else Order ID) ─────────────
    const barcodeValue = (order.trackingId || '').trim() || order.orderId;
    const barcodeCaption = (order.trackingId || '').trim()
      ? `AWB / TRACKING: ${order.trackingId.trim()}`
      : `REF: ${order.orderId}`;

    y += 18;
    const barcodeH = 84;
    if (!dryRun) {
      drawCode39OnCanvas(ctx, barcodeValue, THERMAL_WIDTH_PX / 2, y, innerW - 20, barcodeH);
    }
    y += barcodeH + 26;

    ctx.textAlign = 'center';
    ctx.font = `800 21px ${FONT_MONO}`;
    if (!dryRun) ctx.fillText(barcodeCaption, THERMAL_WIDTH_PX / 2, y);
    y += 20;
    if (!dryRun) drawSolidLine(ctx, frameX, y, frameX + frameW, 3.5);
    y += 22;

    // ── DELIVER TO SECTION (Primary, Bold, Ultra-Legible) ───────────────────
    if (!dryRun) {
      drawRoundedRect(ctx, innerX, y, 226, 38, 6);
      ctx.fillStyle = '#000000';
      ctx.fill();
      ctx.fillStyle = '#FFFFFF';
      ctx.textAlign = 'center';
      ctx.font = `900 21px ${FONT_SANS}`;
      ctx.fillText('TO : DELIVER TO', innerX + 113, y + 26);
      ctx.fillStyle = '#000000';
    }
    y += 54;

    ctx.textAlign = 'left';
    ctx.font = `900 34px ${FONT_SANS}`;
    const toNameLines = wrapLines(ctx, (order.customer?.name || 'Customer').toUpperCase(), innerW);
    for (const l of toNameLines) {
      if (!dryRun) ctx.fillText(l, innerX, y + 28);
      y += 40;
    }

    y += 4;
    ctx.font = `600 25px ${FONT_SANS}`;
    const toAddrLines = wrapLines(ctx, order.customer?.address || '', innerW);
    for (const l of toAddrLines) {
      if (!dryRun) ctx.fillText(l, innerX, y + 22);
      y += 33;
    }

    // Prominent City + Country + PIN box + Mobile
    const cityStr = (order.customer?.city || '').trim();
    const pinStr = (order.customer?.pincode || '').trim();
    const labelCountry = (order.customer?.country || 'India').trim();
    const isIntlLabel = Boolean(order.isInternationalShipping || !isIndiaAddrCountry(labelCountry));
    const cityPinText = [
      cityStr,
      isIntlLabel ? labelCountry : '',
      pinStr ? `${isIntlLabel ? 'ZIP' : 'PIN'}: ${pinStr}` : '',
    ]
      .filter(Boolean)
      .join('   •   ');
    if (cityPinText) {
      y += 6;
      ctx.font = `900 28px ${FONT_SANS}`;
      const cpLines = wrapLines(ctx, cityPinText.toUpperCase(), innerW);
      for (const l of cpLines) {
        if (!dryRun) ctx.fillText(l, innerX, y + 24);
        y += 36;
      }
    }

    y += 10;
    const phoneBoxH = 48;
    if (!dryRun) {
      ctx.strokeStyle = '#000000';
      ctx.lineWidth = 2.5;
      drawRoundedRect(ctx, innerX, y, innerW, phoneBoxH, 6);
      ctx.stroke();
      ctx.textAlign = 'left';
      ctx.font = `900 26px ${FONT_SANS}`;
      ctx.fillText(`PH: ${formatMobile10(order.customer?.mobile)}`, innerX + 16, y + 33);
    }
    y += phoneBoxH + 24;

    if (!dryRun) drawDashedLine(ctx, frameX + 6, y, frameX + frameW - 6, [8, 6], 2.5);
    y += 22;

    // ── FROM (SENDER) SECTION (Clean Secondary Frame, NO Logo) ──────────────
    if (!dryRun) {
      ctx.strokeStyle = '#000000';
      ctx.lineWidth = 2.5;
      drawRoundedRect(ctx, innerX, y, 184, 34, 6);
      ctx.stroke();
      ctx.textAlign = 'center';
      ctx.font = `900 19px ${FONT_SANS}`;
      ctx.fillText('FROM : SENDER', innerX + 92, y + 24);
    }
    y += 48;

    ctx.textAlign = 'left';
    ctx.font = `800 26px ${FONT_SANS}`;
    if (!dryRun) ctx.fillText(sender.name || 'PrettyGlitz', innerX, y + 22);
    y += 32;

    const senderFullAddress = [sender.addressLine1, sender.addressLine2].filter(Boolean).join(', ');
    ctx.font = `500 22px ${FONT_SANS}`;
    const fromAddrLines = wrapLines(ctx, senderFullAddress, innerW);
    for (const l of fromAddrLines) {
      if (!dryRun) ctx.fillText(l, innerX, y + 20);
      y += 29;
    }

    if (sender.phone) {
      ctx.font = `700 22px ${FONT_SANS}`;
      if (!dryRun) ctx.fillText(`Ph: ${sender.phone}`, innerX, y + 22);
      y += 30;
    }

    y += 18;

    // ── Bottom Parcel Info Grid (3 framed cells) ────────────────────────────
    const totalUnits = (order.items || []).reduce((acc, it) => acc + Number(it.quantity || 1), 0);
    const metaBoxH = 74;
    const col1W = frameW * 0.28;
    const col2W = frameW * 0.36;

    if (!dryRun) {
      drawSolidLine(ctx, frameX, y, frameX + frameW, 3);
      ctx.save();
      ctx.strokeStyle = '#000000';
      ctx.lineWidth = 2;
      ctx.beginPath();
      ctx.moveTo(frameX + col1W, y);
      ctx.lineTo(frameX + col1W, y + metaBoxH);
      ctx.moveTo(frameX + col1W + col2W, y);
      ctx.lineTo(frameX + col1W + col2W, y + metaBoxH);
      ctx.stroke();
      ctx.restore();

      ctx.textAlign = 'center';
      ctx.font = `700 16px ${FONT_SANS}`;
      ctx.fillText('ITEMS', frameX + col1W / 2, y + 25);
      ctx.font = `900 24px ${FONT_SANS}`;
      ctx.fillText(`${totalUnits} ${totalUnits === 1 ? 'PC' : 'PCS'}`, frameX + col1W / 2, y + 56);

      ctx.font = `700 16px ${FONT_SANS}`;
      ctx.fillText('DATE', frameX + col1W + col2W / 2, y + 25);
      ctx.font = `800 20px ${FONT_SANS}`;
      ctx.fillText(formatThermalShortDate(order.createdAt), frameX + col1W + col2W / 2, y + 55);

      ctx.font = `700 16px ${FONT_SANS}`;
      ctx.fillText('HANDLING', frameX + col1W + col2W + (frameW - col1W - col2W) / 2, y + 25);
      ctx.font = `900 20px ${FONT_SANS}`;
      ctx.fillText('FRAGILE', frameX + col1W + col2W + (frameW - col1W - col2W) / 2, y + 55);
    }
    y += metaBoxH;

    // Outer solid border enclosing the entire label cleanly
    if (!dryRun) {
      ctx.strokeStyle = '#000000';
      ctx.lineWidth = 4;
      ctx.strokeRect(frameX, frameTopY, frameW, y - frameTopY);
    }

    y += 26;
    ctx.textAlign = 'center';
    ctx.font = `600 18px ${FONT_SANS}`;
    if (!dryRun) ctx.fillText('Handle with care • Handcrafted Glass Bangles & Jewellery', THERMAL_WIDTH_PX / 2, y);
    y += 24;
    if (!dryRun) drawDashedLine(ctx, frameX, y, frameX + frameW, [4, 8], 1.5);
    y += 26;

    return y;
  };

  const finalHeight = Math.ceil(drawOrMeasure(mCtx, true));
  const canvas = document.createElement('canvas');
  canvas.width = THERMAL_WIDTH_PX;
  canvas.height = finalHeight;
  const ctx = canvas.getContext('2d');
  drawOrMeasure(ctx, false);
  return canvas;
};

// ---------------------------------------------------------------------------
// 3. Standards-Compliant Pure JS Single-Page 80mm PDF Builder
//    MediaBox: [0, 0, 226.77pt, heightPt] -> exact 80mm (3.15 in) roll width!
// ---------------------------------------------------------------------------
const base64ToUint8Array = (base64) => {
  const binStr = atob(base64);
  const len = binStr.length;
  const bytes = new Uint8Array(len);
  for (let i = 0; i < len; i += 1) {
    bytes[i] = binStr.charCodeAt(i);
  }
  return bytes;
};

export const build80mmPdfFromJpeg = (jpegBytes, imgWidthPx, imgHeightPx) => {
  // 80mm in PDF points (72 pt / inch; 25.4 mm / inch)
  const pageWidthPt = (80 / 25.4) * 72; // 226.77165...
  const pageHeightPt = (imgHeightPx / imgWidthPx) * pageWidthPt;
  const wPtStr = pageWidthPt.toFixed(2);
  const hPtStr = pageHeightPt.toFixed(2);

  const encoder = new TextEncoder();
  const chunks = [];
  const offsets = [0]; // 1-based object index offsets
  let cursor = 0;

  const pushBytes = (uint8) => {
    chunks.push(uint8);
    cursor += uint8.length;
  };
  const pushStr = (str) => {
    pushBytes(encoder.encode(str));
  };

  pushStr('%PDF-1.4\n%\xFF\xFF\xFF\xFF\n');

  // Obj 1: Catalog
  offsets.push(cursor);
  pushStr('1 0 obj\n<< /Type /Catalog /Pages 2 0 R >>\nendobj\n');

  // Obj 2: Pages
  offsets.push(cursor);
  pushStr('2 0 obj\n<< /Type /Pages /Kids [3 0 R] /Count 1 >>\nendobj\n');

  // Obj 3: Page (exact 80mm x dynamic height)
  offsets.push(cursor);
  pushStr(
    `3 0 obj\n<< /Type /Page /Parent 2 0 R /MediaBox [0 0 ${wPtStr} ${hPtStr}] /Resources << /XObject << /Im0 5 0 R >> >> /Contents 4 0 R >>\nendobj\n`
  );

  // Obj 4: Content Stream
  const streamContent = `q\n${wPtStr} 0 0 ${hPtStr} 0 0 cm\n/Im0 Do\nQ\n`;
  offsets.push(cursor);
  pushStr(`4 0 obj\n<< /Length ${streamContent.length} >>\nstream\n${streamContent}endstream\nendobj\n`);

  // Obj 5: JPEG Image XObject
  offsets.push(cursor);
  pushStr(
    `5 0 obj\n<< /Type /XObject /Subtype /Image /Width ${imgWidthPx} /Height ${imgHeightPx} /ColorSpace /DeviceRGB /BitsPerComponent 8 /Filter /DCTDecode /Length ${jpegBytes.length} >>\nstream\n`
  );
  pushBytes(jpegBytes);
  pushStr('\nendstream\nendobj\n');

  const xrefOffset = cursor;
  pushStr(`xref\n0 6\n0000000000 65535 f \r\n`);
  for (let i = 1; i <= 5; i += 1) {
    pushStr(`${String(offsets[i]).padStart(10, '0')} 00000 n \r\n`);
  }
  pushStr(`trailer\n<< /Size 6 /Root 1 0 R >>\nstartxref\n${xrefOffset}\n%%EOF\n`);

  const out = new Uint8Array(cursor);
  let pos = 0;
  for (const chunk of chunks) {
    out.set(chunk, pos);
    pos += chunk.length;
  }
  return out;
};

export const canvasTo80mmPdfBlob = (canvas) => {
  const dataUrl = canvas.toDataURL('image/jpeg', 0.96);
  const base64 = dataUrl.split(',')[1];
  const jpegBytes = base64ToUint8Array(base64);
  const pdfBytes = build80mmPdfFromJpeg(jpegBytes, canvas.width, canvas.height);
  return new Blob([pdfBytes], { type: 'application/pdf' });
};

const triggerBlobDownload = (blob, filename) => {
  const url = URL.createObjectURL(blob);
  const link = document.createElement('a');
  link.href = url;
  link.download = filename;
  document.body.appendChild(link);
  link.click();
  document.body.removeChild(link);
  setTimeout(() => URL.revokeObjectURL(url), 4000);
};

export const downloadThermalInvoicePdf = async (order, senderOverride = null) => {
  const canvas = await renderThermalInvoiceCanvas(order, senderOverride);
  const blob = canvasTo80mmPdfBlob(canvas);
  const safeId = String(order.orderId || 'order').toLowerCase().replace(/[^a-z0-9-_]/g, '');
  triggerBlobDownload(blob, `${safeId}-invoice-80mm.pdf`);
};

export const downloadThermalShippingLabelPdf = async (order, senderOverride = null) => {
  const canvas = await renderThermalShippingLabelCanvas(order, senderOverride);
  const blob = canvasTo80mmPdfBlob(canvas);
  const safeId = String(order.orderId || 'order').toLowerCase().replace(/[^a-z0-9-_]/g, '');
  triggerBlobDownload(blob, `${safeId}-shipping-label-80mm.pdf`);
};

// ---------------------------------------------------------------------------
// 4. Native @page { size: 80mm auto; margin: 0 } Browser Print Helper
// ---------------------------------------------------------------------------
export const printThermalCanvas80mm = async (type, order, senderOverride = null) => {
  const canvas =
    type === 'label'
      ? await renderThermalShippingLabelCanvas(order, senderOverride)
      : await renderThermalInvoiceCanvas(order, senderOverride);

  const imgSrc = canvas.toDataURL('image/png');
  const title =
    type === 'label'
      ? `${order.orderId || 'Order'} - 3in Shipping Label`
      : `${order.orderId || 'Order'} - 3in Invoice`;

  const iframe = document.createElement('iframe');
  iframe.style.position = 'fixed';
  iframe.style.right = '0';
  iframe.style.bottom = '0';
  iframe.style.width = '0';
  iframe.style.height = '0';
  iframe.style.border = '0';
  document.body.appendChild(iframe);

  const doc = iframe.contentWindow?.document;
  if (!doc) {
    document.body.removeChild(iframe);
    throw new Error('Could not initialize thermal print frame.');
  }

  doc.open();
  doc.write(`<!doctype html>
<html>
  <head>
    <meta charset="utf-8" />
    <title>${title}</title>
    <style>
      @page {
        size: 80mm auto;
        margin: 0;
      }
      html, body {
        margin: 0;
        padding: 0;
        width: 80mm;
        background: #ffffff;
      }
      img {
        display: block;
        width: 80mm;
        height: auto;
      }
    </style>
  </head>
  <body>
    <img id="thermal-sheet" src="${imgSrc}" alt="${title}" />
    <script>
      var img = document.getElementById('thermal-sheet');
      function go() {
        setTimeout(function() {
          window.focus();
          window.print();
        }, 120);
      }
      if (img.complete) go(); else img.onload = go;
    </script>
  </body>
</html>`);
  doc.close();

  setTimeout(() => {
    if (iframe.parentNode) {
      iframe.parentNode.removeChild(iframe);
    }
  }, 60000);
};
