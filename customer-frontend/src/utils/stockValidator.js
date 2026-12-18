/**
 * stockValidator.js
 * 
 * Provides unified, authoritative client-side stock validation for PrettyGlitz.
 * Supports:
 * - Scenario A: Tracked stock (numeric stock count exists) -> clamp to available stock, block at 0.
 * - Scenario B: Untracked stock (boolean inStock flag only) -> allow any quantity if inStock is true.
 * - Multi-tiered hierarchy: Color Variant -> Size Variant -> Top-Level Sizes -> Simple Product.
 */

export const isSizeRowAvailable = (s) => {
  if (!s || s.inStock === false) return false;
  if (typeof s.stockCount === 'number') return s.stockCount > 0;
  return true;
};

/**
 * Evaluates whether a colour variation has gone completely out of stock across all of its sizes.
 * If true, that colour variant and its specific images must be excluded from storefront displays.
 */
export const isColorCompletelyOutOfStock = (cVar) => {
  if (!cVar) return true;
  if (Array.isArray(cVar.sizes) && cVar.sizes.length > 0) {
    // If color has explicit sizes, availability depends on at least one size being in stock
    // unless every size row is unavailable.
    const anySizeAvail = cVar.sizes.some(isSizeRowAvailable);
    if (!anySizeAvail) return true;
    return false;
  }
  if (cVar.inStock === false) return true;
  if (typeof cVar.stockCount === 'number' && cVar.stockCount <= 0) return true;
  return false;
};

const evaluateSizePool = (sizesArray) => {
  const availableSizes = sizesArray.filter(isSizeRowAvailable);
  if (availableSizes.length === 0) {
    return {
      isAvailable: false,
      isStockTracked: false,
      availableStock: 0,
      reason: 'All sizes are currently out of stock',
    };
  }
  const hasTracked = availableSizes.some((s) => typeof s.stockCount === 'number');
  const maxStock = hasTracked
    ? Math.max(...availableSizes.map((s) => (typeof s.stockCount === 'number' ? s.stockCount : Infinity)))
    : Infinity;
  return {
    isAvailable: true,
    isStockTracked: false,
    availableStock: maxStock,
    reason: '',
  };
};

export const resolveStock = (product, size = null, colorVariant = null) => {
  if (!product) {
    return {
      isAvailable: false,
      isStockTracked: false,
      availableStock: 0,
      reason: 'Product no longer available',
    };
  }

  if (product.isActive === false) {
    return {
      isAvailable: false,
      isStockTracked: false,
      availableStock: 0,
      reason: 'Currently out of stock',
    };
  }

  const hasColorVariants = Array.isArray(product.colorVariants) && product.colorVariants.length > 0;
  const hasTopSizes = Array.isArray(product.sizes) && product.sizes.length > 0;

  // For simple products (no color variants and no sizes), rely on master inStock flag
  if (!hasColorVariants && !hasTopSizes && product.inStock === false) {
    return {
      isAvailable: false,
      isStockTracked: false,
      availableStock: 0,
      reason: 'Currently out of stock',
    };
  }

  // 1. Color Variant hierarchy
  if (hasColorVariants) {
    const colorId = typeof colorVariant === 'object' ? colorVariant?._id : colorVariant;
    const colorNameFallback = typeof colorVariant === 'object' ? colorVariant?.colorName : null;
    let colorObj = null;
    if (colorId) {
      colorObj = product.colorVariants.find(
        (c) => c._id?.toString() === colorId.toString() || c.colorName?.toLowerCase() === String(colorId).toLowerCase()
      );
    }
    if (!colorObj && colorNameFallback) {
      const targetName = String(colorNameFallback).trim().toLowerCase();
      colorObj = product.colorVariants.find(
        (c) => (c.colorName || '').trim().toLowerCase() === targetName
      );
    }
    if (!colorObj && !colorId && !colorNameFallback) {
      const requestedSizeVal = typeof size === 'object' ? size?.size : size;
      const requestedSizeId = typeof size === 'object' ? size?._id : null;
      const hasRequestedSize = Boolean(requestedSizeVal || requestedSizeId);

      // If user selected a size before choosing a colour, check whether ANY in-stock colour has that size available
      if (hasRequestedSize) {
        const matchingSizeColor = product.colorVariants.find(
          (c) =>
            !isColorCompletelyOutOfStock(c) &&
            Array.isArray(c.sizes) &&
            c.sizes.some(
              (s) =>
                (s.size === requestedSizeVal || (requestedSizeId && s._id?.toString() === requestedSizeId.toString())) &&
                isSizeRowAvailable(s)
            )
        );
        if (matchingSizeColor) {
          colorObj = matchingSizeColor;
        }
      }

      if (!colorObj) {
        // Otherwise inspect default only if available, or any in-stock colour variant
        const def = product.colorVariants.find((c) => c.isDefault);
        colorObj =
          (def && !isColorCompletelyOutOfStock(def) ? def : null) ||
          product.colorVariants.find((c) => !isColorCompletelyOutOfStock(c)) ||
          def ||
          product.colorVariants[0];
      }
    }

    if (!colorObj) {
      return {
        isAvailable: false,
        isStockTracked: false,
        availableStock: 0,
        reason: 'Selected colour is unavailable',
      };
    }

    if (isColorCompletelyOutOfStock(colorObj)) {
      return {
        isAvailable: false,
        isStockTracked: false,
        availableStock: 0,
        reason: colorId ? `Colour "${colorObj.colorName}" is out of stock` : 'Currently out of stock',
      };
    }

    // Size within color variant
    if (colorObj.sizes && colorObj.sizes.length > 0) {
      const sizeVal = typeof size === 'object' ? size?.size : size;
      const sizeId = typeof size === 'object' ? size?._id : null;

      // If no size has been selected yet, check whether ANY size in this colour is in stock
      if (!sizeVal && !sizeId) {
        return evaluateSizePool(colorObj.sizes);
      }

      const sizeObj = colorObj.sizes.find(
        (s) => s.size === sizeVal || (sizeId && s._id?.toString() === sizeId.toString())
      );

      if (!sizeObj) {
        return {
          isAvailable: false,
          isStockTracked: false,
          availableStock: 0,
          reason: 'Selected size is unavailable',
        };
      }

      if (sizeObj.inStock === false) {
        return {
          isAvailable: false,
          isStockTracked: false,
          availableStock: 0,
          reason: `Size ${sizeObj.size} is out of stock`,
        };
      }

      // Scenario A for variant size
      if (typeof sizeObj.stockCount === 'number') {
        const available = Math.max(0, sizeObj.stockCount);
        return {
          isAvailable: available > 0,
          isStockTracked: true,
          availableStock: available,
          reason: available > 0 ? '' : `Size ${sizeObj.size} is sold out`,
        };
      }

      // Scenario B for variant size
      return {
        isAvailable: true,
        isStockTracked: false,
        availableStock: Infinity,
        reason: '',
      };
    }

    // Color variant with no sizes (e.g. Jumkhas color variants)
    if (colorObj.inStock === false) {
      return {
        isAvailable: false,
        isStockTracked: typeof colorObj.stockCount === 'number',
        availableStock: 0,
        reason: `${colorObj.colorName || 'Selected colour'} is out of stock`,
      };
    }

    if (typeof colorObj.stockCount === 'number') {
      const available = Math.max(0, colorObj.stockCount);
      return {
        isAvailable: available > 0,
        isStockTracked: true,
        availableStock: available,
        reason: available > 0 ? '' : `${colorObj.colorName || 'Selected colour'} is sold out`,
      };
    }

    return {
      isAvailable: true,
      isStockTracked: false,
      availableStock: Infinity,
      reason: '',
    };
  }

  // 2. Top-level Bangles Sizes (Wedding Bangles, Antique Bangles, Valaikaappu Bangles)
  if (hasTopSizes) {
    const sizeVal = typeof size === 'object' ? size?.size : size;
    const sizeId = typeof size === 'object' ? size?._id : null;

    // If no size is selected yet, available as long as ANY size has stock
    if (!sizeVal && !sizeId) {
      return evaluateSizePool(product.sizes);
    }

    const sizeObj = product.sizes.find(
      (s) => s.size === sizeVal || (sizeId && s._id?.toString() === sizeId.toString())
    );

    if (!sizeObj) {
      return {
        isAvailable: false,
        isStockTracked: false,
        availableStock: 0,
        reason: 'Selected size is unavailable',
      };
    }

    if (sizeObj.inStock === false) {
      return {
        isAvailable: false,
        isStockTracked: false,
        availableStock: 0,
        reason: `Size ${sizeObj.size} is out of stock`,
      };
    }

    // Scenario A for top-level size
    if (typeof sizeObj.stockCount === 'number') {
      const available = Math.max(0, sizeObj.stockCount);
      return {
        isAvailable: available > 0,
        isStockTracked: true,
        availableStock: available,
        reason: available > 0 ? '' : `Size ${sizeObj.size} is sold out`,
      };
    }

    // Scenario B for top-level size
    return {
      isAvailable: true,
      isStockTracked: false,
      availableStock: Infinity,
      reason: '',
    };
  }

  // 3. Simple Product
  if (typeof product.inStockCount === 'number') {
    // Scenario A: Tracked numeric count
    const available = Math.max(0, product.inStockCount);
    return {
      isAvailable: available > 0,
      isStockTracked: true,
      availableStock: available,
      reason: available > 0 ? '' : 'Product is sold out',
    };
  }

  // Scenario B: Untracked count
  return {
    isAvailable: true,
    isStockTracked: false,
    availableStock: Infinity,
    reason: '',
  };
};

/**
 * Partitions products so in-stock items stay in their existing display order first,
 * followed by out-of-stock items in their existing display order at the bottom.
 */
export const sortWithInStockFirst = (products = []) => {
  const inStockList = [];
  const outOfStockList = [];
  (Array.isArray(products) ? products : []).forEach((prod) => {
    if (resolveStock(prod).isAvailable) {
      inStockList.push(prod);
    } else {
      outOfStockList.push(prod);
    }
  });
  return [...inStockList, ...outOfStockList];
};
