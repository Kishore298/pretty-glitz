const WORD_START_RE = /(^|[\s(",-]|\/|\[|\()([a-z])/g;

/**
 * Formats a product title so that the first letter of every word is capitalized,
 * while preserving intentional uppercase tokens (e.g., "AD", "24K") and apostrophes.
 */
export const formatProductName = (name) => {
  if (typeof name !== 'string') return name || '';
  return name.trim().replace(WORD_START_RE, (_, prefix, ch) => `${prefix}${ch.toUpperCase()}`);
};
