const mongoose = require('mongoose');
const Product = require('../models/Product');
const Subcategory = require('../models/Subcategory');
const { escapeRegex } = require('../middleware/securityMiddleware');
const { getAllowedCategorySet, isProductInAllowedCategory } = require('../utils/categoryHelper');

const isDesignerGlassBanglesCategory = (cat) => /^(designer\s+)?glass\s+bangles$/i.test(String(cat || '').trim());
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
  return sizes.map((s, idx) => ({
    size: typeof s === 'string' ? s.trim() : ((s && s.size) || '').trim(),
    order: (s && s.order !== undefined) ? s.order : idx,
    inStock: (s && s.inStock !== undefined) ? Boolean(s.inStock) : true,
    stockCount: Math.max(0, parseInt(s && s.stockCount, 10) || 0),
  })).filter(s => s.size);
};

const sanitizeColorVariants = (variants) => {
  if (!Array.isArray(variants)) return [];
  return variants.map((v) => ({
    ...(v._id && mongoose.Types.ObjectId.isValid(v._id) ? { _id: v._id } : {}),
    colorName: (v.colorName || '').trim(),
    colorCode: (v.colorCode || '').trim(),
    images: Array.isArray(v.images) ? v.images : [],
    inStock: Boolean(v.inStock),
    isDefault: Boolean(v.isDefault),
    sizes: Array.isArray(v.sizes)
      ? v.sizes.map((s) => ({
        ...(s._id && mongoose.Types.ObjectId.isValid(s._id) ? { _id: s._id } : {}),
        size: (s.size || '').trim(),
        inStock: Boolean(s.inStock),
        stockCount: Math.max(0, parseInt(s.stockCount, 10) || 0),
        price: s.price !== undefined && s.price !== '' ? Number(s.price) : undefined,
        originalPrice: s.originalPrice !== undefined && s.originalPrice !== '' ? Number(s.originalPrice) : undefined,
      }))
      : [],
  }));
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

    if (isDesignerGlassBangles) {
      productVariants = sanitizeColorVariants(colorVariants);
      productSizes = [];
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

    const product = new Product({
      name,
      description,
      price,
      originalPrice,
      category: isDesignerGlassBangles ? 'Designer Glass Bangles' : trimmedCat,
      subcategoryId: finalSubcategoryId,
      giftBoxDetails,
      inStock: inStock !== undefined ? inStock : true,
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

    if (req.query.isBestseller === 'true') query.isBestseller = true;
    if (req.query.isOffer === 'true') query.isOffer = true;
    if (req.query.activeOnly === 'true') query.isActive = { $ne: false };

    const includeOrphaned = req.query.includeOrphaned === 'true';
    const [products, allowedCategories] = await Promise.all([
      Product.find(query)
        .populate('subcategoryId', 'name')
        .sort({ order: 1, createdAt: -1 }),
      includeOrphaned ? Promise.resolve(null) : getAllowedCategorySet(),
    ]);

    const visibleProducts = includeOrphaned
      ? products
      : products.filter((p) => isProductInAllowedCategory(p, allowedCategories));
    res.json(visibleProducts);
  } catch (error) {
    console.error('[productController] getProducts error:', error);
    res.status(500).json({ message: 'Server error' });
  }
};

const getProductById = async (req, res) => {
  try {
    const { id } = req.params;
    if (!id) return res.status(400).json({ message: 'Product identifier is required' });

    let product = null;
    const includeOrphaned = req.query.includeOrphaned === 'true';
    const allowedCategories = includeOrphaned ? null : await getAllowedCategorySet();

    // 1. If 24-character hexadecimal ObjectId, attempt direct findById
    if (/^[0-9a-fA-F]{24}$/.test(id)) {
      const candidate = await Product.findById(id).populate('subcategoryId', 'name');
      if (candidate && (includeOrphaned || isProductInAllowedCategory(candidate, allowedCategories))) {
        product = candidate;
      }
    }

    // 2. If not found or if id is a slug/name, resolve by slug or name in strict priority order
    if (!product) {
      const decoded = decodeURIComponent(id).trim();
      const normalizedQuery = decoded.replace(/-/g, ' ');
      const slugQuery = decoded.toLowerCase();

      // Escape special regex characters in the query string
      const escapedQuery = normalizedQuery.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
      const escapedRaw = decoded.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');

      const words = decoded.split(/[-_\s]+/).filter(Boolean);
      const flexiblePattern = words.length > 0
        ? '^[^a-zA-Z0-9]*' + words.map(w => w.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')).join('[^a-zA-Z0-9]+') + '[^a-zA-Z0-9]*$'
        : `^${escapedRaw}$`;

      const findPreferred = async (filter) => {
        const candidates = await Product.find(filter).populate('subcategoryId', 'name');
        const visible = includeOrphaned
          ? candidates
          : candidates.filter((p) => isProductInAllowedCategory(p, allowedCategories));
        const activeMatch = visible.find((p) => p.isActive !== false);
        return activeMatch || visible[0] || null;
      };

      // Priority 1: Exact slug match
      product = await findPreferred({ slug: slugQuery });

      // Priority 2: Exact name / word-boundary slug match (never let partial matches hijack exact matches)
      if (!product) {
        product = await findPreferred({
          $or: [
            { name: { $regex: new RegExp(`^${escapedRaw}$`, 'i') } },
            { name: { $regex: new RegExp(`^${escapedQuery}$`, 'i') } },
            { name: { $regex: new RegExp(flexiblePattern, 'i') } },
          ],
        });
      }

      // Priority 3: Partial substring fallback only if no exact match exists
      if (!product) {
        product = await findPreferred({
          name: { $regex: new RegExp(escapedQuery, 'i') },
        });
      }
    }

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
        product.colorVariants = sanitizeColorVariants(colorVariants);
      }
      product.sizes = [];
      product.subcategoryId = subCheck.value;
      product.pieceCounts = pieceCounts !== undefined ? pieceCounts : product.pieceCounts;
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

module.exports = {
  createProduct,
  getProducts,
  getProductById,
  updateProduct,
  deleteProduct,
  reorderProducts,
  updateProductOrders: reorderProducts,
};