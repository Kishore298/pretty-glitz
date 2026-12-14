const fs = require('fs');
const path = require('path');
const zlib = require('zlib');
const { isIndiaCountry, formatDisplayPhone } = require('../utils/phoneHelper');

const LOGO_PATH = path.resolve(__dirname, '..', 'assets', 'pretty-glitz-logo.png');

// Cached downsampled RGB XObject buffer for PrettyGlitz logo so PDF stays fast & compact
let cachedLogoRgb = null;

/**
 * Decodes an 8-bit PNG (colorType 2 RGB or 6 RGBA) using Node built-in zlib,
 * flattens alpha over white (#FFFFFF), and downsamples to ~208px wide for crisp compact PDF embedding.
 */
const loadLogoPdfImage = () => {
  if (cachedLogoRgb !== null) return cachedLogoRgb;
  try {
    if (!fs.existsSync(LOGO_PATH)) {
      cachedLogoRgb = false;
      return null;
    }
    const buf = fs.readFileSync(LOGO_PATH);
    if (buf.toString('ascii', 1, 4) !== 'PNG') {
      cachedLogoRgb = false;
      return null;
    }

    let offset = 8;
    let width = 0;
    let height = 0;
    let bitDepth = 8;
    let colorType = 6;
    const idatChunks = [];

    while (offset < buf.length) {
      const length = buf.readUInt32BE(offset);
      const type = buf.toString('ascii', offset + 4, offset + 8);
      const dataStart = offset + 8;
      if (type === 'IHDR') {
        width = buf.readUInt32BE(dataStart);
        height = buf.readUInt32BE(dataStart + 4);
        bitDepth = buf[dataStart + 8];
        colorType = buf[dataStart + 9];
      } else if (type === 'IDAT') {
        idatChunks.push(buf.subarray(dataStart, dataStart + length));
      } else if (type === 'IEND') {
        break;
      }
      offset += 12 + length;
    }

    if (bitDepth !== 8 || (colorType !== 6 && colorType !== 2) || !width || !height) {
      cachedLogoRgb = false;
      return null;
    }

    const bpp = colorType === 6 ? 4 : 3;
    const stride = width * bpp;
    const inflated = zlib.inflateSync(Buffer.concat(idatChunks));
    const raw = Buffer.alloc(height * stride);

    const paeth = (a, b, c) => {
      const p = a + b - c;
      const pa = Math.abs(p - a);
      const pb = Math.abs(p - b);
      const pc = Math.abs(p - c);
      if (pa <= pb && pa <= pc) return a;
      if (pb <= pc) return b;
      return c;
    };

    for (let y = 0; y < height; y += 1) {
      const inRow = y * (stride + 1);
      const filterType = inflated[inRow];
      const outRow = y * stride;
      const prevRow = (y - 1) * stride;

      for (let x = 0; x < stride; x += 1) {
        const val = inflated[inRow + 1 + x];
        const a = x >= bpp ? raw[outRow + x - bpp] : 0;
        const b = y > 0 ? raw[prevRow + x] : 0;
        const c = x >= bpp && y > 0 ? raw[prevRow + x - bpp] : 0;

        let recon = val;
        if (filterType === 1) recon = (val + a) & 0xff;
        else if (filterType === 2) recon = (val + b) & 0xff;
        else if (filterType === 3) recon = (val + ((a + b) >> 1)) & 0xff;
        else if (filterType === 4) recon = (val + paeth(a, b, c)) & 0xff;
        raw[outRow + x] = recon;
      }
    }

    // Downsample to max ~220px wide & flatten alpha onto pure white background
    const targetW = Math.min(220, width);
    const scale = width / targetW;
    const targetH = Math.max(1, Math.round(height / scale));
    const rgbOut = Buffer.alloc(targetW * targetH * 3);

    for (let ty = 0; ty < targetH; ty += 1) {
      const sy = Math.min(height - 1, Math.floor(ty * scale));
      for (let tx = 0; tx < targetW; tx += 1) {
        const sx = Math.min(width - 1, Math.floor(tx * scale));
        const srcIdx = sy * stride + sx * bpp;
        const dstIdx = (ty * targetW + tx) * 3;
        const alpha = bpp === 4 ? raw[srcIdx + 3] / 255 : 1;
        rgbOut[dstIdx] = Math.round(raw[srcIdx] * alpha + 255 * (1 - alpha));
        rgbOut[dstIdx + 1] = Math.round(raw[srcIdx + 1] * alpha + 255 * (1 - alpha));
        rgbOut[dstIdx + 2] = Math.round(raw[srcIdx + 2] * alpha + 255 * (1 - alpha));
      }
    }

    cachedLogoRgb = {
      width: targetW,
      height: targetH,
      compressed: zlib.deflateSync(rgbOut, { level: 6 }),
    };
    return cachedLogoRgb;
  } catch {
    cachedLogoRgb = false;
    return null;
  }
};

// Escape ASCII strings cleanly for PDF Type1 Helvetica text operators
const pdfEscape = (str) =>
  String(str ?? '')
    .replace(/[^\x20-\x7E]/g, ' ')
    .replace(/\\/g, '\\\\')
    .replace(/\(/g, '\\(')
    .replace(/\)/g, '\\)');

// Conservative average Helvetica character width factor for wrapping
const approxTextWidth = (text, fontSize, isBold = false) =>
  String(text || '').length * fontSize * (isBold ? 0.56 : 0.51);

const wrapText = (text, maxWidthPt, fontSize, isBold = false) => {
  const clean = String(text || '').replace(/[^\x20-\x7E\r\n]/g, ' ').trim();
  if (!clean) return [];
  const words = clean.split(/\s+/).filter(Boolean);
  const lines = [];
  let cur = '';
  for (const w of words) {
    const cand = cur ? `${cur} ${w}` : w;
    if (!cur || approxTextWidth(cand, fontSize, isBold) <= maxWidthPt) {
      cur = cand;
    } else {
      lines.push(cur);
      cur = w;
    }
  }
  if (cur) lines.push(cur);
  return lines;
};

const formatInrAscii = (amount) => `Rs. ${Number(amount || 0).toLocaleString('en-IN')}`;

const formatInvoiceDate = (iso) => {
  const d = iso ? new Date(iso) : new Date();
  if (Number.isNaN(d.getTime())) return '-';
  return d.toLocaleString('en-IN', {
    day: '2-digit',
    month: 'short',
    year: 'numeric',
    hour: '2-digit',
    minute: '2-digit',
    hour12: true,
  });
};

/**
 * Generates an exact 80mm-wide (226.77pt) vector Order Invoice PDF Buffer
 * with embedded PrettyGlitz brand logo, customer details, itemized table, and payment ref.
 */
const generateOrderInvoicePdf = (order) => {
  if (!order) throw new Error('Order payload is required to generate PDF invoice.');

  const pageW = 226.77; // 80mm in points
  const marginX = 11;
  const contentW = pageW - marginX * 2;
  const logo = loadLogoPdfImage();

  const items = Array.isArray(order.items) ? order.items : [];
  const customerName = order.customer?.name || 'Customer';
  const formattedMobile = formatDisplayPhone(order.customer?.mobile);
  const countryStr = (order.customer?.country || 'India').trim();
  const isIntl = Boolean(order.isInternationalShipping || (countryStr && !isIndiaCountry(countryStr)));
  const fullAddr = [
    order.customer?.address,
    [order.customer?.city, order.customer?.state, isIntl ? countryStr : '', order.customer?.pincode]
      .filter(Boolean)
      .join(' - '),
  ]
    .filter(Boolean)
    .join(', ');

  // Pre-compute wrapped lines & dynamic height from top cursor (topY grows down, converted to PDF y = pageH - topY)
  const ops = [];
  let y = 14;

  const pushRect = (x, topY, w, h, fill = false, stroke = false, gray = 0) => {
    ops.push({ kind: 'rect', x, topY, w, h, fill, stroke, gray });
  };
  const pushLine = (x1, topY1, x2, topY2, lw = 0.75, dashed = false) => {
    ops.push({ kind: 'line', x1, topY1, x2, topY2, lw, dashed });
  };
  const pushText = (text, x, topY, size, bold = false, align = 'left', white = false) => {
    ops.push({ kind: 'text', text: String(text ?? ''), x, topY, size, bold, align, white });
  };

  // Logo (centered)
  if (logo) {
    const logoH = 38;
    const logoW = (logo.width / logo.height) * logoH;
    ops.push({ kind: 'logo', x: (pageW - logoW) / 2, topY: y, w: logoW, h: logoH });
    y += logoH + 5;
  }

  pushText('PRETTYGLITZ', pageW / 2, y + 10, 13, true, 'center');
  y += 14;
  pushText('HANDCRAFTED JEWELLERY & BANGLES', pageW / 2, y + 6, 6.2, true, 'center');
  y += 9;
  pushText('Tamil Nadu, India | +91 70107 37706', pageW / 2, y + 6, 6.5, false, 'center');
  y += 9;
  pushText('www.prettyglitz.in', pageW / 2, y + 6, 6.5, false, 'center');
  y += 11;

  // ORDER INVOICE inverted black banner
  pushRect(marginX, y, contentW, 15, true, false, 0);
  pushText('ORDER INVOICE', pageW / 2, y + 10.5, 8.5, true, 'center', true);
  y += 21;

  // Order Meta Box
  const metaTop = y;
  const hasPayRef = Boolean(order.paymentGatewayPaymentId);
  const metaH = hasPayRef ? 42 : 32;
  pushRect(marginX, metaTop, contentW, metaH, false, true, 0);
  pushText('INVOICE / ORDER NO', marginX + 5, y + 8, 5.8, true, 'left');
  pushText(`#${order.orderId || '-'}`, marginX + 5, y + 16.5, 8.5, true, 'left');
  pushText('ORDER DATE', marginX + contentW - 5, y + 8, 5.8, true, 'right');
  pushText(formatInvoiceDate(order.createdAt), marginX + contentW - 5, y + 16.5, 6.2, false, 'right');
  pushLine(marginX + 4, y + 20.5, marginX + contentW - 4, y + 20.5, 0.4, true);

  const payText = order.paymentStatus === 'PAID' ? 'PAID (ONLINE)' : order.paymentStatus || 'PAID';
  pushText(`PAYMENT: ${payText}`, marginX + 5, y + 28.5, 6, true, 'left');
  pushText(`STATUS: ${String(order.status || 'CONFIRMED').toUpperCase()}`, marginX + contentW - 5, y + 28.5, 6, true, 'right');
  if (hasPayRef) {
    pushText(`REF: ${order.paymentGatewayPaymentId}`, marginX + 5, y + 37.5, 6, false, 'left');
  }
  y += metaH + 9;

  // BILLED TO
  pushText('BILLED TO', marginX, y + 6, 6.2, true, 'left');
  y += 9;
  for (const nl of wrapText(customerName, contentW, 8.5, true)) {
    pushText(nl, marginX, y + 7, 8.5, true, 'left');
    y += 10;
  }
  pushText(`Ph: ${formattedMobile}`, marginX, y + 6, 7, true, 'left');
  y += 9;
  for (const al of wrapText(fullAddr, contentW, 6.8, false)) {
    pushText(al, marginX, y + 6, 6.8, false, 'left');
    y += 8.8;
  }
  y += 6;

  // Items Table Header
  pushLine(marginX, y, marginX + contentW, y, 0.9);
  y += 9;
  pushText('ITEM & DETAILS', marginX, y, 6.5, true, 'left');
  pushText('QTY', marginX + contentW - 56, y, 6.5, true, 'center');
  pushText('AMOUNT', marginX + contentW, y, 6.5, true, 'right');
  y += 4;
  pushLine(marginX, y, marginX + contentW, y, 0.9);
  y += 8;

  const itemMaxW = contentW - 72;
  let totalPcs = 0;

  items.forEach((item, idx) => {
    const qty = Number(item.quantity || 1);
    totalPcs += qty;
    const lineAmt = Number(item.price || 0) * qty;
    const variantParts = [];
    if (item.colorName) variantParts.push(item.colorName);
    if (item.size) variantParts.push(`Sz ${item.size}`);
    if (item.pieceCount) variantParts.push(`${item.pieceCount}pcs`);
    if (qty > 1) variantParts.push(`${formatInrAscii(item.price)} ea`);
    const subLine = variantParts.join(' | ');

    pushText(String(qty), marginX + contentW - 56, y + 2, 7.5, true, 'center');
    pushText(formatInrAscii(lineAmt), marginX + contentW, y + 2, 7.5, true, 'right');

    const titleLines = wrapText(`${idx + 1}. ${item.name || 'Item'}`, itemMaxW, 7.5, true);
    for (const tl of titleLines) {
      pushText(tl, marginX, y + 2, 7.5, true, 'left');
      y += 9.2;
    }

    if (subLine) {
      for (const sl of wrapText(subLine, itemMaxW, 6.3, false)) {
        pushText(`  ${sl}`, marginX, y + 1, 6.3, false, 'left');
        y += 7.8;
      }
    }

    y += 3;
    if (idx < items.length - 1) {
      pushLine(marginX, y, marginX + contentW, y, 0.4, true);
      y += 7;
    }
  });

  y += 2;
  pushLine(marginX, y, marginX + contentW, y, 0.9);
  y += 9;

  const itemsSum = items.reduce((s, it) => s + Number(it.price || 0) * Number(it.quantity || 1), 0);
  const grandTotal = Number(order.totalAmount ?? itemsSum);
  const shippingAmt = Math.max(0, grandTotal - itemsSum);

  pushText(`Items (${totalPcs} pcs)`, marginX, y, 7, false, 'left');
  pushText(formatInrAscii(itemsSum), marginX + contentW, y, 7, false, 'right');
  y += 10;

  pushText(isIntl ? 'International Shipping' : 'All-India Shipping', marginX, y, 7, false, 'left');
  const shippingAmtText = shippingAmt > 0
    ? formatInrAscii(shippingAmt)
    : isIntl
    ? 'Calc. on WhatsApp'
    : 'FREE';
  pushText(shippingAmtText, marginX + contentW, y, 7, true, 'right');
  y += 6;

  // TOTAL PAID black bar
  pushRect(marginX, y, contentW, 18, true, false, 0);
  pushText(order.paymentStatus === 'PAID' ? 'TOTAL PAID' : 'TOTAL AMOUNT', marginX + 6, y + 12, 8, true, 'left', true);
  pushText(formatInrAscii(grandTotal), marginX + contentW - 6, y + 12.5, 9.5, true, 'right', true);
  y += 25;

  pushLine(marginX, y, marginX + contentW, y, 0.4, true);
  y += 9;
  pushText('Thank you for shopping with PrettyGlitz!', pageW / 2, y, 7, true, 'center');
  y += 9;
  pushText('Queries? Message Admin WhatsApp: +91 70107 37706', pageW / 2, y, 6.2, false, 'center');
  y += 8;
  pushText('Continuous unboxing video required for transit claims.', pageW / 2, y, 5.8, false, 'center');
  y += 12;

  const pageH = Number(y.toFixed(2));
  const streamLines = [];

  for (const op of ops) {
    if (op.kind === 'logo' && logo) {
      const pdfY = (pageH - op.topY - op.h).toFixed(2);
      streamLines.push(`q ${op.w.toFixed(2)} 0 0 ${op.h.toFixed(2)} ${op.x.toFixed(2)} ${pdfY} cm /Im0 Do Q`);
    } else if (op.kind === 'rect') {
      const pdfY = (pageH - op.topY - op.h).toFixed(2);
      if (op.fill) {
        streamLines.push(`${op.gray} g ${op.x.toFixed(2)} ${pdfY} ${op.w.toFixed(2)} ${op.h.toFixed(2)} re f`);
      } else if (op.stroke) {
        streamLines.push(`0 G 0.75 w [] 0 d ${op.x.toFixed(2)} ${pdfY} ${op.w.toFixed(2)} ${op.h.toFixed(2)} re S`);
      }
    } else if (op.kind === 'line') {
      const y1 = (pageH - op.topY1).toFixed(2);
      const y2 = (pageH - op.topY2).toFixed(2);
      streamLines.push(
        `0 G ${op.lw} w ${op.dashed ? '[3 2] 0 d' : '[] 0 d'} ${op.x1.toFixed(2)} ${y1} m ${op.x2.toFixed(2)} ${y2} l S`
      );
    } else if (op.kind === 'text') {
      const pdfY = (pageH - op.topY).toFixed(2);
      const fontKey = op.bold ? '/F2' : '/F1';
      let drawX = op.x;
      const wEst = approxTextWidth(op.text, op.size, op.bold);
      if (op.align === 'center') drawX = op.x - wEst / 2;
      else if (op.align === 'right') drawX = op.x - wEst;
      drawX = Math.max(2, drawX);
      const colorOp = op.white ? '1 g' : '0 g';
      streamLines.push(`BT ${colorOp} ${fontKey} ${op.size} Tf ${drawX.toFixed(2)} ${pdfY} Td (${pdfEscape(op.text)}) Tj ET`);
    }
  }

  const streamStr = streamLines.join('\n') + '\n';
  const streamBuf = Buffer.from(streamStr, 'latin1');

  // Assemble PDF objects
  const chunks = [];
  const offsets = [0];
  let cursor = 0;

  const pushBuf = (b) => {
    chunks.push(b);
    cursor += b.length;
  };
  const pushAscii = (s) => pushBuf(Buffer.from(s, 'latin1'));

  pushBuf(Buffer.from([0x25, 0x50, 0x44, 0x46, 0x2d, 0x31, 0x2e, 0x34, 0x0a, 0x25, 0xe2, 0xe3, 0xcf, 0xd3, 0x0a]));

  offsets.push(cursor); // 1: Catalog
  pushAscii('1 0 obj\n<< /Type /Catalog /Pages 2 0 R >>\nendobj\n');

  offsets.push(cursor); // 2: Pages
  pushAscii('2 0 obj\n<< /Type /Pages /Kids [3 0 R] /Count 1 >>\nendobj\n');

  const xObjDict = logo ? ' /XObject << /Im0 7 0 R >>' : '';
  offsets.push(cursor); // 3: Page
  pushAscii(
    `3 0 obj\n<< /Type /Page /Parent 2 0 R /MediaBox [0 0 ${pageW.toFixed(2)} ${pageH.toFixed(2)}] /Resources << /Font << /F1 5 0 R /F2 6 0 R >>${xObjDict} >> /Contents 4 0 R >>\nendobj\n`
  );

  offsets.push(cursor); // 4: Contents
  pushAscii(`4 0 obj\n<< /Length ${streamBuf.length} >>\nstream\n`);
  pushBuf(streamBuf);
  pushAscii('endstream\nendobj\n');

  offsets.push(cursor); // 5: Helvetica Regular
  pushAscii('5 0 obj\n<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica /Encoding /WinAnsiEncoding >>\nendobj\n');

  offsets.push(cursor); // 6: Helvetica Bold
  pushAscii('6 0 obj\n<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica-Bold /Encoding /WinAnsiEncoding >>\nendobj\n');

  if (logo) {
    offsets.push(cursor); // 7: Embedded Logo FlateDecode RGB XObject
    pushAscii(
      `7 0 obj\n<< /Type /XObject /Subtype /Image /Width ${logo.width} /Height ${logo.height} /ColorSpace /DeviceRGB /BitsPerComponent 8 /Filter /FlateDecode /Length ${logo.compressed.length} >>\nstream\n`
    );
    pushBuf(logo.compressed);
    pushAscii('\nendstream\nendobj\n');
  }

  const objCount = logo ? 8 : 7;
  const xrefOffset = cursor;
  pushAscii(`xref\n0 ${objCount}\n0000000000 65535 f \r\n`);
  for (let i = 1; i < objCount; i += 1) {
    pushAscii(`${String(offsets[i]).padStart(10, '0')} 00000 n \r\n`);
  }
  pushAscii(`trailer\n<< /Size ${objCount} /Root 1 0 R >>\nstartxref\n${xrefOffset}\n%%EOF\n`);

  return Buffer.concat(chunks);
};

module.exports = {
  generateOrderInvoicePdf,
};
