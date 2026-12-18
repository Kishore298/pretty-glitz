const fsp = require('fs/promises');
const http = require('http');
const https = require('https');
const path = require('path');
const jwt = require('jsonwebtoken');
const mongoose = require('mongoose');
const Product = require('../models/Product');
const Subcategory = require('../models/Subcategory');
const { escapeRegex } = require('../middleware/securityMiddleware');
const { getAllowedCategorySet, isProductInAllowedCategory } = require('../utils/categoryHelper');
const { getUploadsRoot, getMediaBaseUrl } = require('../utils/mediaStorage');
const {
  slugify,
  stripTrailingPunctuation,
  getCanonicalProductSlug,
  getCanonicalFrontendOrigin,
} = require('../utils/slugHelper');

let cachedSharp = undefined;
const getSharp = () => {
  if (cachedSharp !== undefined) return cachedSharp;
  try {
    cachedSharp = require('sharp');
  } catch {
    cachedSharp = null;
  }
  return cachedSharp;
};

const isAdminRequest = (req) => {
  try {
    const auth = req?.headers?.authorization || '';
    if (!auth.startsWith('Bearer ')) return false;
    const token = auth.split(' ')[1];
    if (!token || !process.env.JWT_SECRET) return false;
    const decoded = jwt.verify(token, process.env.JWT_SECRET);
    return decoded?.role === 'admin';
  } catch {
    return false;
  }
};

const isSizeRowAvailable = (s) =>
  Boolean(s) && s.inStock !== false && (typeof s.stockCount !== 'number' || s.stockCount > 0);

/**
 * Evaluates whether a product is effectively available/in-stock across variants or simple stock.
 */
const isProductAvailableForStorefront = (product) => {
  if (!product || product.isActive === false) return false;
  const hasColors = Array.isArray(product.colorVariants) && product.colorVariants.length > 0;
  const hasTopSizes = Array.isArray(product.sizes) && product.sizes.length > 0;

  if (hasColors) {
    return product.colorVariants.some((cVar) => {
      if (!cVar) return false;
      if (Array.isArray(cVar.sizes) && cVar.sizes.length > 0) {
        return cVar.sizes.some(isSizeRowAvailable);
      }
      if (cVar.inStock === false) return false;
      if (typeof cVar.stockCount === 'number' && cVar.stockCount <= 0) return false;
      return true;
    });
  }

  if (hasTopSizes) {
    return product.sizes.some(isSizeRowAvailable);
  }

  if (product.inStock === false) return false;
  if (typeof product.inStockCount === 'number' && product.inStockCount <= 0) return false;
  return true;
};

/**
 * Places all in-stock products before out-of-stock products while preserving
 * the exact display order within each group.
 */
const partitionInStockFirst = (products = []) => {
  const inStockList = [];
  const outOfStockList = [];
  (Array.isArray(products) ? products : []).forEach((prod) => {
    if (isProductAvailableForStorefront(prod)) {
      inStockList.push(prod);
    } else {
      outOfStockList.push(prod);
    }
  });
  return [...inStockList, ...outOfStockList];
};

const isDesignerGlassBanglesCategory = (cat) => /^(designer\s+)?glass\s+bangles$/i.test(String(cat || '').trim());
const isJumkhasCategory = (cat) => /jh?umkh?as?/i.test(String(cat || '').trim());
const isArtificialFlowersCategory = (cat) => /^artificial\s+flowers$/i.test(String(cat || '').trim());
const isKidsCollectionCategory = (cat) => /kids/i.test(String(cat || '').trim());
const isFlowerSizeSubcategoryName = (subName) => /^(strings?|center\s*clip\s*strings?)$/i.test(String(subName || '').trim());
const requiresSubcategoryForCategory = (cat) =>
  isDesignerGlassBanglesCategory(cat) || isArtificialFlowersCategory(cat);

const validateSubcategoryId = async (category, subcategoryId) => {
  if (!requiresSubcategoryForCategory(category)) return { valid: true, value: undefined, subName: '' };
  const raw = subcategoryId ? String(subcategoryId).trim() : '';
  if (!raw) {
    return {
      valid: false,
      message: `Subcategory is mandatory for ${isDesignerGlassBanglesCategory(category) ? 'Designer Glass Bangles' : 'Artificial Flowers'}.`,
    };
  }
  if (!mongoose.Types.ObjectId.isValid(raw)) {
    return { valid: false, message: 'Invalid subcategory selected.' };
  }
  const subDoc = await Subcategory.findById(raw).select('name').lean();
  if (!subDoc) {
    return { valid: false, message: 'Selected subcategory does not exist.' };
  }
  return { valid: true, value: raw, subName: subDoc.name || '' };
};

const sanitizeSizes = (sizes) => {
  if (!Array.isArray(sizes)) return [];
  return sizes.map((s, idx) => {
    const rawPrice = s && s.price !== undefined && s.price !== null && s.price !== '' ? Number(s.price) : undefined;
    const rawOriginalPrice = s && s.originalPrice !== undefined && s.originalPrice !== null && s.originalPrice !== '' ? Number(s.originalPrice) : undefined;
    return {
      ...(s && s._id && mongoose.Types.ObjectId.isValid(s._id) ? { _id: s._id } : {}),
      size: typeof s === 'string' ? s.trim() : ((s && s.size) || '').trim(),
      order: (s && s.order !== undefined) ? s.order : idx,
      inStock: (s && s.inStock !== undefined) ? Boolean(s.inStock) : true,
      stockCount: Math.max(0, parseInt(s && s.stockCount, 10) || 0),
      ...(Number.isFinite(rawPrice) && rawPrice > 0 ? { price: rawPrice } : {}),
      ...(Number.isFinite(rawOriginalPrice) && rawOriginalPrice > 0 ? { originalPrice: rawOriginalPrice } : {}),
    };
  }).filter((s) => s.size);
};

const deriveBasePricingFromSizes = (productSizes = [], fallbackPrice, fallbackOriginalPrice) => {
  const priced = (Array.isArray(productSizes) ? productSizes : []).filter(
    (s) => typeof s.price === 'number' && Number.isFinite(s.price) && s.price > 0
  );
  if (priced.length === 0) {
    return { price: fallbackPrice, originalPrice: fallbackOriginalPrice };
  }
  const inStockPriced = priced.filter(isSizeRowAvailable);
  const pool = inStockPriced.length > 0 ? inStockPriced : priced;
  const lowest = pool.reduce((min, cur) => (cur.price < min.price ? cur : min), pool[0]);
  return {
    price: lowest.price,
    originalPrice:
      typeof lowest.originalPrice === 'number' && lowest.originalPrice > lowest.price
        ? lowest.originalPrice
        : fallbackOriginalPrice,
  };
};

const sanitizeColorVariants = (variants, { allowSizes = true } = {}) => {
  if (!Array.isArray(variants)) return [];
  return variants.map((v) => {
    const sanitizedSizes = allowSizes && Array.isArray(v.sizes)
      ? v.sizes.map((s) => ({
        ...(s._id && mongoose.Types.ObjectId.isValid(s._id) ? { _id: s._id } : {}),
        size: (s.size || '').trim(),
        inStock: Boolean(s.inStock),
        stockCount: Math.max(0, parseInt(s.stockCount, 10) || 0),
        price: s.price !== undefined && s.price !== '' ? Number(s.price) : undefined,
        originalPrice: s.originalPrice !== undefined && s.originalPrice !== '' ? Number(s.originalPrice) : undefined,
      }))
      : [];

    const hasNumericColorStock =
      !allowSizes &&
      v.stockCount !== undefined &&
      v.stockCount !== null &&
      v.stockCount !== '' &&
      !Number.isNaN(Number(v.stockCount));
    const colorStockCount = hasNumericColorStock ? Math.max(0, parseInt(v.stockCount, 10) || 0) : null;

    let computedInStock = Boolean(v.inStock);
    if (allowSizes && sanitizedSizes.length > 0) {
      computedInStock = sanitizedSizes.some((s) => s.inStock && (typeof s.stockCount !== 'number' || s.stockCount > 0));
    } else if (hasNumericColorStock) {
      computedInStock = colorStockCount > 0;
    }

    return {
      ...(v._id && mongoose.Types.ObjectId.isValid(v._id) ? { _id: v._id } : {}),
      colorName: (v.colorName || '').trim(),
      colorCode: (v.colorCode || '').trim(),
      images: Array.isArray(v.images) ? v.images : [],
      stockCount: colorStockCount,
      inStock: computedInStock,
      isDefault: Boolean(v.isDefault),
      sizes: sanitizedSizes,
    };
  });
};

const createProduct = async (req, res) => {
  try {
    const {
      name,
      description,
      price,
      originalPrice,
      category,
      subcategoryId,
      giftBoxDetails,
      inStock,
      images,
      sizes,
      pieceCounts,
      colorVariants,
      isBestseller,
      isOffer,
      isActive,
      packagingType,
      packagingQuantity,
      inStockCount,
      lowStockThreshold,
    } = req.body;

    const trimmedCat = (category || '').trim();
    const isDesignerGlassBangles = isDesignerGlassBanglesCategory(trimmedCat);
    const isJumkhas = isJumkhasCategory(trimmedCat);
    const isOtherBangles = !isDesignerGlassBangles && trimmedCat.toLowerCase().includes('bangle');
    const isKidsCollection = isKidsCollectionCategory(trimmedCat);
    const isArtificialFlowers = isArtificialFlowersCategory(trimmedCat);

    const subCheck = await validateSubcategoryId(trimmedCat, subcategoryId);
    if (!subCheck.valid) {
      return res.status(400).json({ message: subCheck.message });
    }

    const isFlowerSizeSubcategory = isArtificialFlowers && isFlowerSizeSubcategoryName(subCheck.subName);

    let productSizes = [];
    let productVariants = [];
    let finalSubcategoryId = subCheck.value;
    let resolvedInStock = inStock !== undefined ? inStock : true;

    if (isDesignerGlassBangles) {
      productVariants = sanitizeColorVariants(colorVariants, { allowSizes: true });
      productSizes = [];
    } else if (isJumkhas) {
      productVariants = sanitizeColorVariants(colorVariants, { allowSizes: false });
      productSizes = [];
      if (productVariants.length > 0) {
        resolvedInStock = productVariants.some((c) => c.inStock);
      }
    } else if (isOtherBangles || isKidsCollection) {
      productVariants = [];
      productSizes = sanitizeSizes(sizes);
      finalSubcategoryId = undefined;
    } else if (isFlowerSizeSubcategory) {
      productVariants = [];
      productSizes = sanitizeSizes(sizes);
    } else {
      productVariants = [];
      productSizes = [];
    }

    const productPieceCounts = (isDesignerGlassBangles || isOtherBangles) ? (pieceCounts || []) : [];

    const derivedPricing = isFlowerSizeSubcategory
      ? deriveBasePricingFromSizes(productSizes, price, originalPrice)
      : { price, originalPrice };

    const product = new Product({
      name,
      description,
      price: derivedPricing.price,
      originalPrice: derivedPricing.originalPrice,
      category: isDesignerGlassBangles ? 'Designer Glass Bangles' : trimmedCat,
      subcategoryId: finalSubcategoryId,
      giftBoxDetails,
      inStock: resolvedInStock,
      images: Array.isArray(images) ? images : [],
      colorVariants: productVariants,
      sizes: productSizes,
      pieceCounts: productPieceCounts,
      isBestseller: isBestseller || false,
      isOffer: isOffer || false,
      isActive: isActive !== undefined ? isActive : true,
      packagingType: packagingType ? packagingType.trim() : '',
      packagingQuantity: packagingQuantity !== undefined && packagingQuantity !== null && packagingQuantity !== '' ? Number(packagingQuantity) : 1,
      inStockCount: inStockCount !== undefined && inStockCount !== null && inStockCount !== '' ? Number(inStockCount) : null,
      lowStockThreshold: lowStockThreshold !== undefined && lowStockThreshold !== null && lowStockThreshold !== '' ? Number(lowStockThreshold) : null,
    });

    const savedProduct = await product.save();
    res.status(201).json(savedProduct);
  } catch (error) {
    console.error('[productController] createProduct error:', error);
    res.status(500).json({ message: 'Server error' });
  }
};

const getProducts = async (req, res) => {
  try {
    const query = {};

    if (req.query.subcategoryId) {
      query.subcategoryId = req.query.subcategoryId;
    }

    if (req.query.category) {
      const catName = req.query.category.trim();
      const isDesignerGlassBangles = /^(designer\s+)?glass\s+bangles$|^bangles$/i.test(catName);

      if (isDesignerGlassBangles) {
        // Rollup query: fetch subcategories under Designer Glass Bangles
        const subcategoryDocs = await Subcategory.find({
          category: new RegExp('^(designer\\s+)?glass\\s+bangles$|^bangles$', 'i'),
        }).select('_id');
        const subIds = subcategoryDocs.map((s) => s._id);

        const categoryConditions = [
          { category: new RegExp('^(designer\\s+)?glass\\s+bangles$|^bangles$', 'i') },
        ];
        if (subIds.length > 0) {
          categoryConditions.push({ subcategoryId: { $in: subIds } });
        }

        if (query.subcategoryId) {
          query.$and = [{ $or: categoryConditions }, { subcategoryId: query.subcategoryId }];
          delete query.subcategoryId;
        } else {
          query.$or = categoryConditions;
        }
      } else {
        query.category = new RegExp(`^${escapeRegex(catName)}$`, 'i');
      }
    }

    const adminCaller = isAdminRequest(req);
    if (req.query.isBestseller === 'true') query.isBestseller = true;
    if (req.query.isOffer === 'true') query.isOffer = true;
    // Public storefront callers never receive inactive (isActive: false) products;
    // Admins see all items unless activeOnly=true is explicitly requested.
    if (!adminCaller || req.query.activeOnly === 'true') {
      query.isActive = { $ne: false };
    }

    const includeOrphaned = adminCaller && req.query.includeOrphaned === 'true';
    const [products, allowedCategories] = await Promise.all([
      Product.find(query)
        .populate('subcategoryId', 'name')
        .sort({ order: 1, createdAt: -1 }),
      includeOrphaned ? Promise.resolve(null) : getAllowedCategorySet(),
    ]);

    const visibleProducts = includeOrphaned
      ? products
      : products.filter((p) => isProductInAllowedCategory(p, allowedCategories));
    res.json(adminCaller ? visibleProducts : visibleProducts.filter(isProductAvailableForStorefront));
  } catch (error) {
    console.error('[productController] getProducts error:', error);
    res.status(500).json({ message: 'Server error' });
  }
};

/**
 * Shared product resolver: supports ObjectId, exact slug, punctuation-tolerant slug
 * (e.g. 'raindrops-24-combo' -> 'raindrops 2.4 combo', trailing dots 'kanmani-bangles.'),
 * exact case-insensitive name, and partial fallback.
 */
const resolveProductByIdentifier = async (rawId, { includeOrphaned = false, includeInactive = false } = {}) => {
  if (!rawId) return null;
  let decodedRaw = '';
  try {
    decodedRaw = decodeURIComponent(String(rawId));
  } catch {
    decodedRaw = String(rawId);
  }
  const cleanedId = stripTrailingPunctuation(decodedRaw);
  if (!cleanedId) return null;

  const allowedCategories = includeOrphaned ? null : await getAllowedCategorySet();
  const isVisible = (doc) =>
    Boolean(
      doc &&
      (includeOrphaned || isProductInAllowedCategory(doc, allowedCategories)) &&
      (includeInactive || doc.isActive !== false)
    );
  const findPreferred = async (filter) => {
    const candidates = await Product.find(filter).populate('subcategoryId', 'name');
    const visible = candidates.filter(isVisible);
    const activeMatch = visible.find((p) => p.isActive !== false);
    return activeMatch || visible[0] || null;
  };

  // 1. Direct 24-hex ObjectId
  if (/^[0-9a-fA-F]{24}$/.test(cleanedId)) {
    const candidate = await Product.findById(cleanedId).populate('subcategoryId', 'name');
    if (isVisible(candidate)) return candidate;
  }

  // 2. Priority 1: Exact slug match
  const slugQuery = cleanedId.toLowerCase();
  let product = await findPreferred({ slug: slugQuery });
  if (product) return product;

  // 3. Priority 2: Exact name / word-boundary slug match
  const normalizedQuery = cleanedId.replace(/-/g, ' ');
  const escapedQuery = normalizedQuery.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
  const escapedRaw = cleanedId.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
  const words = cleanedId.split(/[-_\s]+/).filter(Boolean);
  const flexiblePattern = words.length > 0
    ? '^[^a-zA-Z0-9]*' + words.map((w) => w.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')).join('[^a-zA-Z0-9]+') + '[^a-zA-Z0-9]*$'
    : `^${escapedRaw}$`;

  product = await findPreferred({
    $or: [
      { name: { $regex: new RegExp(`^${escapedRaw}$`, 'i') } },
      { name: { $regex: new RegExp(`^${escapedQuery}$`, 'i') } },
      { name: { $regex: new RegExp(flexiblePattern, 'i') } },
    ],
  });
  if (product) return product;

  // 4. Priority 3: Normalized slug parity with frontend slugify() (handles decimals/dots like '2.4' -> '24')
  const targetNormalizedSlug = slugify(cleanedId);
  if (targetNormalizedSlug) {
    const catalogSlim = await Product.find({})
      .select('name slug category isActive order')
      .sort({ isActive: -1, order: 1, createdAt: -1 })
      .lean();
    const visibleSlim = catalogSlim.filter(isVisible);
    const activeMatched = visibleSlim.find(
      (p) => (p.isActive !== false) && (slugify(p.slug) === targetNormalizedSlug || slugify(p.name) === targetNormalizedSlug)
    );
    const anyMatched = activeMatched || visibleSlim.find(
      (p) => slugify(p.slug) === targetNormalizedSlug || slugify(p.name) === targetNormalizedSlug
    );
    if (anyMatched?._id) {
      product = await Product.findById(anyMatched._id).populate('subcategoryId', 'name');
      if (product) return product;
    }
  }

  // 5. Priority 4: Partial substring fallback
  if (escapedQuery) {
    product = await findPreferred({
      name: { $regex: new RegExp(escapedQuery, 'i') },
    });
  }
  return product || null;
};

const getProductById = async (req, res) => {
  try {
    const { id } = req.params;
    if (!id) return res.status(400).json({ message: 'Product identifier is required' });

    const adminCaller = isAdminRequest(req);
    const product = await resolveProductByIdentifier(id, {
      includeOrphaned: adminCaller && req.query.includeOrphaned === 'true',
      includeInactive: adminCaller,
    });

    if (!product) return res.status(404).json({ message: 'Product not found' });
    res.json(product);
  } catch (error) {
    console.error('[productController] getProductById error:', error);
    res.status(500).json({ message: 'Server error' });
  }
};

const updateProduct = async (req, res) => {
  try {
    const {
      name,
      description,
      price,
      originalPrice,
      category,
      subcategoryId,
      giftBoxDetails,
      inStock,
      images,
      sizes,
      pieceCounts,
      colorVariants,
      isBestseller,
      isOffer,
      isActive,
      packagingType,
      packagingQuantity,
      inStockCount,
      lowStockThreshold,
    } = req.body;

    const product = await Product.findById(req.params.id);
    if (!product) return res.status(404).json({ message: 'Product not found' });

    product.name = name !== undefined ? name : product.name;
    product.description = description !== undefined ? description : product.description;
    product.price = price !== undefined ? price : product.price;
    product.originalPrice = originalPrice !== undefined ? originalPrice : product.originalPrice;

    const newCategory = category !== undefined ? category.trim() : product.category;
    const isDesignerGlassBangles = isDesignerGlassBanglesCategory(newCategory);
    const isJumkhas = isJumkhasCategory(newCategory);
    const isOtherBangles = !isDesignerGlassBangles && newCategory.toLowerCase().includes('bangle');
    const isKidsCollection = isKidsCollectionCategory(newCategory);
    const isArtificialFlowers = isArtificialFlowersCategory(newCategory);

    const candidateSubId = subcategoryId !== undefined ? subcategoryId : product.subcategoryId;
    const subCheck = await validateSubcategoryId(newCategory, candidateSubId);
    if (!subCheck.valid) {
      return res.status(400).json({ message: subCheck.message });
    }
    const isFlowerSizeSubcategory = isArtificialFlowers && isFlowerSizeSubcategoryName(subCheck.subName);

    product.category = isDesignerGlassBangles ? 'Designer Glass Bangles' : newCategory;
    product.giftBoxDetails = giftBoxDetails !== undefined ? giftBoxDetails : product.giftBoxDetails;
    product.inStock = inStock !== undefined ? inStock : product.inStock;
    product.images = images !== undefined ? images : product.images;
    product.isBestseller = isBestseller !== undefined ? isBestseller : product.isBestseller;
    product.isOffer = isOffer !== undefined ? isOffer : product.isOffer;
    product.isActive = isActive !== undefined ? isActive : product.isActive;
    if (packagingType !== undefined) {
      product.packagingType = packagingType ? packagingType.trim() : '';
    }
    if (packagingQuantity !== undefined) {
      product.packagingQuantity = packagingQuantity !== null && packagingQuantity !== '' ? Number(packagingQuantity) : 1;
    }
    if (inStockCount !== undefined) {
      product.inStockCount = inStockCount !== null && inStockCount !== '' ? Number(inStockCount) : null;
    }
    if (lowStockThreshold !== undefined) {
      product.lowStockThreshold = lowStockThreshold !== null && lowStockThreshold !== '' ? Number(lowStockThreshold) : null;
    }

    // Three-Tier Category & Inventory Logic
    if (isDesignerGlassBangles) {
      if (colorVariants !== undefined) {
        product.colorVariants = sanitizeColorVariants(colorVariants, { allowSizes: true });
      }
      product.sizes = [];
      product.subcategoryId = subCheck.value;
      product.pieceCounts = pieceCounts !== undefined ? pieceCounts : product.pieceCounts;
    } else if (isJumkhas) {
      if (colorVariants !== undefined) {
        product.colorVariants = sanitizeColorVariants(colorVariants, { allowSizes: false });
      }
      product.sizes = [];
      product.pieceCounts = [];
      product.subcategoryId = undefined;
      if (Array.isArray(product.colorVariants) && product.colorVariants.length > 0) {
        product.inStock = product.colorVariants.some((c) => c.inStock);
      }
    } else if (isOtherBangles || isKidsCollection) {
      product.colorVariants = [];
      if (sizes !== undefined) {
        product.sizes = sanitizeSizes(sizes);
      }
      product.subcategoryId = undefined; // strictly no subcategories for other bangles & kids collections
      product.pieceCounts = isOtherBangles
        ? (pieceCounts !== undefined ? pieceCounts : product.pieceCounts)
        : [];
    } else if (isFlowerSizeSubcategory) {
      product.colorVariants = [];
      if (sizes !== undefined) {
        product.sizes = sanitizeSizes(sizes);
      }
      const derivedPricing = deriveBasePricingFromSizes(product.sizes, product.price, product.originalPrice);
      product.price = derivedPricing.price;
      product.originalPrice = derivedPricing.originalPrice;
      product.pieceCounts = [];
      product.subcategoryId = subCheck.value;
    } else {
      product.colorVariants = [];
      product.sizes = [];
      product.pieceCounts = [];
      if (isArtificialFlowers) {
        product.subcategoryId = subCheck.value;
      } else {
        product.subcategoryId = undefined;
      }
    }

    const updatedProduct = await product.save();
    res.json(updatedProduct);
  } catch (error) {
    console.error('[productController] updateProduct error:', error);
    res.status(500).json({ message: 'Server error' });
  }
};

const deleteProduct = async (req, res) => {
  try {
    await Product.findByIdAndDelete(req.params.id);
    res.json({ message: 'Product deleted' });
  } catch (error) {
    console.error('[productController] deleteProduct error:', error);
    res.status(500).json({ message: 'Server error' });
  }
};

const reorderProducts = async (req, res) => {
  try {
    const { items } = req.body;
    if (!Array.isArray(items)) {
      return res.status(400).json({ message: 'Invalid payload: items must be an array' });
    }
    const updatePromises = items.map((item, index) =>
      Product.findByIdAndUpdate(item.id, { order: index }, { returnDocument: 'after' })
    );
    await Promise.all(updatePromises);
    res.json({ message: 'Products reordered successfully' });
  } catch (error) {
    console.error('[productController] reorderProducts error:', error);
    res.status(500).json({ message: 'Server error' });
  }
};

const escapeHtml = (value = '') =>
  String(value || '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');

const toTitleCase = (str = '') =>
  String(str || '').replace(/\b\w+/g, (word) => word.charAt(0).toUpperCase() + word.slice(1).toLowerCase());

const pickProductPrimaryImage = (product) => {
  if (!product) return '';
  const variants = Array.isArray(product.colorVariants) ? product.colorVariants : [];
  const preferredVariant =
    variants.find((v) => v.isDefault && v.inStock !== false && v.images?.[0]?.url) ||
    variants.find((v) => v.isDefault && v.images?.[0]?.url) ||
    variants.find((v) => v.inStock !== false && v.images?.[0]?.url) ||
    variants.find((v) => v.images?.[0]?.url);

  if (preferredVariant?.images?.[0]?.url) {
    return preferredVariant.images[0].url;
  }
  const firstImg = Array.isArray(product.images) ? product.images[0] : null;
  if (!firstImg) return '';
  return typeof firstImg === 'string' ? firstImg : (firstImg.url || '');
};

const extractLocalUploadPath = (rawUrl = '') => {
  const val = String(rawUrl || '').trim();
  if (!val) return null;
  let pathname = '';
  if (val.startsWith('/uploads/')) {
    pathname = val;
  } else {
    try {
      const parsed = new URL(val);
      if (parsed.pathname && parsed.pathname.startsWith('/uploads/')) {
        pathname = parsed.pathname;
      }
    } catch {
      return null;
    }
  }
  if (!pathname) return null;
  const rel = pathname.replace(/^\/uploads\//i, '').split(/[?#]/)[0];
  const uploadsRoot = path.resolve(getUploadsRoot());
  const candidate = path.resolve(uploadsRoot, rel);
  if (!candidate.startsWith(uploadsRoot + path.sep) && candidate !== uploadsRoot) {
    return null;
  }
  return candidate;
};

const ALLOWED_OG_IMAGE_HOSTS = new Set([
  'api.prettyglitz.in',
  'prettyglitz.in',
  'www.prettyglitz.in',
  'res.cloudinary.com',
]);

const fetchTrustedImageBuffer = (urlString, depth = 0) =>
  new Promise((resolve, reject) => {
    if (depth > 2) return reject(new Error('Too many redirects'));
    let parsed;
    try {
      parsed = new URL(urlString);
    } catch {
      return reject(new Error('Invalid image URL'));
    }
    if (!['http:', 'https:'].includes(parsed.protocol)) {
      return reject(new Error('Unsupported URL protocol'));
    }
    const configuredMedia = (process.env.MEDIA_BASE_URL || '').trim();
    let configuredHost = '';
    try {
      if (configuredMedia) configuredHost = new URL(configuredMedia).hostname.toLowerCase();
    } catch {}
    const hostLower = parsed.hostname.toLowerCase();
    const isAllowed =
      ALLOWED_OG_IMAGE_HOSTS.has(hostLower) ||
      (configuredHost && hostLower === configuredHost) ||
      (process.env.NODE_ENV !== 'production' && (hostLower === 'localhost' || hostLower === '127.0.0.1'));
    if (!isAllowed) {
      return reject(new Error('Untrusted image host'));
    }

    const client = parsed.protocol === 'https:' ? https : http;
    const req = client.get(
      parsed.toString(),
      { timeout: 6000, headers: { 'User-Agent': 'PrettyGlitz-OG-Renderer/1.0' } },
      (res) => {
        if ([301, 302, 307, 308].includes(res.statusCode) && res.headers.location) {
          res.resume();
          const nextUrl = new URL(res.headers.location, parsed).toString();
          return fetchTrustedImageBuffer(nextUrl, depth + 1).then(resolve).catch(reject);
        }
        if (res.statusCode !== 200) {
          res.resume();
          return reject(new Error(`Upstream image status ${res.statusCode}`));
        }
        const chunks = [];
        let totalBytes = 0;
        const MAX_BYTES = 10 * 1024 * 1024;
        res.on('data', (chunk) => {
          totalBytes += chunk.length;
          if (totalBytes > MAX_BYTES) {
            req.destroy();
            reject(new Error('Image exceeds size cap'));
            return;
          }
          chunks.push(chunk);
        });
        res.on('end', () => resolve(Buffer.concat(chunks)));
        res.on('error', reject);
      }
    );
    req.on('timeout', () => {
      req.destroy(new Error('Image fetch timeout'));
    });
    req.on('error', reject);
  });

const buildOgHtml = ({
  title,
  description,
  canonicalUrl,
  imageUrl,
  imageType = 'image/jpeg',
  price,
  isProduct = true,
}) => `<!DOCTYPE html>
<html lang="en">
<head>
  <meta charset="utf-8" />
  <title>${escapeHtml(title)}</title>
  <meta name="description" content="${escapeHtml(description)}" />
  <link rel="canonical" href="${escapeHtml(canonicalUrl)}" />
  <meta property="og:site_name" content="PrettyGlitz" />
  <meta property="og:type" content="${isProduct ? 'product' : 'website'}" />
  <meta property="og:title" content="${escapeHtml(title)}" />
  <meta property="og:description" content="${escapeHtml(description)}" />
  <meta property="og:url" content="${escapeHtml(canonicalUrl)}" />
  <meta property="og:image" content="${escapeHtml(imageUrl)}" />
  <meta property="og:image:secure_url" content="${escapeHtml(imageUrl)}" />
  <meta property="og:image:type" content="${escapeHtml(imageType)}" />
  <meta property="og:image:width" content="800" />
  <meta property="og:image:height" content="800" />
  <meta property="og:image:alt" content="${escapeHtml(title)}" />
  ${isProduct && typeof price === 'number' ? `<meta property="product:price:amount" content="${escapeHtml(price)}" />
  <meta property="product:price:currency" content="INR" />` : ''}
  <meta name="twitter:card" content="summary_large_image" />
  <meta name="twitter:title" content="${escapeHtml(title)}" />
  <meta name="twitter:description" content="${escapeHtml(description)}" />
  <meta name="twitter:image" content="${escapeHtml(imageUrl)}" />
</head>
<body>
  <p>Redirecting to <a href="${escapeHtml(canonicalUrl)}">${escapeHtml(title)}</a>...</p>
  <script>if (typeof window !== 'undefined' && window.location) { window.location.replace(${JSON.stringify(canonicalUrl)}); }</script>
</body>
</html>`;

/**
 * GET /api/products/og/:id
 * Serves crawler-friendly Open Graph metadata with canonical non-www URL and JPEG product preview.
 */
const getProductOgHtml = async (req, res) => {
  const frontendOrigin = getCanonicalFrontendOrigin();
  const apiBase = getMediaBaseUrl(req);
  try {
    const product = await resolveProductByIdentifier(req.params.id, { includeOrphaned: false });
    if (!product) {
      const html = buildOgHtml({
        title: 'PrettyGlitz — Premium Bangles, Jewels & Accessories',
        description: 'Discover exquisite bangles, everlasting artificial flowers, and premium jumkhas at PrettyGlitz.',
        canonicalUrl: `${frontendOrigin}/`,
        imageUrl: `${frontendOrigin}/pretty-glitz-logo.png`,
        imageType: 'image/png',
        isProduct: false,
      });
      res.setHeader('Content-Type', 'text/html; charset=utf-8');
      res.setHeader('Cache-Control', 'public, max-age=120');
      return res.status(200).send(html);
    }

    const slug = getCanonicalProductSlug(product);
    const canonicalUrl = `${frontendOrigin}/product/${encodeURIComponent(slug)}`;
    const displayName = toTitleCase(product.name || 'PrettyGlitz Jewellery');
    const cleanDesc = String(product.description || '').replace(/\s+/g, ' ').trim();
    const snippet = cleanDesc ? `${cleanDesc.slice(0, 145)}${cleanDesc.length > 145 ? '...' : ''}` : 'Handcrafted jewellery from PrettyGlitz.';
    const description = `₹${Number(product.price || 0).toLocaleString('en-IN')} — ${snippet}`;
    const primaryImage = pickProductPrimaryImage(product);
    const imageUrl = primaryImage
      ? `${apiBase}/api/products/og-image/${encodeURIComponent(slug)}.jpg`
      : `${frontendOrigin}/pretty-glitz-logo.png`;

    const html = buildOgHtml({
      title: `${displayName} | PrettyGlitz`,
      description,
      canonicalUrl,
      imageUrl,
      imageType: primaryImage ? 'image/jpeg' : 'image/png',
      price: Number(product.price || 0),
      isProduct: true,
    });

    res.setHeader('Content-Type', 'text/html; charset=utf-8');
    res.setHeader('Cache-Control', 'public, max-age=300');
    return res.status(200).send(html);
  } catch (error) {
    console.error('[productController] getProductOgHtml error:', error);
    const fallbackHtml = buildOgHtml({
      title: 'PrettyGlitz — Premium Bangles, Jewels & Accessories',
      description: 'Discover exquisite bangles, everlasting artificial flowers, and premium jumkhas at PrettyGlitz.',
      canonicalUrl: `${frontendOrigin}/`,
      imageUrl: `${frontendOrigin}/pretty-glitz-logo.png`,
      imageType: 'image/png',
      isProduct: false,
    });
    res.setHeader('Content-Type', 'text/html; charset=utf-8');
    return res.status(200).send(fallbackHtml);
  }
};

/**
 * GET /api/products/og-image/:id
 * Renders product cover image as JPEG (<=800x800) so WhatsApp/Meta crawlers reliably show product previews.
 */
const getProductOgImage = async (req, res) => {
  try {
    const cleanId = String(req.params.id || '').replace(/\.(jpe?g|png|webp|avif)$/i, '');
    const product = await resolveProductByIdentifier(cleanId, { includeOrphaned: false });
    const rawImageUrl = pickProductPrimaryImage(product);

    if (!rawImageUrl) {
      return res.redirect(302, `${getCanonicalFrontendOrigin()}/pretty-glitz-logo.png`);
    }

    let sourceBuffer = null;
    const localPath = extractLocalUploadPath(rawImageUrl);
    if (localPath) {
      try {
        sourceBuffer = await fsp.readFile(localPath);
      } catch {
        sourceBuffer = null;
      }
    }

    if (!sourceBuffer) {
      const fetchUrl = rawImageUrl.startsWith('/')
        ? `${getMediaBaseUrl(req)}${rawImageUrl}`
        : rawImageUrl;
      sourceBuffer = await fetchTrustedImageBuffer(fetchUrl);
    }

    const sharpLib = getSharp();
    if (sharpLib) {
      const jpegBuffer = await sharpLib(sourceBuffer, { failOn: 'none' })
        .rotate()
        .flatten({ background: '#ffffff' })
        .resize({ width: 800, height: 800, fit: 'inside', withoutEnlargement: true })
        .jpeg({ quality: 88, mozjpeg: true })
        .toBuffer();

      res.setHeader('Content-Type', 'image/jpeg');
      res.setHeader('Cache-Control', 'public, max-age=86400');
      res.setHeader('Cross-Origin-Resource-Policy', 'cross-origin');
      return res.status(200).send(jpegBuffer);
    }

    // Fallback if sharp unavailable on host
    const isPng = sourceBuffer.length > 4 && sourceBuffer[0] === 0x89 && sourceBuffer[1] === 0x50;
    const isJpeg = sourceBuffer.length > 3 && sourceBuffer[0] === 0xff && sourceBuffer[1] === 0xd8;
    if (isJpeg || isPng) {
      res.setHeader('Content-Type', isPng ? 'image/png' : 'image/jpeg');
      res.setHeader('Cache-Control', 'public, max-age=86400');
      return res.status(200).send(sourceBuffer);
    }

    return res.redirect(302, `${getCanonicalFrontendOrigin()}/pretty-glitz-logo.png`);
  } catch (error) {
    console.error('[productController] getProductOgImage error:', error.message);
    return res.redirect(302, `${getCanonicalFrontendOrigin()}/pretty-glitz-logo.png`);
  }
};

module.exports = {
  createProduct,
  getProducts,
  getProductById,
  getProductOgHtml,
  getProductOgImage,
  updateProduct,
  deleteProduct,
  reorderProducts,
  updateProductOrders: reorderProducts,
  resolveProductByIdentifier,
  sanitizeColorVariants,
  buildOgHtml,
  isProductAvailableForStorefront,
  partitionInStockFirst,
};