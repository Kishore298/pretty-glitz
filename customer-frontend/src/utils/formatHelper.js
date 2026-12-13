const WORD_START_RE = /(^|[\s(",-]|\/|\[|\()([a-z])/g;

/**
 * Formats a product title so that the first letter of every word is capitalized,
 * while preserving intentional uppercase tokens (e.g., "AD", "24K") and apostrophes.
 */
export const formatProductName = (name) => {
  if (typeof name !== 'string') return name || '';
  return name.trim().replace(WORD_START_RE, (_, prefix, ch) => `${prefix}${ch.toUpperCase()}`);
};

/**
 * Formats product packaging quantity and unit label (e.g., "1 Dozen", "2 Sets").
 */
export const formatPackagingLabel = (product) => {
  const qty = product?.packagingQuantity && Number(product.packagingQuantity) > 0
    ? Number(product.packagingQuantity)
    : 1;
  const unit = (product?.packagingType || '').trim();
  const lower = unit.toLowerCase();
  if (lower === 'set') return `${qty} ${qty > 1 ? 'Sets' : 'Set'}`;
  if (lower === 'dozen') return `${qty} Dozen`;
  if (lower === 'pieces' || lower === 'piece') return `${qty} ${qty === 1 ? 'Piece' : 'Pieces'}`;
  if (lower === 'pair' || lower === 'pairs') return `${qty} ${qty === 1 ? 'Pair' : 'Pairs'}`;
  if (lower === 'pack' || lower === 'packs') return `${qty} ${qty === 1 ? 'Pack' : 'Packs'}`;
  if (lower === 'box' || lower === 'boxes') return `${qty} ${qty === 1 ? 'Box' : 'Boxes'}`;
  return `${qty} ${unit}`;
};
