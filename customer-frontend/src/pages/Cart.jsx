import React, { useContext, useEffect, useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { CartContext, resolveStock, resolveCartItemPricing } from '../context/CartContext';
import { AuthContext } from '../context/AuthContext';
import { useTheme } from '../context/ThemeContext';
import { motion, AnimatePresence } from 'framer-motion';
import { Trash2, ArrowRight, ArrowLeft, Lock, AlertCircle, ShoppingBag } from 'lucide-react';
import { optimizeImageUrl } from '../utils/cloudinary';
import { getProductUrl } from '../utils/urlHelper';
import { formatProductName } from '../utils/formatHelper';
import { goBackInApp } from '../utils/navigationHelper';
import CheckoutLoginModal from '../components/CheckoutLoginModal';
import logoImg from '../assets/pretty-glitz-logo.webp';

const Cart = () => {
  const { cartItems, updateQuantity, removeFromCart, removeMultipleFromCart, getCartTotal, validateCartStock } = useContext(CartContext);
  const { user, loading: authLoading } = useContext(AuthContext);
  const { isDark } = useTheme();
  const navigate = useNavigate();
  const [showLoginModal, setShowLoginModal] = useState(false);

  useEffect(() => {
    if (validateCartStock) {
      validateCartStock();
    }
  }, [validateCartStock]);

  const validCartItems = React.useMemo(
    () => (cartItems || []).filter((item) => item && item.product && typeof item.product === 'object' && item.product._id),
    [cartItems]
  );

  const outOfStockItems = React.useMemo(
    () =>
      validCartItems.filter((item) => {
        const stock = resolveStock(item.product, item.size, {
          _id: item.colorVariantId,
          colorName: item.colorName,
        });
        return !stock.isAvailable || item.stockStatus?.isAvailable === false;
      }),
    [validCartItems]
  );

  const hasOutOfStockItems = outOfStockItems.length > 0;

  const handleRemoveAllOutOfStock = () => {
    if (!hasOutOfStockItems) return;
    if (typeof removeMultipleFromCart === 'function') {
      removeMultipleFromCart(outOfStockItems.map((item) => item.variantKey));
    } else {
      outOfStockItems.forEach((item) => {
        removeFromCart(item.variantKey || item.product._id, item.size, item.pieceCount, item.colorVariantId);
      });
    }
  };

  const handleCheckout = () => {
    if (hasOutOfStockItems || authLoading) return;
    if (!user) {
      setShowLoginModal(true);
      return;
    }
    navigate('/checkout');
  };

  const handleBack = (e) => {
    if (e) e.preventDefault();
    goBackInApp(navigate, '/');
  };

  const handleContinueShopping = (e) => {
    if (e) e.preventDefault();
    try {
      const prevPage = sessionStorage.getItem('pg_prev_page');
      const prevScroll = parseInt(sessionStorage.getItem('pg_prev_scroll') || '0', 10);
      if (
        prevPage &&
        !prevPage.startsWith('/cart') &&
        !prevPage.startsWith('/wishlist') &&
        !prevPage.startsWith('/checkout') &&
        !prevPage.startsWith('/login')
      ) {
        navigate(prevPage, { state: { restoreScrollY: isNaN(prevScroll) ? 0 : prevScroll } });
        return;
      }
    } catch {}
    navigate('/');
  };

  return (
    <div className="cart-page" style={{ minHeight: '80vh', paddingBottom: 'calc(var(--bottom-nav-total-height, 60px) + 32px)' }}>
      <div className="app-page-container" style={{ maxWidth: 1140, margin: '0 auto' }}>

        {/* Hero Header matching Wishlist layout */}
        <div
          style={{
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'space-between',
            flexWrap: 'wrap',
            gap: 10,
            marginBottom: 18,
            borderBottom: '1px solid var(--border)',
            paddingBottom: 12,
          }}
        >
          <div style={{ display: 'flex', alignItems: 'center', gap: 10, minWidth: 0 }}>
            <button
              type="button"
              onClick={handleBack}
              aria-label="Go back"
              title="Go back"
              style={{
                width: 34,
                height: 34,
                borderRadius: 10,
                background: isDark ? 'rgba(255, 255, 255, 0.05)' : 'rgba(0, 0, 0, 0.035)',
                border: '1px solid var(--border)',
                color: 'var(--text)',
                display: 'flex',
                alignItems: 'center',
                justifyContent: 'center',
                cursor: 'pointer',
                transition: 'all 0.18s ease',
                flexShrink: 0,
              }}
              onMouseEnter={(e) => {
                e.currentTarget.style.borderColor = 'var(--accent, #C4386C)';
                e.currentTarget.style.color = 'var(--accent, #C4386C)';
                e.currentTarget.style.transform = 'translateX(-2px)';
              }}
              onMouseLeave={(e) => {
                e.currentTarget.style.borderColor = 'var(--border)';
                e.currentTarget.style.color = 'var(--text)';
                e.currentTarget.style.transform = 'none';
              }}
            >
              <ArrowLeft size={16} />
            </button>

            <div
              style={{
                width: 34,
                height: 34,
                borderRadius: 10,
                background: 'linear-gradient(135deg, rgba(196,56,108,0.15), rgba(138,43,226,0.12))',
                border: '1px solid rgba(196,56,108,0.24)',
                display: 'flex',
                alignItems: 'center',
                justifyContent: 'center',
                color: 'var(--accent, #C4386C)',
                flexShrink: 0,
              }}
            >
              <ShoppingBag size={16} />
            </div>

            <div style={{ minWidth: 0 }}>
              <h1
                style={{
                  fontSize: 'clamp(1.22rem, 3vw, 1.48rem)',
                  fontWeight: 700,
                  fontFamily: "'Cormorant Garamond', Georgia, serif",
                  margin: 0,
                  color: 'var(--text)',
                  letterSpacing: '0.01em',
                  lineHeight: 1.15,
                }}
              >
                Shopping Bag
              </h1>
              <p
                style={{
                  fontSize: '0.76rem',
                  color: 'var(--text-secondary)',
                  margin: '1px 0 0',
                  lineHeight: 1.25,
                }}
              >
                {validCartItems.length === 0
                  ? 'Your bag is currently empty'
                  : `${validCartItems.length} item${validCartItems.length !== 1 ? 's' : ''} • ₹${getCartTotal().toLocaleString('en-IN')}`}
              </p>
            </div>
          </div>
        </div>

        {validCartItems.length === 0 ? (
          <motion.div
            initial={{ opacity: 0, y: 18 }}
            animate={{ opacity: 1, y: 0 }}
            transition={{ duration: 0.35 }}
            style={{
              textAlign: 'center',
              padding: '56px 20px',
              maxWidth: 480,
              margin: '32px auto 0',
              borderRadius: 20,
              background: isDark ? 'rgba(20,20,28,0.6)' : 'rgba(255,255,255,0.85)',
              border: '1px solid var(--border)',
              boxShadow: isDark ? '0 10px 30px rgba(0,0,0,0.35)' : '0 10px 30px rgba(0,0,0,0.04)',
            }}
          >
            <div
              style={{
                width: 76,
                height: 76,
                borderRadius: '50%',
                background: 'linear-gradient(135deg, rgba(196,56,108,0.12), rgba(138,43,226,0.12))',
                display: 'flex',
                alignItems: 'center',
                justifyContent: 'center',
                margin: '0 auto 18px',
                color: 'var(--accent, #C4386C)',
              }}
            >
              <ShoppingBag size={34} strokeWidth={1.6} />
            </div>
            <h2 style={{ fontSize: '1.4rem', fontFamily: "'Cormorant Garamond', Georgia, serif", fontWeight: 700, color: 'var(--text)', margin: '0 0 8px' }}>
              Your Bag is Empty
            </h2>
            <p style={{ color: 'var(--text-secondary)', marginBottom: 24, fontSize: '0.88rem', lineHeight: 1.6 }}>
              Discover our curated collections of handcrafted bangles, florals, and jewellery to add pieces to your bag.
            </p>
            <Link
              to="/collections"
              style={{
                display: 'inline-flex',
                alignItems: 'center',
                gap: 8,
                background: 'var(--accent-gradient, linear-gradient(135deg, #C4386C, #8A2BE2))',
                color: '#FFFFFF',
                padding: '11px 26px',
                borderRadius: 999,
                fontWeight: 600,
                textDecoration: 'none',
                fontSize: '0.9rem',
                boxShadow: '0 4px 16px rgba(196,56,108,0.35)',
              }}
            >
              <span>Explore Collections</span>
              <ArrowRight size={15} />
            </Link>
          </motion.div>
        ) : (
        <div style={{ display: 'flex', flexWrap: 'wrap', gap: 20, alignItems: 'flex-start' }}>
          {/* Cart Items */}
          <div style={{ flex: '1 1 540px' }}>
            {hasOutOfStockItems && (
              <div
                style={{
                  marginBottom: 12,
                  padding: '10px 14px',
                  borderRadius: 12,
                  background: 'rgba(239, 68, 68, 0.08)',
                  border: '1px solid rgba(239, 68, 68, 0.28)',
                  display: 'flex',
                  alignItems: 'center',
                  justifyContent: 'space-between',
                  flexWrap: 'wrap',
                  gap: 10,
                }}
              >
                <span style={{ fontSize: '0.78rem', fontWeight: 600, color: '#EF4444', display: 'inline-flex', alignItems: 'center', gap: 6 }}>
                  <AlertCircle size={15} />
                  {outOfStockItems.length} item{outOfStockItems.length === 1 ? ' is' : 's are'} out of stock
                </span>
                <button
                  type="button"
                  onClick={handleRemoveAllOutOfStock}
                  style={{
                    display: 'inline-flex',
                    alignItems: 'center',
                    gap: 6,
                    padding: '6px 12px',
                    borderRadius: 8,
                    border: '1px solid rgba(239, 68, 68, 0.4)',
                    background: '#EF4444',
                    color: '#FFFFFF',
                    fontSize: '0.74rem',
                    fontWeight: 700,
                    cursor: 'pointer',
                  }}
                >
                  <Trash2 size={13} />
                  <span>Remove All Out of Stock</span>
                </button>
              </div>
            )}
            <div style={{ background: 'var(--bg-card)', borderRadius: 16, border: `1px solid var(--border)`, overflow: 'hidden', boxShadow: isDark ? 'none' : '0 4px 20px rgba(0, 0, 0, 0.03)' }}>
              <ul style={{ listStyle: 'none', padding: 0, margin: 0 }}>
                <AnimatePresence>
                  {validCartItems.map((item, idx) => {
                    const uniqueKey = item.variantKey || `${item.product._id}-${item.size || 'none'}-${item.colorVariantId || 'none'}`;
                    const isLast = idx === validCartItems.length - 1;
                    const stock = resolveStock(item.product, item.size, {
                      _id: item.colorVariantId,
                      colorName: item.colorName,
                    });
                    const isOutOfStock = !stock.isAvailable || item.stockStatus?.isAvailable === false;
                    const maxStock = stock.isStockTracked ? stock.availableStock : (typeof item.stockStatus?.availableStock === 'number' ? item.stockStatus.availableStock : Infinity);
                    const isMaxReached = typeof maxStock === 'number' && isFinite(maxStock) && item.quantity >= maxStock;
                    const packagingLabel = item.packagingType || item.product?.packagingType
                      ? `${item.packagingQuantity || item.product?.packagingQuantity || 1} ${item.packagingType || item.product?.packagingType}`
                      : (item.pieceCount ? `${item.pieceCount} Pieces` : null);

                    const cartItemImage = (() => {
                      if (item.colorVariantImage) return item.colorVariantImage;
                      if (item.colorVariantId && Array.isArray(item.product?.colorVariants)) {
                        const cVar = item.product.colorVariants.find(
                          (cv) => cv._id?.toString() === item.colorVariantId?.toString()
                        );
                        if (cVar?.images?.[0]?.url) return cVar.images[0].url;
                      }
                      if (item.colorName && Array.isArray(item.product?.colorVariants)) {
                        const cVar = item.product.colorVariants.find(
                          (cv) => cv.colorName?.toLowerCase() === item.colorName?.toLowerCase()
                        );
                        if (cVar?.images?.[0]?.url) return cVar.images[0].url;
                      }
                      return item.product?.images?.[0]?.url || item.product?.image || null;
                    })();

                    return (
                      <motion.li
                        key={uniqueKey}
                        layout initial={{ opacity: 0, y: 10 }} animate={{ opacity: 1, y: 0 }} exit={{ opacity: 0, height: 0 }}
                        className="cart-item-row"
                        style={{
                          padding: '12px 14px',
                          display: 'flex',
                          flexDirection: 'column',
                          gap: 9,
                          borderBottom: isLast ? 'none' : `1px solid var(--border)`,
                          background: isOutOfStock ? 'rgba(239, 68, 68, 0.04)' : 'transparent',
                        }}
                      >
                        <div style={{ display: 'flex', gap: 12, alignItems: 'center', width: '100%' }}>
                          {/* Compact Thumbnail */}
                          <Link
                            to={getProductUrl(item.product)}
                            className="cart-item-thumb-box"
                            style={{
                              width: 56,
                              height: 64,
                              borderRadius: 8,
                              background: 'var(--bg-secondary)',
                              overflow: 'hidden',
                              flexShrink: 0,
                              display: 'flex',
                              alignItems: 'center',
                              justifyContent: 'center',
                              textDecoration: 'none',
                              position: 'relative',
                            }}
                          >
                            <img
                              src={cartItemImage ? optimizeImageUrl(cartItemImage, 400) : logoImg}
                              alt={formatProductName(item.product.name)}
                              loading="lazy"
                              onError={(e) => {
                                e.currentTarget.onerror = null;
                                e.currentTarget.src = logoImg;
                                e.currentTarget.style.objectFit = 'contain';
                                e.currentTarget.style.padding = '6px';
                              }}
                              style={{
                                width: '100%',
                                height: '100%',
                                objectFit: cartItemImage ? 'cover' : 'contain',
                                padding: cartItemImage ? 0 : '6px',
                                filter: isOutOfStock ? 'grayscale(0.8)' : 'none',
                              }}
                            />
                          </Link>

                          {/* Middle Info: Name, Price, Variations, Packaging */}
                          <div style={{ flex: 1, minWidth: 0 }}>
                            <Link
                              to={getProductUrl(item.product)}
                              style={{
                                fontSize: '0.82rem',
                                fontWeight: 600,
                                color: isOutOfStock ? 'var(--text-muted)' : 'var(--text)',
                                textDecoration: 'none',
                                display: '-webkit-box',
                                WebkitLineClamp: 2,
                                WebkitBoxOrient: 'vertical',
                                overflow: 'hidden',
                                textOverflow: 'ellipsis',
                                lineHeight: 1.24,
                                marginBottom: 3,
                              }}
                            >
                              {formatProductName(item.product.name)}
                            </Link>

                            {(() => {
                              const livePricing = resolveCartItemPricing(item.product, item);
                              const displayPrice = livePricing.price || item.price || item.product.price;
                              const displayOriginalPrice = livePricing.originalPrice || item.product.originalPrice;
                              return (
                                <div style={{ display: 'flex', alignItems: 'baseline', gap: 6, flexWrap: 'wrap' }}>
                                  <span style={{ fontSize: '0.94rem', fontWeight: 700, color: 'var(--text)', fontFamily: 'Outfit, sans-serif' }}>
                                    ₹{displayPrice}
                                  </span>
                                  {displayOriginalPrice > displayPrice && (
                                    <span style={{ fontSize: '0.76rem', color: 'var(--text-muted)', textDecoration: 'line-through' }}>
                                      ₹{displayOriginalPrice}
                                    </span>
                                  )}
                                  {(item.colorName || item.size || packagingLabel) && (
                                    <span style={{ fontSize: '0.68rem', color: 'var(--text-secondary)', background: 'var(--bg-secondary)', padding: '1px 5px', borderRadius: 4, whiteSpace: 'nowrap' }}>
                                      {[item.colorName, item.size ? `Size ${item.size}` : null, packagingLabel].filter(Boolean).join(' • ')}
                                    </span>
                                  )}
                                </div>
                              );
                            })()}
                          </div>

                          {/* Right: Quantity Stepper & Remove Trash Button */}
                          <div style={{ display: 'flex', alignItems: 'center', gap: 8, flexShrink: 0 }}>
                            <div style={{ display: 'flex', alignItems: 'center', border: `1px solid var(--border)`, borderRadius: 6, height: 28, width: 80, background: 'var(--bg)' }}>
                              <button
                                onClick={() => updateQuantity(item.variantKey || item.product._id, item.size, item.quantity - 1, item.pieceCount, item.colorVariantId)}
                                style={{ flex: 1, height: '100%', background: 'none', border: 'none', cursor: 'pointer', color: 'var(--text-secondary)', fontSize: '0.85rem' }}
                              >
                                -
                              </button>
                              <span style={{ flex: 1, textAlign: 'center', fontSize: '0.82rem', fontWeight: 600, color: 'var(--text)' }}>
                                {item.quantity}
                              </span>
                              <button
                                onClick={() => updateQuantity(item.variantKey || item.product._id, item.size, item.quantity + 1, item.pieceCount, item.colorVariantId)}
                                disabled={isOutOfStock || isMaxReached}
                                title={isMaxReached ? `Only ${maxStock} in stock` : isOutOfStock ? 'Item is out of stock' : 'Add one more'}
                                style={{
                                  flex: 1,
                                  height: '100%',
                                  background: 'none',
                                  border: 'none',
                                  cursor: isOutOfStock || isMaxReached ? 'not-allowed' : 'pointer',
                                  color: isOutOfStock || isMaxReached ? 'var(--text-muted)' : 'var(--text-secondary)',
                                  opacity: isOutOfStock || isMaxReached ? 0.35 : 1,
                                  fontSize: '0.85rem',
                                }}
                              >
                                +
                              </button>
                            </div>

                            <button 
                              onClick={() => removeFromCart(item.variantKey || item.product._id, item.size, item.pieceCount, item.colorVariantId)}
                              style={{
                                background: 'var(--bg-secondary)',
                                border: 'none',
                                borderRadius: 6,
                                cursor: 'pointer',
                                color: 'var(--text-muted)',
                                transition: 'all 0.2s',
                                display: 'flex',
                                alignItems: 'center',
                                justifyContent: 'center',
                                width: 28,
                                height: 28,
                              }}
                              onMouseEnter={e => { e.currentTarget.style.color = '#ef4444'; e.currentTarget.style.background = 'rgba(239,68,68,0.1)'; }}
                              onMouseLeave={e => { e.currentTarget.style.color = 'var(--text-muted)'; e.currentTarget.style.background = 'var(--bg-secondary)'; }}
                              title="Remove item"
                            >
                              <Trash2 size={14} />
                            </button>
                          </div>
                        </div>

                        {/* Full-width Out of Stock or Stock Limit Notice */}
                        {isOutOfStock ? (
                          <div
                            style={{
                              width: '100%',
                              boxSizing: 'border-box',
                              padding: '7px 12px',
                              borderRadius: 8,
                              background: 'rgba(239, 68, 68, 0.1)',
                              border: '1px solid rgba(239, 68, 68, 0.24)',
                              color: '#EF4444',
                              fontSize: '0.73rem',
                              fontWeight: 700,
                              display: 'flex',
                              alignItems: 'center',
                              justifyContent: 'space-between',
                              gap: 8,
                            }}
                          >
                            <span>⚠️ Out of Stock — Please remove to checkout</span>
                            <button
                              type="button"
                              onClick={() => removeFromCart(item.variantKey || item.product._id, item.size, item.pieceCount, item.colorVariantId)}
                              style={{
                                background: 'none',
                                border: 'none',
                                padding: 0,
                                color: '#DC2626',
                                fontSize: '0.72rem',
                                fontWeight: 700,
                                textDecoration: 'underline',
                                cursor: 'pointer',
                                flexShrink: 0,
                              }}
                            >
                              Remove
                            </button>
                          </div>
                        ) : isMaxReached ? (
                          <div
                            style={{
                              width: '100%',
                              boxSizing: 'border-box',
                              padding: '5px 10px',
                              borderRadius: 7,
                              background: 'rgba(245, 158, 11, 0.1)',
                              color: '#D97706',
                              fontSize: '0.7rem',
                              fontWeight: 600,
                            }}
                          >
                            Maximum available stock reached ({maxStock} left)
                          </div>
                        ) : null}
                      </motion.li>
                    );
                  })}
                </AnimatePresence>
              </ul>
            </div>
            
            <div style={{ display: 'flex', justifyContent: 'center', marginTop: 14 }}>
              <button
                type="button"
                onClick={handleContinueShopping}
                style={{
                  display: 'inline-flex', alignItems: 'center', justifyContent: 'center', gap: 8,
                  color: 'var(--text-secondary)', fontSize: '0.8rem', fontWeight: 600,
                  textTransform: 'uppercase', letterSpacing: '0.06em',
                  padding: '8px 22px',
                  borderRadius: 999,
                  background: 'var(--bg-secondary)',
                  border: '1px solid var(--border)',
                  cursor: 'pointer',
                  transition: 'all 0.18s ease',
                }}
                onMouseEnter={(e) => {
                  e.currentTarget.style.borderColor = 'var(--accent, #C4386C)';
                  e.currentTarget.style.color = 'var(--accent, #C4386C)';
                }}
                onMouseLeave={(e) => {
                  e.currentTarget.style.borderColor = 'var(--border)';
                  e.currentTarget.style.color = 'var(--text-secondary)';
                }}
              >
                <ArrowLeft size={14} /> <span>Continue Shopping</span>
              </button>
            </div>
          </div>

          {/* Order Summary */}
          <div style={{ flex: '1 1 320px', maxWidth: 420 }}>
            <div
              style={{
                background: 'var(--bg-card)',
                borderRadius: 16,
                border: '1px solid var(--border)',
                padding: '18px 20px',
                position: 'sticky',
                top: 96,
              }}
            >
              <h2
                style={{
                  fontSize: '0.92rem',
                  fontWeight: 700,
                  color: 'var(--text)',
                  textTransform: 'uppercase',
                  letterSpacing: '0.08em',
                  margin: '0 0 14px',
                  borderBottom: '1px solid var(--border)',
                  paddingBottom: 10,
                }}
              >
                Order Summary
              </h2>
              
              <div
                style={{
                  display: 'flex',
                  flexDirection: 'column',
                  gap: 10,
                  borderBottom: '1px solid var(--border)',
                  paddingBottom: 12,
                  marginBottom: 12,
                }}
              >
                <div style={{ display: 'flex', justifyContent: 'space-between', fontSize: '0.84rem', color: 'var(--text-secondary)' }}>
                  <span>Subtotal</span>
                  <span style={{ fontWeight: 600, color: 'var(--text)' }}>₹{getCartTotal()}</span>
                </div>
                <div style={{ display: 'flex', justifyContent: 'space-between', fontSize: '0.84rem', color: 'var(--text-secondary)' }}>
                  <span>Shipping</span>
                  <span style={{ fontSize: '0.74rem', fontWeight: 500, color: 'var(--text-secondary)' }}>Calculated at checkout</span>
                </div>
              </div>

              <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 16 }}>
                <span style={{ fontSize: '0.88rem', fontWeight: 700, color: 'var(--text)', textTransform: 'uppercase', letterSpacing: '0.08em' }}>Total</span>
                <span style={{ fontSize: '1.4rem', fontWeight: 800, color: 'var(--text)', fontFamily: 'Outfit, sans-serif' }}>₹{getCartTotal()}</span>
              </div>

              {hasOutOfStockItems && (
                <div
                  style={{
                    padding: '10px 12px',
                    borderRadius: 10,
                    background: 'rgba(239, 68, 68, 0.1)',
                    border: '1px solid rgba(239, 68, 68, 0.35)',
                    color: '#EF4444',
                    fontSize: '0.76rem',
                    marginBottom: 14,
                    lineHeight: 1.45,
                    display: 'flex',
                    flexDirection: 'column',
                    gap: 8,
                  }}
                >
                  <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
                    <AlertCircle size={16} style={{ flexShrink: 0 }} />
                    <span>Some items are out of stock. Please remove them before checkout.</span>
                  </div>
                  <button
                    type="button"
                    onClick={handleRemoveAllOutOfStock}
                    style={{
                      alignSelf: 'flex-start',
                      display: 'inline-flex',
                      alignItems: 'center',
                      gap: 5,
                      padding: '5px 11px',
                      borderRadius: 7,
                      border: 'none',
                      background: '#EF4444',
                      color: '#FFFFFF',
                      fontSize: '0.72rem',
                      fontWeight: 700,
                      cursor: 'pointer',
                    }}
                  >
                    <Trash2 size={12} />
                    <span>Remove All Out of Stock</span>
                  </button>
                </div>
              )}

              <button 
                onClick={handleCheckout}
                disabled={hasOutOfStockItems}
                style={{
                  width: '100%',
                  padding: '12px 18px',
                  background: hasOutOfStockItems ? '#374151' : 'var(--accent-gradient)',
                  color: hasOutOfStockItems ? '#9CA3AF' : 'white',
                  border: 'none',
                  borderRadius: 10,
                  fontSize: '0.82rem',
                  fontWeight: 700,
                  textTransform: 'uppercase',
                  letterSpacing: '0.08em',
                  cursor: hasOutOfStockItems ? 'not-allowed' : 'pointer',
                  display: 'flex',
                  alignItems: 'center',
                  justifyContent: 'center',
                  gap: 8,
                  opacity: hasOutOfStockItems ? 0.7 : 1,
                  transition: 'transform 0.2s, box-shadow 0.2s',
                  boxShadow: hasOutOfStockItems ? 'none' : '0 6px 20px rgba(196,56,108,0.28)',
                }}
                onMouseEnter={e => {
                  if (!hasOutOfStockItems) {
                    e.currentTarget.style.transform = 'translateY(-1px)';
                    e.currentTarget.style.boxShadow = '0 8px 24px rgba(196,56,108,0.38)';
                  }
                }}
                onMouseLeave={e => {
                  if (!hasOutOfStockItems) {
                    e.currentTarget.style.transform = 'none';
                    e.currentTarget.style.boxShadow = '0 6px 20px rgba(196,56,108,0.28)';
                  }
                }}
              >
                <span>{hasOutOfStockItems ? 'Resolve Out of Stock Items' : 'Proceed to Checkout'}</span>
                <ArrowRight size={15} />
              </button>

              <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'center', gap: 6, marginTop: 14, fontSize: '0.72rem', color: 'var(--text-muted)' }}>
                <Lock size={12} /> Secure Ordering &amp; Data Protection
              </div>
            </div>
          </div>
        </div>
        )}
      </div>

      <CheckoutLoginModal
        isOpen={showLoginModal}
        onClose={() => setShowLoginModal(false)}
        onSuccess={() => {
          setShowLoginModal(false);
          navigate('/checkout');
        }}
      />
    </div>
  );
};

export default Cart;
