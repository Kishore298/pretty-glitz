import React, { useState, useRef, useEffect, useCallback } from 'react';
import { optimizeImageUrl, getResponsiveImageSrcSet } from '../utils/cloudinary';
import logoImg from '../assets/pretty-glitz-logo.webp';

/**
 * SwipeGalleryStage
 *
 * GPU-accelerated horizontal swipe image gallery with:
 * - Zero React re-renders during finger drag (uses refs + direct translate3d transform)
 * - Automatic vertical vs horizontal scroll intent detection
 * - Fast-flick velocity threshold + smooth wrap-around transitions
 * - Preloading of adjacent images for instant zero-flicker swipes
 * - Clickable dot indicators visible on ALL device widths
 */
const SwipeGalleryStage = ({
  images = [],
  activeIndex = 0,
  onIndexChange,
  onStageClick,
  alt = 'Product image',
  imageWidth = 1600,
  sizes = '(max-width: 768px) 100vw, 660px',
  priority = false,
  borderRadius = 0,
  hasCornerButton = false,
  showDotsBackground = false,
  className = '',
  style = {},
  children,
}) => {
  const containerRef = useRef(null);
  const trackRef = useRef(null);
  const dotsRowRef = useRef(null);
  const activeDotRef = useRef(null);

  // Gesture state kept entirely in refs so touchmove runs at 60/120fps with zero React re-renders
  const gestureRef = useRef({
    active: false,
    startX: 0,
    startY: 0,
    lastX: 0,
    startTime: 0,
    lock: null, // 'horizontal' | 'vertical' | null
    moved: false,
    rafId: null,
    currentOffset: 0,
  });

  const safeCount = images.length;
  const clampedIndex = safeCount > 0 ? Math.max(0, Math.min(activeIndex, safeCount - 1)) : 0;
  const prevIndexRef = useRef(clampedIndex);
  const crossfadeTimerRef = useRef(null);
  const [crossfadeOverlay, setCrossfadeOverlay] = useState(null);

  // Keep track synced to clampedIndex whenever index changes externally.
  // For adjacent steps (|delta| <= 1), animate GPU translate3d slide.
  // For multi-slide jumps (e.g. clicking a color swatch), snap track + crossfade smoothly.
  useEffect(() => {
    const track = trackRef.current;
    const prevIdx = prevIndexRef.current;
    const delta = Math.abs(clampedIndex - prevIdx);
    prevIndexRef.current = clampedIndex;

    if (!track) return;

    if (delta > 1) {
      const prevItem = images[prevIdx];
      const prevRawUrl = typeof prevItem === 'string' ? prevItem : prevItem?.url;
      const isPrevLogo = !prevRawUrl || (typeof prevRawUrl === 'string' && (prevRawUrl === logoImg || prevRawUrl.includes('pretty-glitz-logo')));
      const prevSrc = !isPrevLogo ? optimizeImageUrl(prevRawUrl, imageWidth) : logoImg;

      track.style.transition = 'none';
      track.style.transform = `translate3d(-${clampedIndex * 100}%, 0, 0)`;

      if (crossfadeTimerRef.current) clearTimeout(crossfadeTimerRef.current);
      setCrossfadeOverlay({ src: prevSrc, isLogo: isPrevLogo, fading: false });

      requestAnimationFrame(() => {
        requestAnimationFrame(() => {
          setCrossfadeOverlay((cur) => (cur ? { ...cur, fading: true } : null));
        });
      });

      crossfadeTimerRef.current = setTimeout(() => {
        setCrossfadeOverlay(null);
      }, 280);
    } else {
      track.style.transition = 'transform 0.3s cubic-bezier(0.22, 1, 0.36, 1)';
      track.style.transform = `translate3d(-${clampedIndex * 100}%, 0, 0)`;
    }
  }, [clampedIndex, images, imageWidth]);

  useEffect(() => {
    return () => {
      if (crossfadeTimerRef.current) clearTimeout(crossfadeTimerRef.current);
    };
  }, []);

  // Auto-center active dot when many images overflow compact pill
  useEffect(() => {
    if (activeDotRef.current && dotsRowRef.current) {
      const container = dotsRowRef.current;
      const dot = activeDotRef.current;
      const targetLeft = dot.offsetLeft - container.clientWidth / 2 + dot.clientWidth / 2;
      if (Math.abs(container.scrollLeft - targetLeft) > 4) {
        container.scrollTo({ left: targetLeft, behavior: 'smooth' });
      }
    }
  }, [clampedIndex]);

  // Preload adjacent slides only on priority galleries or once the user starts swiping
  useEffect(() => {
    if (safeCount <= 1 || typeof Image === 'undefined') return;
    if (!priority && clampedIndex === 0) return;

    const timer = setTimeout(() => {
      const prevIdx = (clampedIndex - 1 + safeCount) % safeCount;
      const nextIdx = (clampedIndex + 1) % safeCount;
      const targets = clampedIndex === 0 ? [nextIdx] : [prevIdx, nextIdx];
      targets.forEach((idx) => {
        const item = images[idx];
        const rawUrl = typeof item === 'string' ? item : item?.url;
        if (rawUrl) {
          const img = new Image();
          img.src = optimizeImageUrl(rawUrl, imageWidth);
        }
      });
    }, priority ? 350 : 0);

    return () => clearTimeout(timer);
  }, [clampedIndex, safeCount, images, imageWidth, priority]);

  // Clean up any pending rAF on unmount
  useEffect(() => {
    const g = gestureRef.current;
    return () => {
      if (g.rafId) cancelAnimationFrame(g.rafId);
    };
  }, []);

  const handleTouchStart = useCallback(
    (e) => {
      if (safeCount <= 1 || !e.targetTouches || e.targetTouches.length === 0) {
        gestureRef.current.moved = false;
        return;
      }
      const touch = e.targetTouches[0];
      const g = gestureRef.current;
      if (g.rafId) cancelAnimationFrame(g.rafId);
      g.active = true;
      g.startX = touch.clientX;
      g.startY = touch.clientY;
      g.lastX = touch.clientX;
      g.startTime = performance.now();
      g.lock = null;
      g.moved = false;
      g.currentOffset = 0;

      if (trackRef.current) {
        trackRef.current.style.transition = 'none';
      }
    },
    [safeCount]
  );

  const handleTouchMove = useCallback(
    (e) => {
      const g = gestureRef.current;
      if (!g.active || safeCount <= 1 || !e.targetTouches || e.targetTouches.length === 0) return;

      const touch = e.targetTouches[0];
      const dx = touch.clientX - g.startX;
      const dy = touch.clientY - g.startY;
      g.lastX = touch.clientX;

      if (g.lock === null) {
        if (Math.abs(dx) > 6 || Math.abs(dy) > 6) {
          g.lock = Math.abs(dx) >= Math.abs(dy) ? 'horizontal' : 'vertical';
          if (g.lock === 'horizontal') {
            g.moved = true;
          }
        }
      }

      if (g.lock !== 'horizontal') return;

      // Apply slight elastic resistance only when pulling past edge boundaries
      let adjustedDx = dx;
      if ((clampedIndex === 0 && dx > 0) || (clampedIndex === safeCount - 1 && dx < 0)) {
        adjustedDx = dx * 0.42;
      }
      g.currentOffset = adjustedDx;

      if (!g.rafId) {
        g.rafId = requestAnimationFrame(() => {
          g.rafId = null;
          if (trackRef.current && g.active && g.lock === 'horizontal') {
            trackRef.current.style.transform = `translate3d(calc(-${clampedIndex * 100}% + ${g.currentOffset}px), 0, 0)`;
          }
        });
      }
    },
    [clampedIndex, safeCount]
  );

  const handleTouchEnd = useCallback(() => {
    const g = gestureRef.current;
    if (!g.active) return;
    g.active = false;
    if (g.rafId) {
      cancelAnimationFrame(g.rafId);
      g.rafId = null;
    }

    const track = trackRef.current;
    const containerWidth = containerRef.current?.clientWidth || 320;
    const dx = g.lastX - g.startX;
    const dt = performance.now() - g.startTime;

    const threshold = Math.min(48, containerWidth * 0.14);
    const isFastFlick = Math.abs(dx) > 18 && dt < 240;

    let targetIndex = clampedIndex;
    if (g.lock === 'horizontal' && safeCount > 1 && (Math.abs(dx) > threshold || isFastFlick)) {
      if (dx < 0) {
        targetIndex = (clampedIndex + 1) % safeCount;
      } else {
        targetIndex = (clampedIndex - 1 + safeCount) % safeCount;
      }
    }

    if (track) {
      track.style.transition = 'transform 0.28s cubic-bezier(0.22, 1, 0.36, 1)';
      track.style.transform = `translate3d(-${targetIndex * 100}%, 0, 0)`;
    }

    if (targetIndex !== clampedIndex && typeof onIndexChange === 'function') {
      onIndexChange(targetIndex);
    }

    // Clear moved flag on next tick so synthetic onClick knows whether a swipe just happened
    setTimeout(() => {
      gestureRef.current.moved = false;
      gestureRef.current.lock = null;
    }, 50);
  }, [clampedIndex, safeCount, onIndexChange]);

  const handleContainerClick = useCallback(
    (e) => {
      if (gestureRef.current.moved) return;
      if (typeof onStageClick === 'function') {
        onStageClick(e);
      }
    },
    [onStageClick]
  );

  return (
    <div
      ref={containerRef}
      className={className}
      onClick={handleContainerClick}
      onTouchStart={handleTouchStart}
      onTouchMove={handleTouchMove}
      onTouchEnd={handleTouchEnd}
      onTouchCancel={handleTouchEnd}
      style={{
        position: 'relative',
        overflow: 'hidden',
        touchAction: safeCount > 1 ? 'pan-y' : 'auto',
        ...style,
      }}
    >
      {/* Horizontal GPU Slide Track */}
      <div
        ref={trackRef}
        style={{
          display: 'flex',
          width: '100%',
          height: '100%',
          transform: `translate3d(-${clampedIndex * 100}%, 0, 0)`,
          transition: 'transform 0.3s cubic-bezier(0.22, 1, 0.36, 1)',
          willChange: safeCount > 1 ? 'transform' : 'auto',
        }}
      >
        {safeCount > 0 ? (
          images.map((item, idx) => {
            const rawUrl = typeof item === 'string' ? item : item?.url;
            const isLogoPlaceholder = !rawUrl || (typeof rawUrl === 'string' && (rawUrl === logoImg || rawUrl.includes('pretty-glitz-logo')));
            const isActiveSlide = idx === clampedIndex;
            const isNearSlide = Math.abs(idx - clampedIndex) <= 1;
            const shouldLoadEager = priority && isActiveSlide;
            const optSrc = !isLogoPlaceholder ? optimizeImageUrl(rawUrl, imageWidth) : logoImg;
            const srcSet = !isLogoPlaceholder
              ? getResponsiveImageSrcSet(rawUrl, [800, 1600])
              : undefined;
            return (
              <div
                key={item?.id || rawUrl || idx}
                style={{
                  flex: '0 0 100%',
                  width: '100%',
                  height: '100%',
                  position: 'relative',
                  userSelect: 'none',
                }}
              >
                {isNearSlide ? (
                  <img
                    src={optSrc}
                    srcSet={srcSet}
                    sizes={srcSet ? sizes : undefined}
                    alt={`${alt} ${safeCount > 1 ? `(${idx + 1})` : ''}`.trim()}
                    loading={shouldLoadEager ? 'eager' : 'lazy'}
                    fetchPriority={priority && isActiveSlide ? 'high' : undefined}
                    decoding={priority && isActiveSlide ? 'sync' : 'async'}
                    draggable={false}
                    className={isLogoPlaceholder ? 'pg-gallery-logo-fallback' : undefined}
                    onError={(e) => {
                      e.currentTarget.onerror = null;
                      e.currentTarget.src = logoImg;
                      e.currentTarget.classList.add('pg-gallery-logo-fallback');
                      e.currentTarget.style.objectFit = 'contain';
                      e.currentTarget.style.padding = '28px';
                      e.currentTarget.style.boxSizing = 'border-box';
                    }}
                    style={{
                      width: '100%',
                      height: '100%',
                      objectFit: isLogoPlaceholder ? 'contain' : 'cover',
                      padding: isLogoPlaceholder ? '28px' : 0,
                      boxSizing: 'border-box',
                      display: 'block',
                      borderRadius,
                      pointerEvents: 'none',
                    }}
                  />
                ) : (
                  <div
                    aria-hidden="true"
                    style={{
                      width: '100%',
                      height: '100%',
                      background: 'var(--bg-secondary)',
                      borderRadius,
                    }}
                  />
                )}
              </div>
            );
          })
        ) : (
          <div style={{ flex: '0 0 100%', width: '100%', height: '100%' }}>
            <img
              src={logoImg}
              alt={alt}
              className="pg-gallery-logo-fallback"
              style={{
                width: '100%',
                height: '100%',
                objectFit: 'contain',
                padding: '28px',
                boxSizing: 'border-box',
                display: 'block',
              }}
            />
          </div>
        )}
      </div>

      {/* Smooth Crossfade Overlay when jumping across non-adjacent slides (e.g. colour swatches) */}
      {crossfadeOverlay && (
        <img
          src={crossfadeOverlay.src}
          alt=""
          aria-hidden="true"
          style={{
            position: 'absolute',
            inset: 0,
            width: '100%',
            height: '100%',
            objectFit: crossfadeOverlay.isLogo ? 'contain' : 'cover',
            padding: crossfadeOverlay.isLogo ? '28px' : 0,
            boxSizing: 'border-box',
            borderRadius,
            opacity: crossfadeOverlay.fading ? 0 : 1,
            transition: 'opacity 0.26s ease-out',
            pointerEvents: 'none',
            zIndex: 2,
          }}
        />
      )}

      {/* Dot Indicators — compact gap & windowed dots without cluttering numeric counter */}
      {safeCount > 1 && (() => {
        const MAX_DOTS = 7;
        const startIdx = safeCount > MAX_DOTS
          ? Math.max(0, Math.min(clampedIndex - Math.floor(MAX_DOTS / 2), safeCount - MAX_DOTS))
          : 0;
        const endIdx = Math.min(safeCount, startIdx + MAX_DOTS);
        const visibleIndices = [];
        for (let i = startIdx; i < endIdx; i += 1) visibleIndices.push(i);

        return (
          <div
            ref={dotsRowRef}
            className="pg-gallery-dots-pill"
            onClick={(e) => e.stopPropagation()}
            style={{
              position: 'absolute',
              bottom: 12,
              left: '50%',
              transform: 'translateX(-50%)',
              display: 'flex',
              alignItems: 'center',
              gap: 3,
              zIndex: 5,
              padding: showDotsBackground ? '3px 8px' : '2px 4px',
              borderRadius: showDotsBackground ? 999 : 0,
              background: showDotsBackground ? 'rgba(15, 12, 18, 0.56)' : 'transparent',
              border: showDotsBackground ? '1px solid rgba(255, 255, 255, 0.2)' : 'none',
              maxWidth: hasCornerButton ? 'calc(100% - 96px)' : 'calc(100% - 24px)',
              pointerEvents: 'auto',
            }}
          >
            {visibleIndices.map((dotIdx) => {
              const isCurrent = dotIdx === clampedIndex;
              return (
                <button
                  key={dotIdx}
                  ref={isCurrent ? activeDotRef : null}
                  type="button"
                  onClick={(e) => {
                    e.stopPropagation();
                    if (typeof onIndexChange === 'function') {
                      onIndexChange(dotIdx);
                    }
                  }}
                  aria-label={`Go to image ${dotIdx + 1} of ${safeCount}`}
                  aria-current={isCurrent ? 'true' : undefined}
                  title={`Photo ${dotIdx + 1} of ${safeCount}`}
                  style={{
                    flexShrink: 0,
                    minWidth: 12,
                    width: isCurrent ? 20 : 12,
                    height: 20,
                    display: 'inline-flex',
                    alignItems: 'center',
                    justifyContent: 'center',
                    background: 'transparent',
                    border: 'none',
                    padding: 0,
                    cursor: 'pointer',
                  }}
                >
                  <span
                    aria-hidden="true"
                    style={{
                      width: isCurrent ? 18 : 6,
                      height: 6,
                      borderRadius: 999,
                      background: isCurrent ? 'var(--accent, #C4386C)' : 'rgba(255, 255, 255, 0.78)',
                      boxShadow: isCurrent
                        ? '0 0 6px rgba(196, 56, 108, 0.7)'
                        : showDotsBackground ? 'none' : '0 1px 3px rgba(0, 0, 0, 0.45)',
                      transition: 'width 0.22s ease, background-color 0.22s ease',
                    }}
                  />
                </button>
              );
            })}
          </div>
        );
      })()}

      {children}
    </div>
  );
};

export default React.memo(SwipeGalleryStage);
