/**
 * International & Indian WhatsApp phone normalization + country helpers.
 *
 * Canonical storage format:
 *   - Indian mobiles (+91 + 10 digits [6-9]\d{9}): 10-digit string (e.g. "9876543210")
 *     to remain 100% compatible with existing User, Order, and FcmToken records.
 *   - International mobiles: E.164 with leading "+" (e.g. "+14155552671", "+971501234567").
 */

const INDIA_ALIASES = new Set(['', 'india', 'in', 'bharat', 'republic of india']);

const COUNTRY_NAME_TO_CC = {
  india: '91',
  'united states': '1',
  usa: '1',
  us: '1',
  canada: '1',
  'united kingdom': '44',
  uk: '44',
  gb: '44',
  'united arab emirates': '971',
  uae: '971',
  singapore: '65',
  malaysia: '60',
  australia: '61',
  'saudi arabia': '966',
  qatar: '974',
  kuwait: '965',
  oman: '968',
  bahrain: '973',
  'sri lanka': '94',
  nepal: '977',
  bangladesh: '880',
  pakistan: '92',
  germany: '49',
  france: '33',
  netherlands: '31',
  'new zealand': '64',
  japan: '81',
  italy: '39',
  spain: '34',
  switzerland: '41',
  ireland: '353',
  'south africa': '27',
  nigeria: '234',
  kenya: '254',
  indonesia: '62',
  thailand: '66',
  philippines: '63',
  vietnam: '84',
  'south korea': '82',
  china: '86',
  'hong kong': '852',
  taiwan: '886',
  maldives: '960',
  mauritius: '230',
  fiji: '679',
};

const KNOWN_CALLING_CODES_DESC = Array.from(
  new Set([
    ...Object.values(COUNTRY_NAME_TO_CC),
    '1242', '1246', '1264', '1268', '1284', '1340', '1345', '1441', '1473',
    '1649', '1664', '1670', '1671', '1684', '1721', '1758', '1767', '1784',
    '1787', '1809', '1868', '1869', '1876',
    '211', '212', '213', '216', '218', '220', '221', '222', '223', '224', '225',
    '226', '227', '228', '229', '230', '231', '232', '233', '234', '235', '236',
    '237', '238', '239', '240', '241', '242', '243', '244', '245', '248', '249',
    '250', '251', '252', '253', '254', '255', '256', '257', '258', '260', '261',
    '262', '263', '264', '265', '266', '267', '268', '269', '291', '297', '298',
    '299', '350', '351', '352', '353', '354', '356', '357', '358', '359', '370',
    '371', '372', '373', '374', '375', '376', '377', '378', '379', '380', '381',
    '382', '383', '385', '386', '387', '389', '420', '421', '423', '500', '501',
    '502', '503', '504', '505', '506', '507', '509', '590', '591', '592', '593',
    '594', '595', '596', '597', '598', '599', '670', '673', '674', '675', '676',
    '677', '678', '679', '680', '682', '683', '685', '686', '687', '688', '689',
    '691', '692', '850', '852', '853', '855', '856', '880', '886', '960', '961',
    '962', '963', '964', '965', '966', '967', '968', '970', '971', '972', '973',
    '974', '975', '976', '977', '992', '993', '994', '995', '996', '998',
    '20', '27', '30', '31', '32', '33', '34', '36', '39', '40', '41', '43', '44',
    '45', '46', '47', '48', '49', '51', '52', '53', '54', '55', '56', '57', '58',
    '60', '61', '62', '63', '64', '65', '66', '81', '82', '84', '86', '90', '91',
    '92', '93', '94', '95', '98', '1', '7',
  ])
).sort((a, b) => b.length - a.length);

const isIndiaCountry = (country) => {
  const norm = String(country ?? 'India').trim().toLowerCase();
  return INDIA_ALIASES.has(norm);
};

const getCountryDialDigits = (countryName) => {
  const norm = String(countryName || '').trim().toLowerCase();
  return COUNTRY_NAME_TO_CC[norm] || '';
};

const cleanExplicitInternationalDigits = (rawDigits) => {
  const digits = String(rawDigits || '').replace(/\D/g, '').replace(/^0+/, '');
  if (!digits) return '';

  // Handle +91 with optional domestic trunk '0' (e.g., +91 063744 18536)
  if (digits.startsWith('91')) {
    const after91 = digits.slice(2).replace(/^0+/, '');
    if (/^[6-9]\d{9}$/.test(after91)) {
      return after91;
    }
  }

  // Strip domestic trunk '0' immediately after any known ITU country code (e.g., +44 07700 900123 -> +447700900123)
  for (const cc of KNOWN_CALLING_CODES_DESC) {
    if (digits.startsWith(cc)) {
      const rest = digits.slice(cc.length);
      if (rest.startsWith('0')) {
        const cleanRest = rest.replace(/^0+/, '');
        const candidate = `${cc}${cleanRest}`;
        if (cleanRest.length >= 6 && /^[1-9]\d{6,14}$/.test(candidate)) {
          return `+${candidate}`;
        }
      }
      break;
    }
  }

  return /^[1-9]\d{6,14}$/.test(digits) ? `+${digits}` : '';
};

/**
 * Normalizes a mobile number + optional separate countryCode (e.g. "+91", "+971")
 * + optional destination country name into canonical DB format
 * (10 digits for India, "+<E.164>" for international).
 * Strips spaces, dashes, parentheses, and leading trunk zeros automatically.
 * Returns '' if invalid.
 */
const normalizeCustomerMobile = (rawMobile, countryCode = '', countryName = '') => {
  const compact = String(rawMobile || '').trim().replace(/[\s\-().]/g, '');
  const rawCcDigits = String(countryCode || '').replace(/\D/g, '');
  if (!compact) return '';

  // 1. Explicit "+" international prefix
  if (compact.startsWith('+')) {
    return cleanExplicitInternationalDigits(compact.slice(1));
  }

  // 2. Explicit "00" international call prefix (unless India selected with 10 Indian digits right after 00)
  if (compact.startsWith('00') && !rawCcDigits) {
    const after00 = compact.slice(2).replace(/\D/g, '');
    if (isIndiaCountry(countryName) && /^[6-9]\d{9}$/.test(after00)) {
      return after00;
    }
    const intl = cleanExplicitInternationalDigits(after00);
    if (intl) return intl;
  }

  let digitsOnly = compact.replace(/\D/g, '');
  if (!digitsOnly) return '';

  // 3. Separate dial code provided (Login / OTP flow)
  if (rawCcDigits) {
    if (rawCcDigits === '91') {
      let national = digitsOnly.replace(/^0+/, '');
      if (national.startsWith('91')) {
        const stripped = national.slice(2).replace(/^0+/, '');
        if (/^[6-9]\d{9}$/.test(stripped)) national = stripped;
      }
      return /^[6-9]\d{9}$/.test(national) ? national : '';
    }

    let national = digitsOnly;
    if (national.startsWith(rawCcDigits) && national.length - rawCcDigits.length >= 6) {
      national = national.slice(rawCcDigits.length);
    }
    national = national.replace(/^0+/, '');
    const combined = `${rawCcDigits}${national}`;
    return /^[1-9]\d{6,14}$/.test(combined) ? `+${combined}` : '';
  }

  // 4. Single freeform field without "+" or "00"
  const noZeros = digitsOnly.replace(/^0+/, '');
  if (!noZeros) return '';

  // If non-India country hint is provided (e.g., UAE 0501234567, UK 07700900123, US 4155552671 without dial code)
  const hintCc = !isIndiaCountry(countryName) ? getCountryDialDigits(countryName) : '';
  if (hintCc) {
    if (digitsOnly.startsWith(hintCc)) {
      const stripped = digitsOnly.slice(hintCc.length).replace(/^0+/, '');
      const candidate = `${hintCc}${stripped}`;
      if (stripped.length >= 6 && /^[1-9]\d{6,14}$/.test(candidate)) {
        return `+${candidate}`;
      }
    }
    const candidate = `${hintCc}${noZeros}`;
    if (noZeros.length >= 6 && /^[1-9]\d{6,14}$/.test(candidate)) {
      return `+${candidate}`;
    }
  }

  // 91 + optional 0 + 10-digit Indian mobile
  if (noZeros.startsWith('91')) {
    const after91 = noZeros.slice(2).replace(/^0+/, '');
    if (/^[6-9]\d{9}$/.test(after91)) {
      return after91;
    }
  }

  // Plain 10-digit Indian mobile or with leading trunk zeros (e.g., 06374418536)
  if (/^[6-9]\d{9}$/.test(noZeros)) {
    return noZeros;
  }

  // Full international digits typed without "+" (e.g., 971501234567 or 14155552671)
  if (/^[1-9]\d{7,14}$/.test(noZeros) && noZeros.length >= 10) {
    return cleanExplicitInternationalDigits(noZeros);
  }

  return '';
};

const isValidCanonicalMobile = (val) => {
  const s = String(val || '').trim();
  return /^[6-9]\d{9}$/.test(s) || /^\+[1-9]\d{6,14}$/.test(s);
};

/**
 * Normalizes any phone number into digits-only E.164 required by Meta WhatsApp Cloud API.
 */
const toWhatsAppDigits = (raw) => {
  const canonical = normalizeCustomerMobile(raw);
  if (canonical) {
    return canonical.startsWith('+') ? canonical.slice(1) : `91${canonical}`;
  }
  const digits = String(raw || '').replace(/\D/g, '').replace(/^0+/, '');
  if (!digits) return '';
  if (digits.length === 10 && /^[6-9]\d{9}$/.test(digits)) {
    return `91${digits}`;
  }
  return digits;
};

/**
 * Formats Indian or international numbers for readable UI / alerts / invoices.
 */
const formatDisplayPhone = (raw) => {
  const s = String(raw || '').trim();
  if (!s) return '-';
  if (/^[6-9]\d{9}$/.test(s)) {
    return `+91 ${s.slice(0, 5)} ${s.slice(5)}`;
  }
  if (s.startsWith('+')) {
    return s;
  }
  const digits = s.replace(/\D/g, '').replace(/^0+/, '');
  if (digits.length === 12 && digits.startsWith('91') && /^[6-9]\d{9}$/.test(digits.slice(2))) {
    return `+91 ${digits.slice(2, 7)} ${digits.slice(7)}`;
  }
  if (digits.length === 10 && /^[6-9]\d{9}$/.test(digits)) {
    return `+91 ${digits.slice(0, 5)} ${digits.slice(5)}`;
  }
  return digits ? `+${digits}` : s;
};

/**
 * Returns E.164 string with leading "+" (e.g. for Razorpay prefill.contact).
 */
const toE164Plus = (raw) => {
  const d = toWhatsAppDigits(raw);
  return d ? `+${d}` : '';
};

/**
 * Query variants so MongoDB matches either stored canonical mobile or + prefixed forms.
 */
const buildMobileLookupVariants = (canonicalMobile) => {
  const clean = String(canonicalMobile || '').trim();
  if (!clean) return [];
  const variants = new Set([clean]);
  if (/^[6-9]\d{9}$/.test(clean)) {
    variants.add(`+91${clean}`);
    variants.add(`91${clean}`);
  } else if (clean.startsWith('+')) {
    variants.add(clean.slice(1));
  }
  return Array.from(variants);
};

module.exports = {
  isIndiaCountry,
  normalizeCustomerMobile,
  isValidCanonicalMobile,
  toWhatsAppDigits,
  formatDisplayPhone,
  toE164Plus,
  buildMobileLookupVariants,
};
