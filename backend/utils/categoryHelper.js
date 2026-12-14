const Category = require('../models/Category');
const { escapeRegex } = require('../middleware/securityMiddleware');

/**
 * Matches Designer Glass Bangles and legacy route aliases.
 */
const isDesignerGlassBanglesName = (catName) =>
  /^(designer\s+)?glass\s+bangles$|^bangles$/i.test(String(catName || '').trim());

/**
 * Builds a case-insensitive exact-match RegExp for a category name
 * (including legacy aliases for Designer Glass Bangles).
 */
const buildCategoryMatchRegex = (categoryName) => {
  const trimmed = String(categoryName || '').trim();
  if (!trimmed) return null;
  if (isDesignerGlassBanglesName(trimmed)) {
    return new RegExp('^(designer\\s+)?glass\\s+bangles$|^bangles$', 'i');
  }
  return new RegExp(`^${escapeRegex(trimmed)}$`, 'i');
};

/**
 * Returns a lowercase Set of all currently active/existing Category names
 * so queries never surface orphaned products from deleted categories.
 */
const getAllowedCategorySet = async () => {
  const categories = await Category.find().select('name').lean();
  const allowed = new Set(
    categories.map((c) => String(c.name || '').trim().toLowerCase()).filter(Boolean)
  );
  if (allowed.has('designer glass bangles') || allowed.has('glass bangles')) {
    allowed.add('designer glass bangles');
    allowed.add('glass bangles');
    allowed.add('bangles');
  }
  return allowed;
};

/**
 * Checks whether a product belongs to a currently existing Category.
 */
const isProductInAllowedCategory = (product, allowedSet) => {
  if (!product || !(allowedSet instanceof Set)) return false;
  const catLower = String(product.category || '').trim().toLowerCase();
  return Boolean(catLower && allowedSet.has(catLower));
};

module.exports = {
  isDesignerGlassBanglesName,
  buildCategoryMatchRegex,
  getAllowedCategorySet,
  isProductInAllowedCategory,
};
