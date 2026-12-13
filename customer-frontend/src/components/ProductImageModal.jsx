import React, { useState, useEffect, useCallback, useRef } from 'react';
import { motion, AnimatePresence } from 'framer-motion';
import { X, ChevronLeft, ChevronRight, ExternalLink, ArrowLeft, Check } from 'lucide-react';
import { Link } from 'react-router-dom';
import { optimizeImageUrl } from '../utils/cloudinary';
import { getProductUrl } from '../utils/urlHelper';
import { formatProductName } from '../utils/formatHelper';
import { useTheme } from '../context/ThemeContext';
import SwipeGalleryStage from './SwipeGalleryStage';

/**
 * ProductImageModal
 *
 * Enlarged product image popup gallery matching the wireframe layout:
 * - Top: Full-width image card (1:1 on Main Product, 3:4 on Complete Your Look).
 * - Middle: [<prev 1/9 next>] on left (or centered when view details is omitted);
 *   [view details] on right.
 * - Thumbnail Section (Enclosed Box matching wireframe):
 *   - Transparent background (no white card).
 *   - Line 1 of thumbnails (occupies full width, starts from left).
 *   - Divider line.
 *   - Line 2 of thumbnails (starts from left, aligns with line 1).
 *   - Divider line (if line 3 exists).
 *   - Line 3 of thumbnails (starts from left).
 *   - Omitted for single-image products (matching wireframe 2).
 *   - Scrollable vertically on a fixed height for 3+ rows.
 * - Bottom right: [Back with icon] fully visible on initial viewport without scrolling.
 */
const ProductImageModal = ({
  isOpen,
  onClose,
  product,
  images: overrideImages = null,
  initialIndex = 0,
  onImageChange = null,
  showViewDetails = true,
  aspectRatio = '1 / 1',
}) => {
  const { isDark } = useTheme();

  // Consolidate all available images (showcase + color variants if not provided via overrideImages)
  const images = React.useMemo(() => {
    if (overrideImages && overrideImages.length > 0) {
      return overrideImages;
    }
    const list = [];
    const seenUrls = new Set();
    if (Array.isArray(product?.images) && product.images.length > 0) {
      product.images.forEach((img, i) => {
        const u = typeof img === 'string' ? img : img?.url;
        if (u && !seenUrls.has(u)) {
          seenUrls.add(u);
          list.push(typeof img === 'object' ? img : { url: u, label: `Photo ${i + 1}` });
        }
      });
    } else if (product?.image && !seenUrls.has(product.image)) {
      seenUrls.add(product.image);
      list.push({ url: product.image, label: formatProductName(product.name) });
    }

    if (Array.isArray(product?.colorVariants)) {
      product.colorVariants.forEach((cv) => {
        if (Array.isArray(cv.images)) {
          cv.images.forEach((img, i) => {
            const u = typeof img === 'string' ? img : img?.url;
            if (u && !seenUrls.has(u)) {
              seenUrls.add(u);
              list.push({
                url: u,
                label: `${cv.colorName || 'Variant'} ${i > 0 ? `(${i + 1})` : ''}`.trim(),
                colorVariant: cv,
                type: 'color',
              });
            }
          });
        }
      });
    }

    return list;
  }, [overrideImages, product]);

  const [activeIndex, setActiveIndex] = useState(initialIndex || 0);
  const activeIndexRef = useRef(initialIndex || 0);
  const scrollYRef = useRef(0);
  const activeThumbRef = useRef(null);

  const updateActiveIndex = useCallback((newIndex) => {
    activeIndexRef.current = newIndex;
    setActiveIndex(newIndex);
    if (typeof onImageChange === 'function') {
      onImageChange(newIndex);
    }
  }, [onImageChange]);

  // Sync active index when opening or when initialIndex changes
  useEffect(() => {
    if (isOpen && typeof initialIndex === 'number' && initialIndex >= 0) {
      activeIndexRef.current = initialIndex;
      setActiveIndex(initialIndex);
    }
  }, [isOpen, initialIndex]);

  // Auto-scroll active thumbnail into view
  useEffect(() => {
    if (isOpen && activeThumbRef.current) {
      activeThumbRef.current.scrollIntoView({
        behavior: 'smooth',
        block: 'nearest',
        inline: 'center',
      });
    }
  }, [activeIndex, isOpen]);

  // Navigate next / previous
  const handleNext = useCallback(() => {
    if (images.length <= 1) return;
    const next = (activeIndexRef.current + 1) % images.length;
    updateActiveIndex(next);
  }, [images.length, updateActiveIndex]);

  const handlePrev = useCallback(() => {
    if (images.length <= 1) return;
    const prev = (activeIndexRef.current - 1 + images.length) % images.length;
    updateActiveIndex(prev);
  }, [images.length, updateActiveIndex]);

  const handleClose = useCallback(() => {
    if (typeof onImageChange === 'function') {
      onImageChange(activeIndexRef.current);
    }
    if (typeof onClose === 'function') {
      onClose(activeIndexRef.current);
    }
  }, [onClose, onImageChange]);

  // Scroll lock + Keyboard navigation + Scroll position restoration
  useEffect(() => {
    if (!isOpen) return;

    scrollYRef.current = window.scrollY || window.pageYOffset || 0;
    const originalOverflow = document.body.style.overflow;
    document.body.style.overflow = 'hidden';

    const handleKeyDown = (e) => {
      if (e.key === 'Escape') {
        handleClose();
      } else if (e.key === 'ArrowRight') {
        handleNext();
      } else if (e.key === 'ArrowLeft') {
        handlePrev();
      }
    };

    document.addEventListener('keydown', handleKeyDown);

    return () => {
      document.removeEventListener('keydown', handleKeyDown);
      document.body.style.overflow = originalOverflow || '';

      const savedY = scrollYRef.current;
      const html = document.documentElement;
      const prevBehavior = html.style.scrollBehavior;
      html.style.scrollBehavior = 'auto';
      try {
        window.scrollTo({ top: savedY, left: 0, behavior: 'instant' });
      } catch {
        window.scrollTo(0, savedY);
      }
      requestAnimationFrame(() => {
        html.style.scrollBehavior = prevBehavior;
      });
    };
  }, [isOpen, handleClose, handleNext, handlePrev]);

  // Image stage tap navigation (left side <45% = prev, right side >55% = next)
  const handleStageClick = useCallback((e) => {
    if (images.length <= 1) return;
    const rect = e.currentTarget.getBoundingClientRect();
    const clickX = e.clientX - rect.left;
    const ratio = clickX / rect.width;
    if (ratio < 0.45) {
      handlePrev();
    } else if (ratio > 0.55) {
      handleNext();
    }
  }, [images.length, handlePrev, handleNext]);

  const currentItem = images[activeIndex];
  const selectedColorVariant = typeof currentItem === 'object' ? currentItem?.colorVariant : null;
  const selectedColorName = selectedColorVariant?.colorName || '';
  const firstColorImg = selectedColorVariant?.images?.[0];
  const selectedColorThumbUrl = (typeof currentItem === 'object' ? currentItem?.url : null)
    || (typeof firstColorImg === 'string' ? firstColorImg : firstColorImg?.url);

  // Show thumbnail section only if product has multiple images (omitted for single-image products per wireframe)
  const showThumbnailSection = images.length > 1;

  const hasViewDetailsButton = Boolean(showViewDetails && product);
  const isPortraitMode = aspectRatio === '3 / 4' || aspectRatio === '9 / 16';

  return (
    <AnimatePresence>
      {isOpen && product && (
        <motion.div
          key="product-image-modal-backdrop"
          initial={{ opacity: 0 }}
          animate={{ opacity: 1 }}
          exit={{ opacity: 0 }}
          transition={{ duration: 0.22, ease: 'easeOut' }}
          className="product-image-modal-root"
          onClick={handleClose}
        >
          {/* Centered Modal Container */}
          <motion.div
            key="product-image-modal-card"
            initial={{ opacity: 0, scale: 0.96 }}
            animate={{ opacity: 1, scale: 1 }}
            exit={{ opacity: 0, scale: 0.96 }}
            transition={{ duration: 0.22, ease: [0.16, 1, 0.3, 1] }}
            className={`product-image-modal-card ${isPortraitMode ? 'is-portrait-card' : ''}`}
            onClick={(e) => e.stopPropagation()}
          >
            {/* Header: Product Name (Brand Color + Complete Your Look sizing), Selected Color & Close Button */}
            <div className="product-image-modal-header">
              <div className="product-image-modal-title-group">
                <h3 className="product-image-modal-title">
                  {formatProductName(product.name)}
                </h3>
                {selectedColorName && (
                  <span
                    className="product-image-modal-color-pill"
                    style={{
                      display: 'inline-flex',
                      alignItems: 'center',
                      gap: 6,
                      fontSize: '0.75rem',
                      fontWeight: 700,
                      color: 'var(--text)',
                      background: isDark ? 'rgba(255, 255, 255, 0.08)' : 'rgba(26, 17, 24, 0.05)',
                      border: '1px solid var(--border)',
                      padding: '2px 8px 2px 4px',
                      borderRadius: 999,
                      textTransform: 'capitalize',
                      whiteSpace: 'nowrap',
                    }}
                  >
                    <div
                      aria-hidden="true"
                      style={{
                        width: 16,
                        height: 16,
                        borderRadius: '50%',
                        overflow: 'hidden',
                        background: selectedColorVariant?.colorCode || 'var(--accent, #C4386C)',
                        border: '1px solid rgba(0, 0, 0, 0.15)',
                        flexShrink: 0,
                      }}
                    >
                      {selectedColorThumbUrl ? (
                        <img
                          src={optimizeImageUrl(selectedColorThumbUrl, 200)}
                          alt=""
                          width={16}
                          height={16}
                          loading="lazy"
                          decoding="async"
                          style={{ width: '100%', height: '100%', objectFit: 'cover', display: 'block' }}
                        />
                      ) : null}
                    </div>
                    <span
                      style={{
                        whiteSpace: 'nowrap',
                        overflow: 'hidden',
                        textOverflow: 'ellipsis',
                      }}
                    >
                      {selectedColorName}
                    </span>
                  </span>
                )}
              </div>

              {/* Close Button */}
              <button
                type="button"
                onClick={handleClose}
                aria-label="Close image popup"
                className="product-image-modal-close-btn"
              >
                <X size={18} />
              </button>
            </div>

            {/* Main Image Stage (GPU Swipe + Dots) */}
            <SwipeGalleryStage
              className={`product-image-modal-stage ${isPortraitMode ? 'is-portrait-stage' : 'is-square-stage'}`}
              images={images}
              activeIndex={activeIndex}
              onIndexChange={updateActiveIndex}
              onStageClick={handleStageClick}
              alt={`${formatProductName(product.name)} enlarged preview`}
              imageWidth={1600}
              priority
              borderRadius={14}
              showDotsBackground={false}
              dotsBottom={4}
            />

            {/* Controls Row: [<prev 1/9 next>] and [view details] side-by-side, or centered if no view details */}
            <div
              className="modal-controls-row"
              style={{
                justifyContent: hasViewDetailsButton ? 'space-between' : 'center',
              }}
            >
              <div
                className="modal-nav-capsule"
                style={{
                  margin: hasViewDetailsButton ? '0' : '0 auto',
                }}
              >
                <button
                  type="button"
                  onClick={(e) => {
                    e.stopPropagation();
                    handlePrev();
                  }}
                  disabled={images.length <= 1}
                  className="modal-nav-capsule-btn"
                  aria-label="Previous image"
                >
                  <ChevronLeft size={14} />
                  <span>Prev</span>
                </button>

                <span className="modal-nav-capsule-count">
                  {images.length > 0 ? `${activeIndex + 1} / ${images.length}` : '1 / 1'}
                </span>

                <button
                  type="button"
                  onClick={(e) => {
                    e.stopPropagation();
                    handleNext();
                  }}
                  disabled={images.length <= 1}
                  className="modal-nav-capsule-btn"
                  aria-label="Next image"
                >
                  <span>Next</span>
                  <ChevronRight size={14} />
                </button>
              </div>

              {hasViewDetailsButton && (
                <Link
                  to={getProductUrl(product)}
                  onClick={handleClose}
                  className="modal-view-details-btn"
                >
                  <span>View Details</span>
                  <ExternalLink size={13} />
                </Link>
              )}
            </div>

            {/* Thumbnail Section: Identical card style to Product Detail & Complete Your Look, responsive count & fixed height per device */}
            {showThumbnailSection && (
              <div className="modal-thumbnail-section">
                <div className="modal-thumbnail-grid">
                  {images.map((item, globalIdx) => {
                    const imgUrl = typeof item === 'string' ? item : item?.url;
                    const isThumbActive = globalIdx === activeIndex;
                    const rawLabel = typeof item === 'object'
                      ? (item?.colorVariant?.colorName || item?.label || `Photo ${globalIdx + 1}`)
                      : `Photo ${globalIdx + 1}`;
                    const thumbLabel = rawLabel.replace(/^Showcase Photo\s*/i, 'Photo ') || `Photo ${globalIdx + 1}`;
                    const swatchCode = typeof item === 'object' ? item?.colorVariant?.colorCode : null;

                    return (
                      <button
                        key={item?.id || imgUrl || globalIdx}
                        ref={isThumbActive ? activeThumbRef : null}
                        type="button"
                        onClick={(e) => {
                          e.stopPropagation();
                          updateActiveIndex(globalIdx);
                        }}
                        aria-label={`Select ${thumbLabel}`}
                        aria-pressed={isThumbActive}
                        title={thumbLabel}
                        className={`modal-thumb-card ${isThumbActive ? 'is-selected' : ''}`}
                        style={{
                          position: 'relative',
                          display: 'flex',
                          flexDirection: 'column',
                          alignItems: 'center',
                          width: '100%',
                          padding: '4px 3px 5px',
                          borderRadius: 10,
                          border: isThumbActive
                            ? '2px solid var(--accent, #C4386C)'
                            : '1px solid var(--border)',
                          background: isThumbActive
                            ? isDark
                              ? 'rgba(196,56,108,0.18)'
                              : 'rgba(196,56,108,0.06)'
                            : isDark
                            ? 'rgba(255,255,255,0.03)'
                            : '#FFFFFF',
                          boxShadow: isThumbActive ? '0 3px 12px rgba(196,56,108,0.25)' : 'none',
                          cursor: 'pointer',
                          transition: 'border-color 0.16s ease, box-shadow 0.16s ease, transform 0.14s ease',
                          userSelect: 'none',
                          boxSizing: 'border-box',
                        }}
                      >
                        {/* Selected Checkmark Badge matching ColorVariationSelector */}
                        {isThumbActive && (
                          <span
                            style={{
                              position: 'absolute',
                              top: 3,
                              right: 3,
                              width: 15,
                              height: 15,
                              borderRadius: '50%',
                              background: 'var(--accent, #C4386C)',
                              display: 'flex',
                              alignItems: 'center',
                              justifyContent: 'center',
                              zIndex: 2,
                              boxShadow: '0 2px 6px rgba(196,56,108,0.4)',
                            }}
                          >
                            <Check size={10} color="#FFFFFF" strokeWidth={3} />
                          </span>
                        )}

                        {/* Square Thumbnail Image Box matching ColorVariationSelector */}
                        <div
                          style={{
                            width: '100%',
                            aspectRatio: '1 / 1',
                            borderRadius: 7,
                            overflow: 'hidden',
                            background: swatchCode || (isDark ? 'rgba(255,255,255,0.04)' : '#FAF6EE'),
                            border: 'none',
                            position: 'relative',
                            flexShrink: 0,
                            marginBottom: 4,
                          }}
                        >
                          <img
                            src={optimizeImageUrl(imgUrl, 400)}
                            alt={thumbLabel}
                            loading="lazy"
                            decoding="async"
                            style={{
                              width: '100%',
                              height: '100%',
                              objectFit: 'cover',
                              display: 'block',
                            }}
                          />
                        </div>

                        {/* Label matching ColorVariationSelector */}
                        <span
                          style={{
                            fontSize: '0.66rem',
                            fontWeight: isThumbActive ? 700 : 500,
                            color: isThumbActive ? 'var(--accent, #C4386C)' : 'var(--text)',
                            whiteSpace: 'nowrap',
                            overflow: 'hidden',
                            textOverflow: 'ellipsis',
                            maxWidth: '100%',
                            padding: '0 1px',
                            textAlign: 'center',
                            lineHeight: 1.15,
                            textTransform: 'capitalize',
                          }}
                        >
                          {thumbLabel}
                        </span>
                      </button>
                    );
                  })}
                </div>
              </div>
            )}

            {/* Footer Row: Back Action on right matching wireframe */}
            <div
              className="modal-footer-row"
              style={{
                justifyContent: 'flex-end',
                alignItems: 'center',
              }}
            >
              <button
                type="button"
                onClick={handleClose}
                className="modal-back-btn"
                aria-label="Back to page"
              >
                <ArrowLeft size={15} />
                <span>Back</span>
              </button>
            </div>

            <style>{`
              .product-image-modal-root {
                position: fixed;
                inset: 0;
                z-index: 9999;
                display: flex;
                align-items: center;
                justify-content: center;
                background: ${isDark ? 'rgba(10, 10, 16, 0.92)' : 'rgba(253, 250, 245, 0.94)'};
                backdrop-filter: blur(4px);
                -webkit-backdrop-filter: blur(4px);
                user-select: none;
                padding: 14px;
                box-sizing: border-box;
                overflow-y: auto;
                -webkit-overflow-scrolling: touch;
              }

              .product-image-modal-card {
                position: relative;
                width: 100%;
                max-width: 480px;
                display: flex;
                flex-direction: column;
                align-items: center;
                margin: auto;
                box-sizing: border-box;
                transform: none !important;
              }

              .product-image-modal-header {
                width: 100%;
                display: flex;
                align-items: center;
                justify-content: space-between;
                margin-bottom: 6px;
                padding: 0 2px;
                box-sizing: border-box;
              }

              .product-image-modal-title-group {
                min-width: 0;
                flex: 1 1 auto;
                padding-right: 10px;
                display: flex;
                align-items: center;
                gap: 8px;
                flex-wrap: wrap;
              }

              .product-image-modal-color-pill {
                flex-shrink: 0;
              }

              .product-image-modal-title {
                font-family: "Cormorant Garamond", Georgia, serif;
                font-size: clamp(1.52rem, 3.2vw, 2.05rem);
                font-weight: 800;
                margin: 0;
                color: var(--accent, #C4386C);
                background: linear-gradient(110deg, var(--accent, #C4386C) 0%, #d13b91 45%, var(--accent, #C4386C) 100%);
                -webkit-background-clip: text;
                background-clip: text;
                -webkit-text-fill-color: transparent;
                line-height: 1.15;
                max-width: 100%;
              }

              @media (max-width: 768px) {
                .product-image-modal-title-group {
                  flex-wrap: nowrap;
                  gap: 6px;
                  padding-right: 8px;
                  overflow: hidden;
                }

                .product-image-modal-title {
                  font-size: clamp(1.12rem, 4.4vw, 1.34rem);
                  line-height: 1.15;
                  white-space: nowrap;
                  overflow: hidden;
                  text-overflow: ellipsis;
                  min-width: 0;
                  flex: 0 1 auto;
                }

                .product-image-modal-color-pill {
                  flex: 0 1 auto;
                  min-width: 0;
                  max-width: 48%;
                  overflow: hidden;
                }
              }

              .product-image-modal-close-btn {
                width: 32px;
                height: 32px;
                border-radius: 50%;
                background: ${isDark ? 'rgba(255, 255, 255, 0.1)' : 'rgba(26, 17, 24, 0.06)'};
                border: 1px solid var(--border);
                color: var(--text);
                display: flex;
                align-items: center;
                justify-content: center;
                cursor: pointer;
                transition: all 0.2s ease;
                flex-shrink: 0;
              }

              .product-image-modal-close-btn:hover {
                background: var(--accent, #C4386C);
                color: #FFFFFF;
                border-color: var(--accent, #C4386C);
                transform: scale(1.08);
              }

              /* Full-Width Image Card */
              .product-image-modal-stage {
                position: relative;
                display: flex;
                align-items: center;
                justify-content: center;
                width: 100%;
                flex-shrink: 0;
                border-radius: 14px;
                overflow: hidden;
                background: ${isDark ? '#14141e' : '#f7f4ee'};
                box-shadow: 0 8px 24px rgba(0, 0, 0, 0.16);
                cursor: pointer;
              }

              .product-image-modal-stage.is-square-stage {
                height: 420px;
                aspect-ratio: unset;
              }

              .product-image-modal-stage.is-portrait-stage {
                height: 435px;
                aspect-ratio: unset;
              }

              /* Carousel Dot Indicators on Main Image Stage */
              .modal-stage-dots {
                position: absolute;
                bottom: 12px;
                left: 50%;
                transform: translateX(-50%);
                display: flex;
                align-items: center;
                gap: 6px;
                z-index: 5;
                padding: 4px 10px;
                border-radius: 999px;
                background: rgba(15, 12, 18, 0.45);
                backdrop-filter: blur(8px);
                -webkit-backdrop-filter: blur(8px);
                border: 1px solid rgba(255, 255, 255, 0.2);
                pointer-events: auto;
              }

              .modal-stage-dot-btn {
                width: 6px;
                height: 6px;
                border-radius: 999px;
                background: rgba(255, 255, 255, 0.65);
                border: none;
                padding: 0;
                cursor: pointer;
                transition: all 0.25s ease;
              }

              .modal-stage-dot-btn.is-active {
                width: 20px;
                background: var(--accent, #C4386C);
                box-shadow: 0 0 8px rgba(196, 56, 108, 0.7);
              }

              .product-image-modal-img {
                display: block;
                width: 100%;
                height: 100%;
                object-fit: cover;
                border-radius: 14px;
              }

              /* Controls Row */
              .modal-controls-row {
                display: flex;
                align-items: center;
                width: 100%;
                margin-top: 8px;
                gap: 10px;
                box-sizing: border-box;
              }

              /* Nav Capsule Navigator: <prev 1/9 next> */
              .modal-nav-capsule {
                display: inline-flex;
                align-items: center;
                gap: 4px;
                background: ${isDark ? 'rgba(255, 255, 255, 0.08)' : 'rgba(26, 17, 24, 0.05)'};
                border: 1.5px solid var(--border);
                border-radius: 8px;
                padding: 3px 6px;
                user-select: none;
                box-shadow: 0 2px 8px rgba(0, 0, 0, 0.04);
              }

              .modal-nav-capsule-btn {
                display: inline-flex;
                align-items: center;
                gap: 3px;
                background: transparent;
                border: none;
                color: var(--text);
                font-size: 0.78rem;
                font-weight: 600;
                cursor: pointer;
                padding: 4px 8px;
                border-radius: 6px;
                transition: all 0.15s ease;
              }

              .modal-nav-capsule-btn:not(:disabled):hover {
                background: var(--accent, #C4386C);
                color: #FFFFFF;
              }

              .modal-nav-capsule-btn:disabled {
                opacity: 0.35;
                cursor: not-allowed;
              }

              .modal-nav-capsule-count {
                font-size: 0.78rem;
                font-weight: 700;
                color: var(--text);
                padding: 0 5px;
                letter-spacing: 0.02em;
              }

              /* Fixed-Height Scrollable Box for Thumbnail Cards (at least 2 full rows visible per device) */
              .modal-thumbnail-section {
                width: 100%;
                height: 176px;
                flex-shrink: 0;
                background: transparent;
                border: 1.5px solid var(--border);
                border-radius: 12px;
                padding: 7px;
                margin-top: 8px;
                box-sizing: border-box;
                overflow-y: auto;
                overflow-x: hidden;
                -webkit-overflow-scrolling: touch;
                scrollbar-width: thin;
                scrollbar-color: rgba(196, 56, 108, 0.35) transparent;
              }

              .modal-thumbnail-section::-webkit-scrollbar {
                width: 5px;
              }

              .modal-thumbnail-section::-webkit-scrollbar-thumb {
                background: rgba(196, 56, 108, 0.35);
                border-radius: 999px;
              }

              .modal-thumbnail-grid {
                display: grid;
                grid-template-columns: repeat(4, minmax(0, 1fr));
                gap: 5px;
                width: 100%;
                box-sizing: border-box;
                align-items: start;
              }

              .modal-thumb-card:hover {
                border-color: rgba(196, 56, 108, 0.55) !important;
                transform: translateY(-1px);
              }

              @media (min-width: 340px) {
                .modal-thumbnail-section {
                  height: 184px;
                }
                .modal-thumbnail-grid {
                  grid-template-columns: repeat(5, minmax(0, 1fr));
                  gap: 6px;
                }
              }

              @media (min-width: 480px) {
                .modal-thumbnail-section {
                  height: 204px;
                }
                .modal-thumbnail-grid {
                  grid-template-columns: repeat(5, minmax(0, 1fr));
                  gap: 7px;
                }
              }

              @media (min-width: 640px) {
                .product-image-modal-card {
                  max-width: 540px;
                }
                .product-image-modal-stage.is-square-stage {
                  height: 500px;
                }
                .product-image-modal-stage.is-portrait-stage {
                  height: 515px;
                }
                .modal-thumbnail-section {
                  height: 118px;
                }
                .modal-thumbnail-grid {
                  grid-template-columns: repeat(6, minmax(0, 1fr));
                  gap: 8px;
                }
              }

              @media (min-width: 1024px) {
                .product-image-modal-card {
                  max-width: 600px;
                }
                .product-image-modal-stage.is-square-stage {
                  height: 530px;
                }
                .product-image-modal-stage.is-portrait-stage {
                  height: 545px;
                }
                .modal-thumbnail-section {
                  height: 116px;
                }
                .modal-thumbnail-grid {
                  grid-template-columns: repeat(7, minmax(0, 1fr));
                  gap: 8px;
                }
              }

              /* Footer Row: View Details (left) and Back (right) */
              .modal-footer-row {
                display: flex;
                align-items: center;
                width: 100%;
                margin-top: 8px;
                padding: 4px 2px 0;
                box-sizing: border-box;
                flex-shrink: 0;
              }

              .modal-view-details-btn {
                display: inline-flex;
                align-items: center;
                gap: 6px;
                color: #FFFFFF;
                font-size: 0.80rem;
                font-weight: 700;
                text-decoration: none;
                padding: 6px 14px;
                border-radius: 8px;
                background: var(--accent-gradient, linear-gradient(135deg, #C4386C, #8A2BE2));
                box-shadow: 0 3px 12px rgba(196, 56, 108, 0.32);
                border: none;
                transition: all 0.2s ease;
                white-space: nowrap;
              }

              .modal-view-details-btn:hover {
                transform: translateY(-1px);
                box-shadow: 0 5px 16px rgba(196, 56, 108, 0.45);
              }

              .modal-back-btn {
                display: inline-flex;
                align-items: center;
                gap: 6px;
                background: transparent;
                border: none;
                cursor: pointer;
                font-family: inherit;
                font-size: 0.84rem;
                font-weight: 700;
                color: var(--text-secondary);
                padding: 4px 8px;
                border-radius: 6px;
                transition: all 0.18s ease;
              }

              .modal-back-btn:hover {
                color: var(--accent, #C4386C);
                background: ${isDark ? 'rgba(196, 56, 108, 0.16)' : 'rgba(196, 56, 108, 0.08)'};
                transform: translateX(-3px);
              }

              @media (max-width: 778px) {
                .product-image-modal-root {
                  padding: 12px;
                  height: 100vh;
                  height: 100dvh;
                  overflow-y: auto;
                }
                .product-image-modal-card {
                  margin: auto;
                  max-height: calc(100vh - 24px);
                  max-height: calc(100dvh - 24px);
                }
                .product-image-modal-header {
                  margin-bottom: 5px;
                  flex-shrink: 0;
                }
                .modal-controls-row {
                  margin-top: 6px;
                  flex-shrink: 0;
                }
                .modal-thumbnail-section {
                  height: 164px;
                  margin-top: 6px;
                  flex-shrink: 0;
                }
                .modal-footer-row {
                  margin-top: 4px;
                  padding-top: 2px;
                  flex-shrink: 0;
                }
                .product-image-modal-stage.is-square-stage {
                  height: min(400px, calc(100vh - 306px));
                  height: min(400px, calc(100dvh - 306px));
                  min-height: 220px;
                  flex-shrink: 1;
                }
                .product-image-modal-stage.is-portrait-stage {
                  height: min(415px, calc(100vh - 306px));
                  height: min(415px, calc(100dvh - 306px));
                  min-height: 220px;
                  flex-shrink: 1;
                }
              }

              @media (min-width: 480px) and (max-width: 639px) {
                .modal-thumbnail-section {
                  height: 176px;
                }
                .product-image-modal-stage.is-square-stage {
                  height: min(400px, calc(100vh - 318px));
                  height: min(400px, calc(100dvh - 318px));
                }
                .product-image-modal-stage.is-portrait-stage {
                  height: min(415px, calc(100vh - 318px));
                  height: min(415px, calc(100dvh - 318px));
                }
              }

              @media (min-width: 640px) and (max-width: 778px) {
                .modal-thumbnail-section {
                  height: 116px;
                }
                .product-image-modal-stage.is-square-stage {
                  height: min(480px, calc(100vh - 258px));
                  height: min(480px, calc(100dvh - 258px));
                }
                .product-image-modal-stage.is-portrait-stage {
                  height: min(495px, calc(100vh - 258px));
                  height: min(495px, calc(100dvh - 258px));
                }
              }

              @media (min-width: 779px) {
                .product-image-modal-root {
                  padding: 12px 20px;
                  overflow: hidden;
                  height: 100vh;
                  height: 100dvh;
                }
                .product-image-modal-card {
                  margin: 0 auto;
                  height: 100%;
                  max-height: calc(100vh - 24px);
                  max-height: calc(100dvh - 24px);
                  justify-content: center;
                }
                .product-image-modal-header,
                .modal-controls-row,
                .modal-thumbnail-section,
                .modal-footer-row {
                  flex-shrink: 0;
                }
                .product-image-modal-stage.is-square-stage {
                  height: min(530px, calc(100vh - 268px));
                  height: min(530px, calc(100dvh - 268px));
                  min-height: 280px;
                  flex-shrink: 1;
                }
                .product-image-modal-stage.is-portrait-stage {
                  height: min(545px, calc(100vh - 268px));
                  height: min(545px, calc(100dvh - 268px));
                  min-height: 280px;
                  flex-shrink: 1;
                }
              }

              @media (max-width: 480px) {
                .modal-nav-capsule-btn {
                  font-size: 0.74rem;
                  padding: 3px 6px;
                }
                .modal-nav-capsule-count {
                  font-size: 0.74rem;
                  padding: 0 4px;
                }
                .modal-view-details-btn {
                  font-size: 0.74rem;
                  padding: 5px 12px;
                }
                .modal-back-btn {
                  font-size: 0.80rem;
                  padding: 3px 6px;
                }
              }
            `}</style>
          </motion.div>
        </motion.div>
      )}
    </AnimatePresence>
  );
};

export default ProductImageModal;
