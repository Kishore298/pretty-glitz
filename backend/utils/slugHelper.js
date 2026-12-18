/**
 * Shared slug & canonical URL helpers for PrettyGlitz backend.
 * Mirrors customer-frontend/src/utils/urlHelper.js slugify logic exactly.
 */

const slugify = (text) => {
  if (!text) return '';
  return text
    .toString()
    .toLowerCase()
    .trim()
    .replace(/[^\w\s-]/g, '') // Remove non-word characters (except space & hyphen)
    .replace(/[\s_-]+/g, '-')  // Replace spaces and underscores with single hyphen
    .replace(/^-+|-+$/g, '');  // Trim leading/trailing hyphens
};

/**
 * Strips trailing copy-paste punctuation (e.g. '.', ',', '!', '?', ';', ':')
 * from route slugs / product identifiers.
 */
const stripTrailingPunctuation = (raw = '') =>
  String(raw || '').trim().replace(/[.,!?;:]+$/g, '').trim();

/**
 * Resolves the canonical product URL slug (matching frontend getProductUrl).
 */
const getCanonicalProductSlug = (product) => {
  if (!product) return '';
  if (product.slug && typeof product.slug === 'string' && product.slug.trim()) {
    return stripTrailingPunctuation(product.slug);
  }
  const name = product.name || product.title;
  if (name && typeof name === 'string') {
    const slug = slugify(name);
    if (slug) return slug;
  }
  return product._id ? String(product._id) : '';
};

/**
 * Normalizes a frontend origin so canonical links always use non-www prettyglitz.in.
 */
const stripWwwFromOrigin = (rawUrl, fallback = 'https://prettyglitz.in') => {
  const candidate = String(rawUrl || '').trim() || fallback;
  return candidate
    .replace(/^(https?:\/\/)www\./i, '$1')
    .replace(/\/+$/, '');
};

const getCanonicalFrontendOrigin = () =>
  stripWwwFromOrigin(
    process.env.CUSTOMER_APP_URL || process.env.FRONTEND_URL || 'https://prettyglitz.in'
  );

module.exports = {
  slugify,
  stripTrailingPunctuation,
  getCanonicalProductSlug,
  stripWwwFromOrigin,
  getCanonicalFrontendOrigin,
};
