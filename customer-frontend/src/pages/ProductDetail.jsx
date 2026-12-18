import React, { useEffect, useState, useContext, useRef } from 'react';
import { useParams, Link, useLocation, useNavigationType } from 'react-router-dom';
import api from '../utils/api';
import { motion, AnimatePresence } from 'framer-motion';
import { CartContext, resolveStock, isColorCompletelyOutOfStock } from '../context/CartContext';
import { isSizeRowAvailable, sortWithInStockFirst } from '../utils/stockValidator';
import { useWishlist } from '../context/WishlistContext';
import { useTheme } from '../context/ThemeContext';
import {
  Check,
  ChevronRight,
  ChevronLeft,
  ChevronDown,
  Share2,
  Maximize2,
  Plus,
  Minus,
  ShoppingBag,
  Heart,
  Ruler,
  ListChecks,
} from 'lucide-react';
import ProductCard from '../components/ProductCard';
import CollectionProductDetailCard from '../components/CollectionProductDetailCard';
import LotusDivider from '../components/LotusDivider';
import ProductDescriptionDisplay from '../components/ProductDescriptionDisplay';
import BangleSizeChartModal from '../components/BangleSizeChartModal';
import ProductImageModal from '../components/ProductImageModal';
import SwipeGalleryStage from '../components/SwipeGalleryStage';
import ShippingReturnsAccordion from '../components/ShippingReturnsAccordion';
import ColorVariationSelector from '../components/ColorVariationSelector';
import { formatProductName, formatPackagingLabel } from '../utils/formatHelper';
import ProductDetailSkeleton from '../components/ProductDetailSkeleton';
import { sortSizesAscending, getBangleSizeParts } from '../utils/sizeHelper';
import { slugify, getCanonicalOrigin, stripTrailingPunctuation } from '../utils/urlHelper';
import logoImg from '../assets/pretty-glitz-logo.webp';

// In-memory LRU cache so returning from Cart/Wishlist renders ProductDetail + Complete Your Look on frame 1 without a white flash
const PRODUCT_DETAIL_CACHE = new Map();
const PRODUCT_CACHE_MAX_ENTRIES = 15;

const getCachedProductDetail = (key) => {
  if (!key) return null;
  if (PRODUCT_DETAIL_CACHE.has(key)) return PRODUCT_DETAIL_CACHE.get(key);
  try {
    const decoded = decodeURIComponent(key);
    return PRODUCT_DETAIL_CACHE.get(decoded) || null;
  } catch {
    return null;
  }
};

const setCachedProductDetail = (keys, patch) => {
  const validKeys = keys.filter(Boolean);
  if (!validKeys.length) return;
  const existing = validKeys.map((k) => getCachedProductDetail(k)).find(Boolean) || {};
  const merged = { ...existing, ...patch, updatedAt: Date.now() };
  validKeys.forEach((k) => {
    if (PRODUCT_DETAIL_CACHE.has(k)) PRODUCT_DETAIL_CACHE.delete(k);
    PRODUCT_DETAIL_CACHE.set(k, merged);
  });
  while (PRODUCT_DETAIL_CACHE.size > PRODUCT_CACHE_MAX_ENTRIES * 2) {
    const oldestKey = PRODUCT_DETAIL_CACHE.keys().next().value;
    PRODUCT_DETAIL_CACHE.delete(oldestKey);
  }
};

const ProductDetail = () => {
  const { isDark } = useTheme();
  const { id } = useParams();
  const location = useLocation();
  const navType = useNavigationType();
  const routeKey = location.pathname + location.search;
  const hasRestoreTarget =
    navType === 'POP' ||
    location.state?.restoreScrollY !== undefined ||
    window.history.state?.usr?.restoreScrollY !== undefined;
  const initialCache = hasRestoreTarget ? getCachedProductDetail(id) : null;

  const [product, setProduct] = useState(() => initialCache?.product || null);
  const [notFound, setNotFound] = useState(false);
  const [relatedProducts, setRelatedProducts] = useState(() => initialCache?.relatedProducts || []);
  const [relatedLoaded, setRelatedLoaded] = useState(() => Boolean(initialCache?.relatedLoaded));
  const [relatedVisibleCount, setRelatedVisibleCount] = useState(() => {
    if (hasRestoreTarget) {
      try {
        const savedCount = parseInt(sessionStorage.getItem(`pg_pd_rel_count_${routeKey}`) || '6', 10);
        if (!isNaN(savedCount) && savedCount >= 6) return savedCount;
      } catch {}
    }
    return 6;
  });
  const relatedSentinelRef = useRef(null);
  const [productsByCategory, setProductsByCategory] = useState(() => initialCache?.productsByCategory || {});
  const [activeCategoryTab, setActiveCategoryTab] = useState('ALL');
  const discoverySentinelRef = useRef(null);

  // Variation States
  const [selectedColor, setSelectedColor] = useState(null);
  const [selectedSize, setSelectedSize] = useState(null);
  const [selectedPieceCount, setSelectedPieceCount] = useState(() => {
    if (initialCache?.product?.pieceCounts?.length > 0) {
      const sorted = [...initialCache.product.pieceCounts].sort((a, b) => a.count - b.count);
      return sorted[0];
    }
    return null;
  });
  const [activeCustomImage, setActiveCustomImage] = useState(null);

  const [error, setError] = useState('');
  const [addedFeedback, setAddedFeedback] = useState(false);
  const [showSizeChart, setShowSizeChart] = useState(false);
  const [isImageModalOpen, setIsImageModalOpen] = useState(false);
  const breadcrumbRef = useRef(null);
  const productSectionRef = useRef(null);

  // Accordion States: Both Specifications and Shipping open by default
  const [detailsOpen, setDetailsOpen] = useState(true);
  const [shippingOpen, setShippingOpen] = useState(true);
  const [copyToast, setCopyToast] = useState(false);

  const { cartItems, addToCart, updateQuantity, removeFromCart } = useContext(CartContext);
  const { isInWishlist, toggleWishlist } = useWishlist();

  const inWishlist = product ? isInWishlist(product._id) : false;

  useEffect(() => {
    let cancelled = false;
    const warmCache = hasRestoreTarget ? getCachedProductDetail(id) : null;

    setActiveCustomImage(null);
    setSelectedColor(null);
    setSelectedSize(null);
    setActiveCategoryTab('ALL');
    setError('');

    if (warmCache?.product) {
      setProduct(warmCache.product);
      setRelatedProducts(warmCache.relatedProducts || []);
      setRelatedLoaded(Boolean(warmCache.relatedLoaded));
      setProductsByCategory(warmCache.productsByCategory || {});
      if (warmCache.product.pieceCounts?.length > 0) {
        const sorted = [...warmCache.product.pieceCounts].sort((a, b) => a.count - b.count);
        setSelectedPieceCount(sorted[0]);
      } else {
        setSelectedPieceCount(null);
      }
    } else {
      setProduct(null);
      setSelectedPieceCount(null);
      setRelatedProducts([]);
      setRelatedLoaded(false);
      setProductsByCategory({});
    }

    if (hasRestoreTarget) {
      try {
        const savedCount = parseInt(sessionStorage.getItem(`pg_pd_rel_count_${routeKey}`) || '6', 10);
        setRelatedVisibleCount(!isNaN(savedCount) && savedCount >= 6 ? savedCount : 6);
      } catch {
        setRelatedVisibleCount(6);
      }
    } else {
      setRelatedVisibleCount(6);
      try {
        sessionStorage.removeItem(`pg_pd_rel_count_${routeKey}`);
      } catch {}
    }

    setNotFound(false);
    const cleanId = stripTrailingPunctuation(id);

    const loadProduct = async () => {
      try {
        if (!cleanId) {
          if (!cancelled) setNotFound(true);
          return;
        }
        // Consume early <head> guest prefetch when available to break HTML -> JS -> API waterfall
        let data = null;
        const prefetch = typeof window !== 'undefined' ? window.__PG_PRODUCT_PREFETCH__ : null;
        if (prefetch && (prefetch.key === cleanId || prefetch.key === id) && prefetch.promise) {
          try {
            data = await prefetch.promise;
          } catch {
            data = null;
          } finally {
            window.__PG_PRODUCT_PREFETCH__ = null;
          }
        }

        if (!data || !data._id) {
          const res = await api.get(`/products/${encodeURIComponent(cleanId)}`);
          data = res.data;
        }

        if (cancelled) return;
        if (!data || !data._id) {
          setNotFound(true);
          return;
        }
        setProduct(data);
        const slugKey = (data?.slug && String(data.slug).trim()) || (data?.name ? slugify(data.name) : null);
        setCachedProductDetail([id, cleanId, data?._id, slugKey], { product: data });
        if (typeof document !== 'undefined' && data?.name) {
          document.title = `${formatProductName(data.name)} | PrettyGlitz`;
        }

        // Normalize /products/:id, trailing punctuation, or ObjectId URLs cleanly to /product/<slug>
        if (
          slugKey &&
          (/^[0-9a-fA-F]{24}$/.test(cleanId) ||
            id !== cleanId ||
            window.location.pathname.startsWith('/products/'))
        ) {
          window.history.replaceState(window.history.state, '', `/product/${slugKey}`);
        }

        // Keep color and size initially unselected on fresh load without clearing active warm selections
        if (!warmCache?.product) {
          setSelectedColor(null);
          setSelectedSize(null);
          setError('');
        }

        // Auto-select lowest piece count if not already chosen
        if (data.pieceCounts?.length > 0 && !warmCache?.product) {
          const sorted = [...data.pieceCounts].sort((a, b) => a.count - b.count);
          setSelectedPieceCount(sorted[0]);
        }
      } catch (err) {
        if (!cancelled) {
          console.error(err);
          setNotFound(true);
        }
      }
    };

    loadProduct();

    return () => {
      cancelled = true;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [id]);

  // Defer "Complete Your Look" same-category fetch/render until scrolled near viewport (or immediately when restoring scroll)
  useEffect(() => {
    const currentProductId = product?._id;
    const currentCategory = product?.category;
    if (!currentProductId) return undefined;
    if (!currentCategory) {
      setRelatedLoaded(true);
      return undefined;
    }

    let cancelled = false;
    let fetched = false;

    const triggerRelated = async () => {
      if (fetched || cancelled) return;
      fetched = true;
      try {
        const rel = await api.get(`/products?category=${encodeURIComponent(currentCategory)}&activeOnly=true`);
        if (cancelled) return;
        const filteredRelated = sortWithInStockFirst(
          (rel.data || []).filter((p) => p._id !== currentProductId && p.isActive !== false && resolveStock(p).isAvailable)
        );
        setRelatedProducts(filteredRelated);
        setCachedProductDetail([id, currentProductId, product?.name ? slugify(product.name) : null], {
          relatedProducts: filteredRelated,
          relatedLoaded: true,
        });
      } catch (e) {
        if (!cancelled) console.error('Error fetching related products:', e);
      } finally {
        if (!cancelled) setRelatedLoaded(true);
      }
    };

    const el = relatedSentinelRef.current;
    const rect = el ? el.getBoundingClientRect() : null;
    if (!el || hasRestoreTarget || (rect && rect.top <= window.innerHeight + 450) || typeof IntersectionObserver === 'undefined') {
      triggerRelated();
      return () => {
        cancelled = true;
      };
    }

    const observer = new IntersectionObserver(
      (entries) => {
        if (entries.some((entry) => entry.isIntersecting)) {
          observer.disconnect();
          triggerRelated();
        }
      },
      { rootMargin: '450px 0px' }
    );
    observer.observe(el);
    return () => {
      cancelled = true;
      observer.disconnect();
    };
  }, [id, product?._id, product?.category, product?.name, hasRestoreTarget]);

  // Defer loading all-catalog discovery products until Complete Your Look has settled and user is near bottom section
  useEffect(() => {
    const currentProductId = product?._id;
    const currentCategory = product?.category;
    if (!currentProductId || !relatedLoaded) return undefined;

    let cancelled = false;
    let fetched = false;

    const triggerFetch = async () => {
      if (fetched || cancelled) return;
      fetched = true;
      try {
        const allRes = await api.get('/products?activeOnly=true');
        if (cancelled) return;
        const grouped = {};
        (allRes.data || []).forEach((p) => {
          if (!p.category || p.category === currentCategory || p._id === currentProductId || p.isActive === false || !resolveStock(p).isAvailable) return;
          if (!grouped[p.category]) grouped[p.category] = [];
          grouped[p.category].push(p);
        });
        Object.keys(grouped).forEach((catKey) => {
          grouped[catKey] = sortWithInStockFirst(grouped[catKey]);
        });
        setProductsByCategory(grouped);
        setCachedProductDetail([id, currentProductId, product?.name ? slugify(product.name) : null], {
          productsByCategory: grouped,
          discoveryLoaded: true,
        });
      } catch (e) {
        if (!cancelled) console.error('Error fetching discovery products:', e);
      }
    };

    const el = discoverySentinelRef.current;
    const rect = el ? el.getBoundingClientRect() : null;
    if (!el || (rect && rect.top <= window.innerHeight + 500) || typeof IntersectionObserver === 'undefined') {
      triggerFetch();
      return () => {
        cancelled = true;
      };
    }

    const observer = new IntersectionObserver(
      (entries) => {
        if (entries.some((entry) => entry.isIntersecting)) {
          observer.disconnect();
          triggerFetch();
        }
      },
      { rootMargin: '500px 0px' }
    );
    observer.observe(el);
    return () => {
      cancelled = true;
      observer.disconnect();
    };
  }, [id, product?._id, product?.category, product?.name, relatedLoaded]);

  // Combined gallery thumbnails: showcase images first, followed by each color variant's images
  const allGalleryThumbnails = React.useMemo(() => {
    if (!product) return [];
    const list = [];
    const seenUrls = new Set();

    // 1. Showcase images from product.images
    if (Array.isArray(product.images) && product.images.length > 0) {
      product.images.forEach((img, i) => {
        const imgUrl = typeof img === 'string' ? img : img?.url;
        if (imgUrl && !seenUrls.has(imgUrl)) {
          seenUrls.add(imgUrl);
          list.push({
            id: `showcase-${i}`,
            url: imgUrl,
            type: 'showcase',
            label: `Showcase Photo ${i + 1}`,
            colorVariant: null,
          });
        }
      });
    } else if (product.image && !seenUrls.has(product.image)) {
      seenUrls.add(product.image);
      list.push({
        id: 'showcase-main',
        url: product.image,
        type: 'showcase',
        label: 'Showcase Photo',
        colorVariant: null,
      });
    }

    // 2. Colour variant images (exclude completely out of stock colorways)
    if (Array.isArray(product.colorVariants)) {
      product.colorVariants.forEach((cVar) => {
        if (isColorCompletelyOutOfStock(cVar)) return;
        if (Array.isArray(cVar.images)) {
          cVar.images.forEach((img, i) => {
            const imgUrl = typeof img === 'string' ? img : img?.url;
            if (imgUrl && !seenUrls.has(imgUrl)) {
              seenUrls.add(imgUrl);
              list.push({
                id: `color-${cVar._id || cVar.colorName}-${i}`,
                url: imgUrl,
                type: 'color',
                label: `${cVar.colorName} ${i > 0 ? `(${i + 1})` : ''}`.trim(),
                colorVariant: cVar,
              });
            }
          });
        }
      });
    }

    return list;
  }, [product]);

  // Available in-stock colour variations
  const availableColorVariants = React.useMemo(() => {
    return (product?.colorVariants || []).filter((cVar) => !isColorCompletelyOutOfStock(cVar));
  }, [product?.colorVariants]);

  // Current active main image: showcase main image ALWAYS by default, or color specific image after selection
  const currentMainImageUrl = activeCustomImage
    || (product?.images?.[0]?.url)
    || (product?.image)
    || (!isColorCompletelyOutOfStock(selectedColor) && selectedColor?.images?.[0]?.url)
    || logoImg;

  const handleThumbnailClick = (item) => {
    if (!item) return;
    setActiveCustomImage(item.url);
    if (item.type === 'color' && item.colorVariant) {
      if (isColorCompletelyOutOfStock(item.colorVariant)) return;
      setSelectedColor(item.colorVariant);
      setError('');
      if (selectedSize && item.colorVariant.sizes?.length > 0) {
        const stillValid = item.colorVariant.sizes.find((s) => s.size === selectedSize && isSizeRowAvailable(s));
        if (!stillValid) {
          setSelectedSize(null);
        }
      }
    } else if (item.type === 'showcase') {
      setSelectedColor(null);
    }
  };

  const isKidsCategory = /kids/i.test(product?.category || '');
  const isArtificialFlowers = /^artificial\s+flowers$/i.test((product?.category || '').trim());
  const flowerSubName = (product?.subcategoryId?.name || product?.subcategory || '').trim();
  const isFlowerNoSizeSubcategory = isArtificialFlowers && /^(center\s*clips?|jada\s*billa|kemp)$/i.test(flowerSubName);

  const activeSizes = React.useMemo(() => {
    if (isFlowerNoSizeSubcategory) return [];
    if (selectedColor && !isColorCompletelyOutOfStock(selectedColor) && selectedColor.sizes?.length > 0) {
      return sortSizesAscending(selectedColor.sizes.filter(isSizeRowAvailable));
    }
    if (availableColorVariants.length > 0) {
      const sizeMap = new Map();
      availableColorVariants.forEach((cv) => {
        if (Array.isArray(cv.sizes)) {
          cv.sizes.forEach((s) => {
            if (!s?.size || !isSizeRowAvailable(s)) return;
            const prev = sizeMap.get(s.size);
            if (!prev) {
              sizeMap.set(s.size, {
                ...s,
                inStock: true,
                stockCount: typeof s.stockCount === 'number' ? s.stockCount : 1,
              });
            } else if (typeof prev.stockCount === 'number' && typeof s.stockCount === 'number') {
              sizeMap.set(s.size, { ...prev, stockCount: prev.stockCount + s.stockCount });
            }
          });
        }
      });
      if (sizeMap.size > 0) {
        return sortSizesAscending(Array.from(sizeMap.values()));
      }
    }
    return sortSizesAscending((product?.sizes || []).filter(isSizeRowAvailable));
  }, [isFlowerNoSizeSubcategory, selectedColor, availableColorVariants, product?.sizes]);

  const selectedSizeObj = selectedSize && Array.isArray(activeSizes)
    ? activeSizes.find((s) => s.size === selectedSize)
    : null;

  const sizePriceRange = React.useMemo(() => {
    const priced = (activeSizes || []).filter((s) => typeof s.price === 'number' && s.price > 0);
    if (priced.length === 0) return null;
    const availPriced = priced.filter(isSizeRowAvailable);
    const pool = availPriced.length > 0 ? availPriced : priced;
    const min = Math.min(...pool.map((s) => s.price));
    const max = Math.max(...pool.map((s) => s.price));
    return { min, max };
  }, [activeSizes]);

  // Resolved price (selected size price or piece count price overrides base product price)
  const hasSelectedSizePrice = Boolean(selectedSizeObj && typeof selectedSizeObj.price === 'number' && selectedSizeObj.price > 0);
  const resolvedPrice = selectedPieceCount
    ? selectedPieceCount.price
    : hasSelectedSizePrice
      ? selectedSizeObj.price
      : (sizePriceRange ? sizePriceRange.min : product?.price);
  const resolvedOriginalPrice = selectedPieceCount
    ? selectedPieceCount.originalPrice
    : hasSelectedSizePrice
      ? (typeof selectedSizeObj.originalPrice === 'number' && selectedSizeObj.originalPrice > selectedSizeObj.price
        ? selectedSizeObj.originalPrice
        : null)
      : (sizePriceRange && sizePriceRange.min !== sizePriceRange.max ? null : product?.originalPrice);
  const showSizePriceRange = Boolean(!selectedSizeObj && sizePriceRange && sizePriceRange.min !== sizePriceRange.max);

  // Strict Cart Variant Matching: Stepper and "View Cart" only display when the exact variant matches
  const hasColors = Boolean(product?.colorVariants && product.colorVariants.length > 0);
  const hasSizes = Boolean(activeSizes && activeSizes.length > 0);
  const hasPieceCounts = Boolean(product?.pieceCounts && product.pieceCounts.length > 0);
  const isSelectionComplete = (!hasColors || selectedColor) && (!hasSizes || selectedSize);

  const matchedCartItem = React.useMemo(() => {
    if (!product || !isSelectionComplete) return null;
    return (cartItems || []).find((i) => {
      const pId = (typeof i.product === 'object' ? i.product?._id : i.product)?.toString();
      if (pId !== product._id?.toString()) return false;

      if (hasColors) {
        const itemColorId = i.colorVariantId ? i.colorVariantId.toString() : null;
        const curColorId = selectedColor?._id ? selectedColor._id.toString() : null;
        if (itemColorId && curColorId) {
          if (itemColorId !== curColorId) return false;
        } else if (i.colorName && selectedColor?.colorName) {
          if (i.colorName.toLowerCase() !== selectedColor.colorName.toLowerCase()) return false;
        } else if (itemColorId !== curColorId) {
          return false;
        }
      }

      if (hasSizes) {
        if (i.size !== selectedSize) return false;
      }

      if (hasPieceCounts) {
        if (i.pieceCount !== (selectedPieceCount?.count ?? null)) return false;
      }

      return true;
    });
  }, [product, isSelectionComplete, cartItems, hasColors, selectedColor, hasSizes, selectedSize, hasPieceCounts, selectedPieceCount]);

  const variantInCart = Boolean(matchedCartItem);
  const cartVariantQty = matchedCartItem ? matchedCartItem.quantity : 0;

  // Authoritative stock evaluation for current variant (Scenario A & B)
  const stockInfo = resolveStock(product, selectedSize, selectedColor);
  const isOutOfStock = !stockInfo.isAvailable;
  const isMaxReached = stockInfo.isStockTracked && cartVariantQty >= stockInfo.availableStock;

  const validate = () => {
    if (product?.colorVariants && product.colorVariants.length > 0 && !selectedColor) {
      setError('Please choose a colour to continue');
      return false;
    }
    if (activeSizes?.length > 0 && !selectedSize) {
      setError('Please select a size to continue');
      return false;
    }
    if (product?.pieceCounts?.length > 0 && !selectedPieceCount) {
      setError('Please select a piece count to continue');
      return false;
    }
    if (isOutOfStock) {
      setError(stockInfo.reason || 'This product/variant is currently out of stock.');
      return false;
    }
    if (isMaxReached) {
      setError(`Maximum stock of ${stockInfo.availableStock} reached for this item.`);
      return false;
    }
    setError('');
    return true;
  };

  const handleAddToCart = () => {
    if (!validate()) return;
    addToCart(product, selectedSize, 1, selectedPieceCount?.count ?? null, resolvedPrice, selectedColor);
    setAddedFeedback(true);
    setTimeout(() => setAddedFeedback(false), 2000);
  };

  const handleIncrease = () => {
    if (!validate()) return;
    if (isMaxReached) {
      setError(`Only ${stockInfo.availableStock} available in stock.`);
      return;
    }
    if (variantInCart) {
      updateQuantity(product._id, selectedSize, cartVariantQty + 1, selectedPieceCount?.count ?? null, selectedColor?._id);
    } else {
      addToCart(product, selectedSize, 1, selectedPieceCount?.count ?? null, resolvedPrice, selectedColor);
    }
  };

  const handleDecrease = () => {
    if (cartVariantQty <= 1) {
      removeFromCart(product._id, selectedSize, selectedPieceCount?.count ?? null, selectedColor?._id);
    } else {
      updateQuantity(product._id, selectedSize, cartVariantQty - 1, selectedPieceCount?.count ?? null, selectedColor?._id);
    }
  };

  // General-Purpose Product Sharing with Web Share API and silent AbortError handling
  const handleShare = async () => {
    const slug = (product?.slug && String(product.slug).trim()) || slugify(product?.name);
    const canonicalOrigin = getCanonicalOrigin();
    const friendlyUrl = slug
      ? `${canonicalOrigin}/product/${slug}`
      : `${canonicalOrigin}${window.location.pathname}`;
    const formattedName = formatProductName(product?.name);
    const shareData = {
      title: `${formattedName} | PrettyGlitz`,
      text: `Discover this handcrafted piece: ${formattedName} on PrettyGlitz!`,
      url: friendlyUrl,
    };

    if (navigator.share) {
      try {
        await navigator.share(shareData);
      } catch (err) {
        // Silently ignore if user cancels the share dialog
        if (err.name === 'AbortError') return;
        // Non-abort failure -> fallback to clipboard
        fallbackCopyLink(shareData.url);
      }
    } else {
      fallbackCopyLink(shareData.url);
    }
  };

  const fallbackCopyLink = async (url) => {
    try {
      await navigator.clipboard.writeText(url);
      setCopyToast(true);
      setTimeout(() => setCopyToast(false), 2500);
    } catch {
      window.open(`https://api.whatsapp.com/send?text=${encodeURIComponent(url)}`, '_blank');
    }
  };

  const handleColorSelect = (cVar) => {
    setSelectedColor(cVar);
    const firstImg = cVar?.images?.[0];
    const nextUrl = typeof firstImg === 'string' ? firstImg : firstImg?.url || null;
    setActiveCustomImage(nextUrl);
    setError('');
    if (selectedSize && cVar?.sizes?.length > 0) {
      const stillValid = cVar.sizes.find((s) => s.size === selectedSize && isSizeRowAvailable(s));
      if (!stillValid) {
        setSelectedSize(null);
      }
    }

    // Smoothly scroll to top preserving the breadcrumb linktree while bringing the full image into view
    requestAnimationFrame(() => {
      const targetEl = breadcrumbRef.current || productSectionRef.current;
      if (targetEl) {
        const navHeight = parseFloat(getComputedStyle(document.documentElement).getPropertyValue('--nav-height')) || 72;
        const targetTop = targetEl.getBoundingClientRect().top + window.scrollY - navHeight - 8;
        window.scrollTo({ top: Math.max(0, targetTop), behavior: 'smooth' });
      }
    });
  };

  if (!product) {
    if (notFound) {
      return (
        <div
          style={{
            minHeight: '72vh',
            display: 'flex',
            flexDirection: 'column',
            alignItems: 'center',
            justifyContent: 'center',
            padding: '48px 20px',
            textAlign: 'center',
            gap: 14,
          }}
        >
          <h1
            style={{
              fontFamily: 'var(--font-display)',
              fontSize: 'clamp(1.6rem, 3vw, 2.2rem)',
              fontWeight: 700,
              color: 'var(--text)',
              margin: 0,
            }}
          >
            Product Not Found
          </h1>
          <p style={{ color: 'var(--text-secondary)', fontSize: '0.95rem', maxWidth: 420, margin: 0 }}>
            This jewellery piece may have been moved or is no longer available in our collection.
          </p>
          <div style={{ display: 'flex', gap: 12, flexWrap: 'wrap', justifyContent: 'center', marginTop: 8 }}>
            <Link
              to="/categories"
              className="product-add-cart-btn"
              style={{ textDecoration: 'none', padding: '12px 24px', width: 'auto' }}
            >
              Browse Collections
            </Link>
            <Link
              to="/"
              style={{
                padding: '12px 22px',
                borderRadius: 12,
                border: '1px solid var(--border)',
                color: 'var(--text)',
                textDecoration: 'none',
                fontWeight: 600,
                fontSize: '0.9rem',
              }}
            >
              Back to Home
            </Link>
          </div>
        </div>
      );
    }
    if (hasRestoreTarget) {
      return (
        <div
          style={{
            minHeight: '100vh',
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'center',
          }}
        >
          <div
            style={{
              position: 'fixed',
              inset: 0,
              display: 'flex',
              alignItems: 'center',
              justifyContent: 'center',
              pointerEvents: 'none',
              zIndex: 5,
            }}
          >
            <div className="skeleton" style={{ width: 52, height: 52, borderRadius: '50%' }} />
          </div>
        </div>
      );
    }
    return <ProductDetailSkeleton />;
  }

  const currentGalleryIndex = Math.max(0, allGalleryThumbnails.findIndex(t => t.url === currentMainImageUrl));

  return (
    <div className="product-detail-page">
      <div className="product-detail-container">

        {/* ── Breadcrumb Pill (Category & Subcategory Only) ────────────────── */}
        <div ref={breadcrumbRef} className="product-detail-breadcrumb">
          <Link to="/">Home</Link>
          <ChevronRight size={11} className="separator" />
          <Link to={`/category/${encodeURIComponent(product.category)}`}>{product.category}</Link>
          {product.subcategoryId && (
            <>
              <ChevronRight size={11} className="separator" />
              <Link to={`/category/${encodeURIComponent(product.category)}/${encodeURIComponent(product.subcategoryId.name || 'Collection')}`}>
                {product.subcategoryId.name || 'Collection'}
              </Link>
            </>
          )}
        </div>

        <div ref={productSectionRef} className="product-detail-layout">

          {/* ── Image Gallery (Showcase Default + Colour-Specific Selection) ── */}
          <div className="product-gallery-wrapper">
            <SwipeGalleryStage
              className="product-gallery-main product-detail-gallery-main"
              images={allGalleryThumbnails}
              activeIndex={currentGalleryIndex}
              onIndexChange={(idx) => {
                if (allGalleryThumbnails[idx]) {
                  handleThumbnailClick(allGalleryThumbnails[idx]);
                }
              }}
              alt={formatProductName(product.name)}
              imageWidth={1600}
              priority
              borderRadius={5}
              hasCornerButton
              showDotsBackground={false}
              dotsBottom={4}
              style={{
                width: '100%',
                borderRadius: 5,
                cursor: 'default',
              }}
            >
              {/* Desktop Hover Next/Prev Arrows */}
              {allGalleryThumbnails.length > 1 && (
                <>
                  <button
                    type="button"
                    className="product-gallery-nav-btn"
                    onClick={(e) => {
                      e.stopPropagation();
                      const prevIdx = (currentGalleryIndex - 1 + allGalleryThumbnails.length) % allGalleryThumbnails.length;
                      handleThumbnailClick(allGalleryThumbnails[prevIdx]);
                    }}
                    aria-label="Previous photo"
                    style={{
                      position: 'absolute',
                      left: 12,
                      top: '50%',
                      transform: 'translateY(-50%)',
                      width: 38,
                      height: 38,
                      borderRadius: '50%',
                      background: 'rgba(10, 10, 16, 0.65)',
                      border: '1px solid rgba(255, 255, 255, 0.15)',
                      color: '#FFFFFF',
                      alignItems: 'center',
                      justifyContent: 'center',
                      cursor: 'pointer',
                      zIndex: 6,
                      transition: 'background-color 0.2s ease',
                    }}
                    onMouseEnter={(e) => (e.currentTarget.style.background = 'rgba(196, 56, 108, 0.9)')}
                    onMouseLeave={(e) => (e.currentTarget.style.background = 'rgba(10, 10, 16, 0.65)')}
                  >
                    <ChevronLeft size={20} />
                  </button>

                  <button
                    type="button"
                    className="product-gallery-nav-btn"
                    onClick={(e) => {
                      e.stopPropagation();
                      const nextIdx = (currentGalleryIndex + 1) % allGalleryThumbnails.length;
                      handleThumbnailClick(allGalleryThumbnails[nextIdx]);
                    }}
                    aria-label="Next photo"
                    style={{
                      position: 'absolute',
                      right: 12,
                      top: '50%',
                      transform: 'translateY(-50%)',
                      width: 38,
                      height: 38,
                      borderRadius: '50%',
                      background: 'rgba(10, 10, 16, 0.65)',
                      border: '1px solid rgba(255, 255, 255, 0.15)',
                      color: '#FFFFFF',
                      alignItems: 'center',
                      justifyContent: 'center',
                      cursor: 'pointer',
                      zIndex: 6,
                      transition: 'background-color 0.2s ease',
                    }}
                    onMouseEnter={(e) => (e.currentTarget.style.background = 'rgba(196, 56, 108, 0.9)')}
                    onMouseLeave={(e) => (e.currentTarget.style.background = 'rgba(10, 10, 16, 0.65)')}
                  >
                    <ChevronRight size={20} />
                  </button>
                </>
              )}

              <button
                type="button"
                className="product-gallery-zoom-badge"
                onClick={(e) => {
                  e.stopPropagation();
                  setIsImageModalOpen(true);
                }}
                aria-label="Enlarge product image"
                title="Enlarge image"
              >
                <Maximize2 size={16} strokeWidth={2.2} />
              </button>
            </SwipeGalleryStage>
          </div>

          {/* ── Product Info ───────────────────────────────────── */}
          <div className="product-info-wrapper">
            <div>

              {/* Toast for copied link */}
              {copyToast && (
                <motion.div
                  initial={{ opacity: 0, y: -6 }}
                  animate={{ opacity: 1, y: 0 }}
                  exit={{ opacity: 0 }}
                  style={{
                    background: 'rgba(16, 185, 129, 0.15)',
                    border: '1px solid rgba(16, 185, 129, 0.35)',
                    color: '#10B981',
                    fontSize: '0.82rem',
                    fontWeight: 600,
                    padding: '6px 12px',
                    borderRadius: 8,
                    marginBottom: 8,
                    display: 'flex',
                    alignItems: 'center',
                    gap: 6,
                  }}
                >
                  <Check size={14} /> Product link copied to clipboard!
                </motion.div>
              )}

              {/* Product Title Row: Title on Left, Wishlist Heart & Share Buttons on Right */}
              <div className="product-detail-title-row">
                <h1 className="product-detail-title">
                  {formatProductName(product.name)}
                </h1>

                <div className="product-detail-actions-group">
                  <button
                    onClick={() => product && toggleWishlist(product)}
                    className="product-detail-share-btn"
                    title={inWishlist ? 'Remove from Wishlist' : 'Add to Wishlist'}
                    aria-label={inWishlist ? 'Remove from Wishlist' : 'Add to Wishlist'}
                    style={{
                      color: inWishlist ? '#E11D48' : 'var(--text-secondary)',
                      borderColor: inWishlist ? 'rgba(225,29,72,0.3)' : 'var(--border)',
                      background: inWishlist ? 'rgba(225,29,72,0.08)' : 'transparent',
                    }}
                  >
                    <Heart
                      size={16}
                      style={{
                        fill: inWishlist ? '#E11D48' : 'rgba(255, 255, 255, 0.65)',
                        stroke: inWishlist ? '#E11D48' : (isDark ? 'rgba(255, 255, 255, 0.75)' : 'rgba(35, 28, 33, 0.65)'),
                        strokeWidth: 1.6,
                      }}
                    />
                  </button>

                  <button
                    onClick={handleShare}
                    className="product-detail-share-btn"
                    title="Share product"
                    aria-label="Share product"
                  >
                    <Share2 size={16} />
                  </button>
                </div>
              </div>

              {/* Dynamic Price Display */}
              <div className="product-detail-price-row">
                <span className="product-detail-price">
                  {showSizePriceRange ? `₹${sizePriceRange.min} – ₹${sizePriceRange.max}` : `₹${resolvedPrice}`}
                </span>
                {resolvedOriginalPrice && resolvedOriginalPrice > resolvedPrice && (
                  <span className="product-detail-original-price">
                    ₹{resolvedOriginalPrice}
                  </span>
                )}
                {product.packagingType && (
                  <span
                    className="product-detail-packaging-type"
                    style={{
                      fontSize: '0.92rem',
                      fontWeight: 600,
                      color: 'var(--text-secondary)',
                      fontFamily: 'Outfit, sans-serif',
                      alignSelf: 'center',
                      marginLeft: 4,
                    }}
                  >
                    {`( ${formatPackagingLabel(product)} )`}
                  </span>
                )}
                {isOutOfStock && (
                  <span className="product-detail-stock-badge">
                    Out of Stock
                  </span>
                )}
              </div>

              {/* Bangle / Flower Size Selector with Live Stock Availability (Visible by default) */}
              {activeSizes?.length > 0 && (
                <div className="product-detail-section product-size-section">
                  <div
                    style={{
                      display: 'flex',
                      alignItems: 'center',
                      justifyContent: 'space-between',
                      gap: 12,
                      width: '100%',
                      marginBottom: 6,
                    }}
                  >
                    <span
                      style={{
                        fontSize: '0.85rem',
                        fontWeight: 700,
                        color: 'var(--text)',
                        letterSpacing: '-0.01em',
                      }}
                    >
                      Select Size
                    </span>
                    {!isArtificialFlowers && (
                      <button
                        type="button"
                        onClick={() => setShowSizeChart(true)}
                        style={{
                          background: 'none',
                          border: 'none',
                          cursor: 'pointer',
                          display: 'inline-flex',
                          alignItems: 'center',
                          gap: 4,
                          fontSize: '0.78rem',
                          fontWeight: 600,
                          color: 'var(--accent, #C4386C)',
                          textDecoration: 'underline',
                          textUnderlineOffset: 3,
                          padding: '2px 4px',
                        }}
                      >
                        <Ruler size={13} /> Size Guide
                      </button>
                    )}
                  </div>
                  <div style={{ display: 'flex', flexWrap: 'wrap', gap: 6 }}>
                    {activeSizes.map((s, idx) => {
                      const isSizeOutOfStock = !isSizeRowAvailable(s);
                      const isSelected = selectedSize === s.size;
                      const { sizeNumber, cmRange } = isArtificialFlowers
                        ? { sizeNumber: s.size, cmRange: '' }
                        : getBangleSizeParts(s.size);
                      const sizePrice = typeof s.price === 'number' && s.price > 0 ? s.price : null;
                      return (
                        <button
                          key={idx}
                          type="button"
                          disabled={isSizeOutOfStock}
                          onClick={() => {
                            if (!isSizeOutOfStock) {
                              setSelectedSize((prev) => (prev === s.size ? null : s.size));
                              setError('');
                            }
                          }}
                          className="product-size-btn"
                          style={{
                            background: isSizeOutOfStock
                              ? 'rgba(0,0,0,0.06)'
                              : isSelected ? 'var(--accent-gradient)' : 'var(--bg-secondary)',
                            color: isSizeOutOfStock
                              ? 'var(--text-muted)'
                              : isSelected ? 'white' : 'var(--text)',
                            border: isSelected ? '1.5px solid var(--accent, #C4386C)' : '1px solid var(--border)',
                            borderRadius: 8,
                            boxShadow: isSelected ? '0 4px 14px rgba(196,56,108,0.35)' : 'none',
                            cursor: isSizeOutOfStock ? 'not-allowed' : 'pointer',
                            textDecoration: isSizeOutOfStock ? 'line-through' : 'none',
                            opacity: isSizeOutOfStock ? 0.5 : 1,
                            position: 'relative',
                          }}
                          title={isSizeOutOfStock ? `${s.size} is currently out of stock` : `Select size ${s.size}${sizePrice ? ` (₹${sizePrice})` : ''}`}
                        >
                          <span style={{ fontWeight: 700 }}>{sizeNumber}</span>
                          {cmRange && (
                            <span style={{ fontSize: '0.82em', fontWeight: 500, opacity: 0.9, marginLeft: 4 }}>
                              ({cmRange})
                            </span>
                          )}
                          {isArtificialFlowers && sizePrice && (
                            <span style={{ fontSize: '0.82em', fontWeight: 600, opacity: isSelected ? 0.95 : 0.78, marginLeft: 5 }}>
                              · ₹{sizePrice}
                            </span>
                          )}
                        </button>
                      );
                    })}
                  </div>
                </div>
              )}

              {/* Colour Variation Selector with Expand/Collapse */}
              {availableColorVariants && availableColorVariants.length > 0 && (
                <ColorVariationSelector
                  colorVariants={availableColorVariants}
                  selectedColor={selectedColor}
                  selectedSize={selectedSize}
                  onSelectColor={handleColorSelect}
                  fallbackImage={product.images?.[0]?.url}
                />
              )}

              {/* Piece Count Selector */}
              {hasPieceCounts && (
                <div className="product-detail-section">
                  <span className="product-detail-label">
                    Piece Count
                  </span>
                  <div style={{ display: 'flex', flexWrap: 'wrap', gap: 8 }}>
                    {[...product.pieceCounts].sort((a, b) => a.count - b.count).map((pc, idx) => {
                      const isSelected = selectedPieceCount?.count === pc.count;
                      return (
                        <button
                          key={idx}
                          onClick={() => { setSelectedPieceCount(pc); setError(''); }}
                          className="product-piece-btn"
                          style={{
                            background: isSelected ? 'var(--accent-gradient)' : 'var(--bg-secondary)',
                            color: isSelected ? 'white' : 'var(--text)',
                            border: isSelected ? 'none' : `1px solid var(--border)`,
                            boxShadow: isSelected ? '0 8px 20px rgba(196,56,108,0.4)' : 'none',
                          }}
                        >
                          <span style={{ fontWeight: 700 }}>{pc.count} pcs</span>
                          <span style={{ opacity: isSelected ? 0.85 : 0.7 }}>₹{pc.price}</span>
                        </button>
                      );
                    })}
                  </div>
                </div>
              )}

              {error && <motion.p initial={{ opacity: 0 }} animate={{ opacity: 1 }} style={{ color: '#ef4444', fontSize: '0.85rem', fontWeight: 500, marginBottom: 12 }}>{error}</motion.p>}

              {/* Cart Controls with Live Stock Validation */}
              {!isOutOfStock ? (
                <div className="product-cart-section">
                  {variantInCart ? (
                    /* Quantity Stepper when variant is in cart */
                    <div style={{ display: 'flex', gap: 12, alignItems: 'center', flexWrap: 'wrap' }}>
                      <div className="product-cart-stepper">
                        <button
                          type="button"
                          onClick={handleDecrease}
                          className="product-cart-stepper-btn"
                          aria-label="Decrease quantity"
                        >
                          <Minus size={16} />
                        </button>
                        <span className="product-cart-stepper-qty">
                          {cartVariantQty}
                        </span>
                        <button
                          type="button"
                          onClick={handleIncrease}
                          disabled={isMaxReached}
                          className="product-cart-stepper-btn"
                          aria-label="Increase quantity"
                          style={{
                            opacity: isMaxReached ? 0.35 : 1,
                            cursor: isMaxReached ? 'not-allowed' : 'pointer',
                          }}
                          title={isMaxReached ? `Only ${stockInfo.availableStock} available` : 'Add one more'}
                        >
                          <Plus size={16} />
                        </button>
                      </div>
                      <Link to="/cart" className="product-view-cart-btn">
                        <ShoppingBag size={16} /> View Cart
                      </Link>
                    </div>
                  ) : (
                    /* Add to Cart button */
                    <button
                      type="button"
                      onClick={handleAddToCart}
                      className="product-add-cart-btn"
                      onMouseEnter={e => { e.currentTarget.style.transform = 'translateY(-2px)'; e.currentTarget.style.boxShadow = '0 12px 40px rgba(196,56,108,0.4)'; }}
                      onMouseLeave={e => { e.currentTarget.style.transform = 'none'; e.currentTarget.style.boxShadow = '0 8px 30px rgba(196,56,108,0.3)'; }}
                    >
                      {addedFeedback ? <><Check size={18} /> Added to Cart</> : 'Add to Cart'}
                    </button>
                  )}
                </div>
              ) : (
                <div className="product-cart-section">
                  <button
                    disabled
                    className="product-add-cart-btn"
                    style={{
                      background: '#374151',
                      color: '#9CA3AF',
                      cursor: 'not-allowed',
                      boxShadow: 'none',
                      opacity: 0.8,
                    }}
                  >
                    Out of Stock
                  </button>
                </div>
              )}

              {/* Collapsible Sections for Details and Shipping */}
              <div className="product-accordions-group" style={{ marginTop: 22, display: 'flex', flexDirection: 'column', gap: 12 }}>
                {/* Accordion 1: Product Details & Specifications */}
                <div
                  style={{
                    border: '1px solid var(--border)',
                    borderRadius: 14,
                    overflow: 'hidden',
                    background: isDark ? 'rgba(255, 255, 255, 0.03)' : '#FAF5F0',
                  }}
                >
                  <button
                    type="button"
                    className="product-accordion-btn"
                    onClick={() => setDetailsOpen(!detailsOpen)}
                    aria-expanded={detailsOpen}
                    style={{
                      width: '100%',
                      padding: '12px 16px',
                      background: isDark ? 'rgba(255, 255, 255, 0.03)' : '#FAF5F0',
                      border: 'none',
                      cursor: 'pointer',
                      display: 'flex',
                      alignItems: 'center',
                      justifyContent: 'space-between',
                      color: 'var(--text)',
                      fontWeight: 700,
                      fontSize: '0.94rem',
                    }}
                  >
                    <span style={{ display: 'inline-flex', alignItems: 'center', gap: 9 }}>
                      <ListChecks size={17} style={{ color: 'var(--accent, #C4386C)', flexShrink: 0 }} />
                      <span>Product Details &amp; Specifications</span>
                    </span>
                    <motion.div
                      animate={{ rotate: detailsOpen ? 180 : 0 }}
                      transition={{ duration: 0.2 }}
                      style={{ display: 'flex', alignItems: 'center', color: 'var(--text)' }}
                    >
                      <ChevronDown size={18} />
                    </motion.div>
                  </button>

                  <AnimatePresence>
                    {detailsOpen && (
                      <motion.div
                        initial={{ height: 0, opacity: 0 }}
                        animate={{ height: 'auto', opacity: 1 }}
                        exit={{ height: 0, opacity: 0 }}
                        transition={{ duration: 0.25, ease: 'easeInOut' }}
                        style={{ overflow: 'hidden' }}
                      >
                        <div style={{ padding: '14px 16px 16px', borderTop: '1px solid var(--border)' }}>
                          <ProductDescriptionDisplay description={product.description} />
                          {product.category?.toLowerCase() === 'gift box combo' && product.giftBoxDetails && (
                            <div style={{ marginTop: 14, paddingTop: 12, borderTop: '1px solid var(--border)' }}>
                              <h4 style={{ fontFamily: '"Outfit", sans-serif', fontSize: '0.76rem', fontWeight: 700, textTransform: 'uppercase', letterSpacing: '0.06em', margin: '0 0 8px', color: 'var(--accent, #C4386C)' }}>
                                Included Items
                              </h4>
                              <ProductDescriptionDisplay description={product.giftBoxDetails} />
                            </div>
                          )}
                        </div>
                      </motion.div>
                    )}
                  </AnimatePresence>
                </div>

                {/* Accordion 2: Shipping & Returns */}
                <ShippingReturnsAccordion
                  isOpen={shippingOpen}
                  onToggle={() => setShippingOpen((prev) => !prev)}
                />
              </div>

            </div>
          </div>
        </div>

        {/* Sentinel to defer "Complete Your Look" fetch/mount until scrolled near */}
        <div ref={relatedSentinelRef} style={{ height: 1 }} aria-hidden="true" />

        {/* ── Same-Category & Subcategory Section: Complete Your Look ───── */}
        {relatedProducts.length > 0 && (() => {
          const displayedRelated = relatedProducts.slice(0, relatedVisibleCount);
          const remainingCount = relatedProducts.length - displayedRelated.length;
          return (
            <div className="product-related-section">
              <div className="product-related-header">
                <h2 className="product-related-title complete-your-look-title">
                  Complete Your Look
                </h2>
                <p className="product-related-subtitle">
                  Other handcrafted designs from the {product.category} collection with complete details & specifications
                </p>
                <LotusDivider style={{ margin: '4px auto 6px' }} />
              </div>

              <div style={{
                display: 'flex',
                flexDirection: 'column',
                gap: 0,
              }}>
                {displayedRelated.map((relProduct, idx) => (
                  <div key={relProduct._id}>
                    <CollectionProductDetailCard
                      product={relProduct}
                      isLast={idx === displayedRelated.length - 1}
                    />
                  </div>
                ))}
              </div>

              {remainingCount > 0 && (
                <div style={{ display: 'flex', justifyContent: 'center', marginTop: 18 }}>
                  <button
                    type="button"
                    onClick={() => {
                      setRelatedVisibleCount((prev) => {
                        const next = prev + 6;
                        try {
                          sessionStorage.setItem(`pg_pd_rel_count_${routeKey}`, String(next));
                        } catch {}
                        return next;
                      });
                    }}
                    className="pg-show-more-btn"
                  >
                    <span>Show {remainingCount} more</span>
                    <ChevronDown size={15} strokeWidth={2.2} />
                  </button>
                </div>
              )}
            </div>
          );
        })()}

        {/* Sentinel to lazy-fetch cross-category discovery products when scrolling near */}
        <div ref={discoverySentinelRef} style={{ height: 1 }} aria-hidden="true" />

        {/* ── Cross-Category Discovery: More to Explore Across Collections ── */}
        {Object.keys(productsByCategory).length > 0 && (() => {
          const categoryEntries = Object.entries(productsByCategory).filter(([, list]) => list && list.length > 0);
          const totalDiscoveryCount = categoryEntries.reduce((acc, [, list]) => acc + list.length, 0);

          // Helper to group a single category's products by subcategory when subcategories exist
          const renderCategoryProducts = (catName, catProducts) => {
            const subGroups = {};
            const unassigned = [];
            catProducts.forEach((p) => {
              const subName = p.subcategoryId?.name?.trim();
              if (subName) {
                if (!subGroups[subName]) subGroups[subName] = [];
                subGroups[subName].push(p);
              } else {
                unassigned.push(p);
              }
            });
            const subEntries = Object.entries(subGroups);

            if (activeCategoryTab !== 'ALL' && subEntries.length > 0) {
              return (
                <div style={{ display: 'flex', flexDirection: 'column', gap: 22 }}>
                  {subEntries.map(([subName, subProds]) => (
                    <div key={subName}>
                      <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', marginBottom: 10, paddingBottom: 6, borderBottom: '1px solid var(--border)' }}>
                        <h3 style={{
                          fontSize: 'clamp(1.15rem, 2.2vw, 1.45rem)', fontWeight: 700, color: 'var(--text)',
                          fontFamily: '"Cormorant Garamond", Georgia, serif', margin: 0,
                          display: 'flex', alignItems: 'center', gap: 8,
                        }}>
                          {subName}
                          <span style={{ fontSize: '0.78rem', color: 'var(--text-muted)', fontWeight: 500 }}>
                            ({subProds.length})
                          </span>
                        </h3>
                      </div>
                      <div className="product-grid-4">
                        {subProds.map((prod) => (
                          <ProductCard key={prod._id} product={prod} showCategory={false} />
                        ))}
                      </div>
                    </div>
                  ))}
                  {unassigned.length > 0 && (
                    <div>
                      <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', marginBottom: 10, paddingBottom: 6, borderBottom: '1px solid var(--border)' }}>
                        <h3 style={{
                          fontSize: 'clamp(1.15rem, 2.2vw, 1.45rem)', fontWeight: 700, color: 'var(--text)',
                          fontFamily: '"Cormorant Garamond", Georgia, serif', margin: 0,
                          display: 'flex', alignItems: 'center', gap: 8,
                        }}>
                          {catName}
                          <span style={{ fontSize: '0.78rem', color: 'var(--text-muted)', fontWeight: 500 }}>
                            ({unassigned.length})
                          </span>
                        </h3>
                      </div>
                      <div className="product-grid-4">
                        {unassigned.map((prod) => (
                          <ProductCard key={prod._id} product={prod} showCategory={false} />
                        ))}
                      </div>
                    </div>
                  )}
                </div>
              );
            }

            return (
              <div key={catName}>
                <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', marginBottom: 10, paddingBottom: 6, borderBottom: '1px solid var(--border)' }}>
                  <h3 style={{
                    fontSize: 'clamp(1.15rem, 2.2vw, 1.45rem)', fontWeight: 700, color: 'var(--text)',
                    fontFamily: '"Cormorant Garamond", Georgia, serif', margin: 0,
                    display: 'flex', alignItems: 'center', gap: 8,
                  }}>
                    {catName}
                    <span style={{ fontSize: '0.78rem', color: 'var(--text-muted)', fontWeight: 500 }}>
                      ({catProducts.length})
                    </span>
                  </h3>
                </div>
                <div className="product-grid-4">
                  {catProducts.map((prod) => (
                    <ProductCard key={prod._id} product={prod} showCategory={false} />
                  ))}
                </div>
              </div>
            );
          };

          return (
            <div className="product-related-section" style={{ marginTop: 28, paddingTop: 24 }}>
              <div className="product-related-header" style={{ marginBottom: 14 }}>
                <h2 className="product-related-title">
                  More to Explore Across Collections
                </h2>
                <p className="product-related-subtitle" style={{ marginTop: 4, marginBottom: 0 }}>
                  Discover handcrafted bangles and timeless jewellery
                </p>
              </div>

              {/* Category Filter Tab Pills */}
              <div style={{
                display: 'flex',
                alignItems: 'center',
                gap: 8,
                overflowX: 'auto',
                padding: '4px 4px 10px 4px',
                marginBottom: 16,
                scrollbarWidth: 'none',
                msOverflowStyle: 'none',
              }}>
                <button
                  type="button"
                  onClick={() => setActiveCategoryTab('ALL')}
                  className={`category-tab-pill ${activeCategoryTab === 'ALL' ? 'active' : ''}`}
                >
                  ✨ All Collections ({totalDiscoveryCount})
                </button>
                {categoryEntries.map(([catName, catList]) => (
                  <button
                    key={catName}
                    type="button"
                    onClick={() => setActiveCategoryTab(catName)}
                    className={`category-tab-pill ${activeCategoryTab === catName ? 'active' : ''}`}
                  >
                    {catName} ({catList.length})
                  </button>
                ))}
              </div>

              {/* Continuous Scroll Grouped Collections (Heading shown once per category/subcategory) */}
              {activeCategoryTab === 'ALL' ? (
                <div style={{ display: 'flex', flexDirection: 'column', gap: 26 }}>
                  {categoryEntries.map(([catName, catProducts]) => renderCategoryProducts(catName, catProducts))}
                </div>
              ) : (
                renderCategoryProducts(activeCategoryTab, productsByCategory[activeCategoryTab] || [])
              )}
            </div>
          );
        })()}

      </div>

      {/* Bangle Sizing Chart Modal */}
      <BangleSizeChartModal
        isOpen={showSizeChart}
        onClose={() => setShowSizeChart(false)}
        hideSizeChart={isKidsCategory}
      />

      {/* Enlarged Product Image Lightbox Modal */}
      <ProductImageModal
        isOpen={isImageModalOpen}
        onClose={(finalIdx) => {
          setIsImageModalOpen(false);
          if (typeof finalIdx === 'number' && allGalleryThumbnails[finalIdx]) {
            handleThumbnailClick(allGalleryThumbnails[finalIdx]);
          }
        }}
        product={product}
        images={allGalleryThumbnails.length > 0 ? allGalleryThumbnails : (product.images || [])}
        initialIndex={Math.max(0, allGalleryThumbnails.findIndex(t => t.url === currentMainImageUrl))}
        showViewDetails={false}
        aspectRatio="1 / 1"
        onImageChange={(newIdx) => {
          if (allGalleryThumbnails[newIdx]) {
            handleThumbnailClick(allGalleryThumbnails[newIdx]);
          }
        }}
      />
    </div>
  );
};

export default ProductDetail;
