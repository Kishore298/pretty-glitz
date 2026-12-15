// Curated country dial codes: India first (home market), followed by the 25 supported international countries
export const COUNTRY_DIAL_CODES = [
  { iso: 'IN', name: 'India', code: '+91', aliases: ['Bharat'] },
  { iso: 'MY', name: 'Malaysia', code: '+60' },
  { iso: 'SG', name: 'Singapore', code: '+65' },
  { iso: 'LK', name: 'Sri Lanka', code: '+94' },
  { iso: 'CA', name: 'Canada', code: '+1' },
  { iso: 'GB', name: 'United Kingdom', code: '+44', aliases: ['UK', 'Great Britain'] },
  { iso: 'AU', name: 'Australia', code: '+61' },
  { iso: 'AE', name: 'UAE', code: '+971', aliases: ['United Arab Emirates'] },
  { iso: 'FR', name: 'France', code: '+33' },
  { iso: 'DE', name: 'Germany', code: '+49' },
  { iso: 'US', name: 'United States', code: '+1', aliases: ['USA', 'America'] },
  { iso: 'SA', name: 'Saudi Arabia', code: '+966', aliases: ['KSA'] },
  { iso: 'KW', name: 'Kuwait', code: '+965' },
  { iso: 'OM', name: 'Oman', code: '+968' },
  { iso: 'QA', name: 'Qatar', code: '+974' },
  { iso: 'BH', name: 'Bahrain', code: '+973' },
  { iso: 'IE', name: 'Ireland', code: '+353' },
  { iso: 'NL', name: 'Netherlands', code: '+31', aliases: ['Holland'] },
  { iso: 'CH', name: 'Switzerland', code: '+41' },
  { iso: 'NO', name: 'Norway', code: '+47' },
  { iso: 'SE', name: 'Sweden', code: '+46' },
  { iso: 'DK', name: 'Denmark', code: '+45' },
  { iso: 'NZ', name: 'New Zealand', code: '+64' },
  { iso: 'ZA', name: 'South Africa', code: '+27' },
  { iso: 'MU', name: 'Mauritius', code: '+230' },
  { iso: 'ID', name: 'Indonesia', code: '+62' },
];

export const isIndiaCountry = (country) => {
  const norm = String(country ?? 'India').trim().toLowerCase();
  return norm === '' || norm === 'india' || norm === 'in' || norm === 'bharat' || norm === 'republic of india';
};

export const normalizeDialCode = (dialCode) => {
  const digits = String(dialCode || '').replace(/\D/g, '').slice(0, 5);
  return digits ? `+${digits}` : '';
};

const KNOWN_DIAL_CODES_DESC = Array.from(
  new Set(COUNTRY_DIAL_CODES.map((c) => c.code.replace(/\D/g, '')).filter(Boolean))
).sort((a, b) => b.length - a.length);

const getDialCodeDigitsForCountry = (countryName) => {
  const norm = String(countryName || '').trim().toLowerCase();
  if (!norm) return '';
  if (norm === 'usa' || norm === 'us') return '1';
  if (norm === 'uk' || norm === 'gb') return '44';
  if (norm === 'uae') return '971';
  const match = COUNTRY_DIAL_CODES.find(
    (c) =>
      c.name.toLowerCase() === norm ||
      c.iso.toLowerCase() === norm ||
      (Array.isArray(c.aliases) && c.aliases.some((a) => a.toLowerCase() === norm))
  );
  return match ? match.code.replace(/\D/g, '') : '';
};

const cleanExplicitIntlDigits = (rawDigits) => {
  const digits = String(rawDigits || '').replace(/\D/g, '').replace(/^0+/, '');
  if (!digits) return '';

  if (digits.startsWith('91')) {
    const after91 = digits.slice(2).replace(/^0+/, '');
    if (/^[6-9]\d{9}$/.test(after91)) {
      return after91;
    }
  }

  for (const cc of KNOWN_DIAL_CODES_DESC) {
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

export const buildPhoneForAuth = (nationalNumber, dialCode = '+91') => {
  const ccDigits = String(dialCode || '+91').replace(/\D/g, '');
  let numDigits = String(nationalNumber || '').replace(/\D/g, '');
  if (!ccDigits || !numDigits) return '';

  if (ccDigits === '91') {
    numDigits = numDigits.replace(/^0+/, '');
    if (numDigits.startsWith('91')) {
      const stripped = numDigits.slice(2).replace(/^0+/, '');
      if (/^[6-9]\d{9}$/.test(stripped)) numDigits = stripped;
    }
    return /^[6-9]\d{9}$/.test(numDigits) ? numDigits : '';
  }

  if (numDigits.startsWith(ccDigits) && numDigits.length - ccDigits.length >= 6) {
    numDigits = numDigits.slice(ccDigits.length);
  }
  numDigits = numDigits.replace(/^0+/, '');
  const full = `${ccDigits}${numDigits}`;
  return /^[1-9]\d{6,14}$/.test(full) ? `+${full}` : '';
};

export const validateCheckoutPhone = (raw, countryName = '') => {
  const compact = String(raw || '').trim().replace(/[\s\-().]/g, '');
  if (!compact) return { valid: false, formatted: '' };

  if (compact.startsWith('+')) {
    const res = cleanExplicitIntlDigits(compact.slice(1));
    return res ? { valid: true, formatted: res } : { valid: false, formatted: '' };
  }

  if (compact.startsWith('00')) {
    const after00 = compact.slice(2).replace(/\D/g, '');
    if (isIndiaCountry(countryName) && /^[6-9]\d{9}$/.test(after00)) {
      return { valid: true, formatted: after00 };
    }
    const res = cleanExplicitIntlDigits(after00);
    return res ? { valid: true, formatted: res } : { valid: false, formatted: '' };
  }

  const digits = compact.replace(/\D/g, '');
  const noZeros = digits.replace(/^0+/, '');
  if (!noZeros) return { valid: false, formatted: '' };

  const hintCc = !isIndiaCountry(countryName) ? getDialCodeDigitsForCountry(countryName) : '';
  if (hintCc) {
    if (digits.startsWith(hintCc)) {
      const stripped = digits.slice(hintCc.length).replace(/^0+/, '');
      const candidate = `${hintCc}${stripped}`;
      if (stripped.length >= 6 && /^[1-9]\d{6,14}$/.test(candidate)) {
        return { valid: true, formatted: `+${candidate}` };
      }
    }
    const candidate = `${hintCc}${noZeros}`;
    if (noZeros.length >= 6 && /^[1-9]\d{6,14}$/.test(candidate)) {
      return { valid: true, formatted: `+${candidate}` };
    }
  }

  if (noZeros.startsWith('91')) {
    const after91 = noZeros.slice(2).replace(/^0+/, '');
    if (/^[6-9]\d{9}$/.test(after91)) {
      return { valid: true, formatted: after91 };
    }
  }

  if (/^[6-9]\d{9}$/.test(noZeros)) {
    return { valid: true, formatted: noZeros };
  }

  if (/^[1-9]\d{7,14}$/.test(noZeros) && noZeros.length >= 10) {
    const res = cleanExplicitIntlDigits(noZeros);
    return res ? { valid: true, formatted: res } : { valid: false, formatted: '' };
  }

  return { valid: false, formatted: '' };
};

export const formatDisplayPhone = (raw) => {
  const s = String(raw || '').trim();
  if (!s) return '';
  if (/^[6-9]\d{9}$/.test(s)) return `+91 ${s}`;
  if (s.startsWith('+')) return s;
  const digits = s.replace(/\D/g, '');
  if (digits.length === 12 && digits.startsWith('91') && /^[6-9]\d{9}$/.test(digits.slice(2))) {
    return `+91 ${digits.slice(2)}`;
  }
  if (digits.length === 10 && /^[6-9]\d{9}$/.test(digits)) {
    return `+91 ${digits}`;
  }
  return digits ? `+${digits}` : s;
};

export const toE164Plus = (raw) => {
  const s = String(raw || '').trim();
  const digits = s.replace(/\D/g, '');
  if (!digits) return '';
  if (digits.length === 10 && /^[6-9]\d{9}$/.test(digits) && !s.startsWith('+')) {
    return `+91${digits}`;
  }
  return `+${digits}`;
};
