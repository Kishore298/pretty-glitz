import React, { useState, useEffect, useRef, useCallback } from 'react';
import { ChevronLeft, ChevronRight } from 'lucide-react';
import { optimizeImageUrl, getResponsiveImageSrcSet } from '../utils/cloudinary';
import logoImg from '../assets/pretty-glitz-logo.webp';

const HeroBannerCarousel = ({ banners = [], loading = false }) => {
  // Only display real, active banners from the database that have a valid image URL
  const activeSlides = Array.isArray(banners)
    ? banners.filter(
      (b) => b && b.isActive !== false && (b.desktopImage?.url || b.mobileImage?.url)
    )
    : [];

  const [currentIndex, setCurrentIndex] = useState(0);

  // Auto-clamp / reset currentIndex when activeSlides changes
  useEffect(() => {
    if (currentIndex >= activeSlides.length) {
      setCurrentIndex(0);
    }
  }, [activeSlides.length, currentIndex]);

  // Touch tracking for finger swipe on mobile
  const touchStartX = useRef(0);
  const touchStartY = useRef(0);
  const touchEndX = useRef(0);

  // Advance to next slide
  const handleNext = useCallback(() => {
    if (activeSlides.length <= 1) return;
    setCurrentIndex((prev) => (prev + 1) % activeSlides.length);
  }, [activeSlides.length]);

  // Go to previous slide
  const handlePrev = useCallback(() => {
    if (activeSlides.length <= 1) return;
    setCurrentIndex((prev) => (prev - 1 + activeSlides.length) % activeSlides.length);
  }, [activeSlides.length]);

  // Auto-scroll removed per user request: only manual navigation (arrows / swipe)
  /*
  useEffect(() => {
    if (activeSlides.length <= 1 || isPaused) return;

    const timer = setInterval(() => {
      handleNext();
    }, 5000);

    return () => clearInterval(timer);
  }, [activeSlides.length, isPaused, handleNext]);
  */

  // If loading and awaiting dynamic banners, reserve full hero + dots + CTA height cleanly to prevent CLS
  if (loading && activeSlides.length === 0) {
    return (
      <section
        className="hero-banner-section"
        aria-label="Loading Hero Banners"
        style={{
          position: 'relative',
          width: '100%',
          overflow: 'hidden',
          userSelect: 'none',
        }}
      >
        <div
          className="hero-banner-viewport is-loading skeleton"
          style={{
            width: '100%',
            borderRadius: 0,
          }}
        />
        <div className="hero-carousel-dots" aria-hidden="true">
          <span className="hero-carousel-dot active">
            <span className="hero-carousel-dot-pill" />
          </span>
        </div>
        <div
          className="hero-banner-cta-wrapper"
          style={{
            display: 'flex',
            justifyContent: 'center',
            alignItems: 'center',
          }}
        >
          <span
            style={{
              display: 'inline-flex',
              alignItems: 'center',
              gap: 10,
              padding: '12px 32px',
              borderRadius: 999,
              background: 'var(--accent-gradient, linear-gradient(135deg, #C4386C, #8A2BE2))',
              color: '#FFFFFF',
              fontSize: 'clamp(0.9rem, 1.8vw, 1.05rem)',
              fontWeight: 700,
              letterSpacing: '0.04em',
              opacity: 0.9,
            }}
          >
            <span>Explore Collections</span>
            <span style={{ fontSize: '1.2rem', lineHeight: 1 }}>→</span>
          </span>
        </div>
      </section>
    );
  }

  // If no slides available at all, return null
  if (activeSlides.length === 0) {
    return null;
  }

  // Touch event handlers for mobile finger swipe
  const handleTouchStart = (e) => {
    touchStartX.current = e.touches[0].clientX;
    touchStartY.current = e.touches[0].clientY;
  };

  const handleTouchMove = (e) => {
    touchEndX.current = e.touches[0].clientX;
  };

  const handleTouchEnd = () => {
    const deltaX = touchEndX.current - touchStartX.current;
    // Require minimum 40px swipe distance
    if (Math.abs(deltaX) > 40) {
      if (deltaX < 0) {
        handleNext(); // swipe left -> next
      } else {
        handlePrev(); // swipe right -> prev
      }
    }
  };

  return (
    <section
      className="hero-banner-section"
      onTouchStart={handleTouchStart}
      onTouchMove={handleTouchMove}
      onTouchEnd={handleTouchEnd}
      aria-label="Storefront Hero Banners"
      style={{
        position: 'relative',
        width: '100%',
        userSelect: 'none',
      }}
    >
      {/* Banner Viewport (Image Carousel + Navigation Arrows) */}
      <div className="hero-banner-viewport">
        {/* Banner Slides Container */}
        <div
          className="hero-banner-track"
          style={{
            display: 'flex',
            flexDirection: 'row',
            flexWrap: 'nowrap',
            width: '100%',
            height: '100%',
            transform: `translateX(-${currentIndex * 100}%)`,
            transition: 'transform 0.5s cubic-bezier(0.25, 1, 0.5, 1)',
          }}
        >
          {activeSlides.map((slide, idx) => {
            const desktopUrl = slide.desktopImage?.url || slide.mobileImage?.url;
            const mobileUrl = slide.mobileImage?.url || slide.desktopImage?.url;

            return (
              <div
                key={slide._id || idx}
                className="hero-banner-slide"
                style={{
                  flex: '0 0 100%',
                  width: '100%',
                  minWidth: '100%',
                  maxWidth: '100%',
                }}
              >
                {/* Dynamic links commented out as of now per user instruction */}
                {/* <Link to={targetLink} className="hero-banner-link"> */}
                <div className="hero-banner-link" style={{ display: 'block', width: '100%', height: '100%' }}>
                  <picture className="hero-banner-picture">
                    <source
                      media="(max-width: 767px)"
                      srcSet={mobileUrl ? (getResponsiveImageSrcSet(mobileUrl, [800, 1600]) || optimizeImageUrl(mobileUrl, 1600)) : ''}
                      sizes="100vw"
                    />
                    <source
                      media="(min-width: 768px)"
                      srcSet={desktopUrl ? (getResponsiveImageSrcSet(desktopUrl, [800, 1600, 2400]) || optimizeImageUrl(desktopUrl, 2400)) : ''}
                      sizes="100vw"
                    />
                    <img
                      src={desktopUrl || mobileUrl ? optimizeImageUrl(desktopUrl || mobileUrl, 2400) : logoImg}
                      alt={slide.title || 'PrettyGlitz Banner'}
                      className="hero-banner-img"
                      loading={idx === 0 ? 'eager' : 'lazy'}
                      fetchPriority={idx === 0 ? 'high' : undefined}
                      decoding={idx === 0 ? 'sync' : 'async'}
                      onError={(e) => {
                        e.currentTarget.onerror = null;
                        e.currentTarget.src = logoImg;
                        e.currentTarget.style.objectFit = 'contain';
                        e.currentTarget.style.padding = '40px';
                      }}
                    />
                  </picture>
                </div>
                {/* </Link> */}
              </div>
            );
          })}
        </div>

        {/* Manual Scroll Buttons (Bigger Devices Only — Hidden on mobile via CSS) */}
        {activeSlides.length > 1 && (
          <>
            <button
              type="button"
              onClick={(e) => {
                e.preventDefault();
                handlePrev();
              }}
              className="hero-carousel-nav-btn hero-carousel-btn-prev"
              aria-label="Previous Banner"
            >
              <ChevronLeft size={22} />
            </button>

            <button
              type="button"
              onClick={(e) => {
                e.preventDefault();
                handleNext();
              }}
              className="hero-carousel-nav-btn hero-carousel-btn-next"
              aria-label="Next Banner"
            >
              <ChevronRight size={22} />
            </button>
          </>
        )}
      </div>

      {/* Slide Indicators (Pills / Dots) — 24×24 touch target wrapping compact pill */}
      {activeSlides.length > 1 && (
        <div className="hero-carousel-dots">
          {activeSlides.map((_, idx) => (
            <button
              key={idx}
              type="button"
              onClick={() => setCurrentIndex(idx)}
              aria-label={`Go to slide ${idx + 1}`}
              aria-current={idx === currentIndex ? 'true' : undefined}
              className={`hero-carousel-dot ${idx === currentIndex ? 'active' : ''}`}
            >
              <span className="hero-carousel-dot-pill" aria-hidden="true" />
            </button>
          ))}
        </div>
      )}

      {/* Centered Explore Collection Button: Scrolls smoothly to Categories / Collections section on Home page */}
      <div
        className="hero-banner-cta-wrapper"
        style={{
          display: 'flex',
          justifyContent: 'center',
          alignItems: 'center',
        }}
      >
        <a
          href="#categories"
          onClick={(e) => {
            e.preventDefault();
            const el = document.getElementById('categories');
            if (el) {
              el.scrollIntoView({ behavior: 'smooth' });
              window.history.replaceState(null, '', '/#categories');
            }
          }}
          style={{
            display: 'inline-flex',
            alignItems: 'center',
            gap: 10,
            padding: '12px 32px',
            borderRadius: 999,
            background: 'var(--accent-gradient, linear-gradient(135deg, #C4386C, #8A2BE2))',
            color: '#FFFFFF',
            fontSize: 'clamp(0.9rem, 1.8vw, 1.05rem)',
            fontWeight: 700,
            textDecoration: 'none',
            letterSpacing: '0.04em',
            boxShadow: '0 6px 22px rgba(196, 56, 108, 0.32)',
            cursor: 'pointer',
            transition: 'all 0.25s ease',
          }}
          onMouseEnter={(e) => {
            e.currentTarget.style.transform = 'translateY(-2px)';
            e.currentTarget.style.boxShadow = '0 12px 34px rgba(196, 56, 108, 0.5)';
          }}
          onMouseLeave={(e) => {
            e.currentTarget.style.transform = 'translateY(0)';
            e.currentTarget.style.boxShadow = '0 8px 26px rgba(196, 56, 108, 0.35)';
          }}
        >
          <span>Explore Collections</span>
          <span style={{ fontSize: '1.2rem', lineHeight: 1 }}>→</span>
        </a>
      </div>
    </section>
  );
};

export default HeroBannerCarousel;
