import React, { useEffect, useRef, useState } from 'react';
import { Link } from 'react-router-dom';
import { motion } from 'framer-motion';
import {
  ArrowRight,
  ChevronLeft,
  ChevronRight,
  Sparkles,
  Star,
  Heart,
  Crown,
  MessageCircle,
  Quote,
} from 'lucide-react';
import api from '../utils/api';
import ProductCard from '../components/ProductCard';
import ProductCardSkeleton from '../components/ProductCardSkeleton';
import { optimizeImageUrl, getResponsiveImageSrcSet } from '../utils/cloudinary';
import logoImg from '../assets/pretty-glitz-logo.webp';
import HeroBannerCarousel from '../components/HeroBannerCarousel';
import ExclusiveOffersBanner from '../components/ExclusiveOffersBanner';

const Home = () => {
  const [bestsellers, setBestsellers] = useState([]);
  const [offers, setOffers] = useState([]);
  const [collections, setCollections] = useState([]);
  const [banners, setBanners] = useState([]);
  const [loadingBanners, setLoadingBanners] = useState(true);
  const [testimonials, setTestimonials] = useState([]);
  const [viewportWidth, setViewportWidth] = useState(window.innerWidth);
  const [loadingCollections, setLoadingCollections] = useState(true);
  const [loadingOffers, setLoadingOffers] = useState(true);
  const [loadingBestsellers, setLoadingBestsellers] = useState(true);

  const collectionsRef = useRef(null);
  const bestsellersViewportRef = useRef(null);
  const bestsellersGroupRef = useRef(null);
  const carouselPauseUntilRef = useRef(0);
  const carouselTouchingRef = useRef(false);
  const carouselHoveringRef = useRef(false);

  useEffect(() => {
    fetchBestsellers();
    fetchOffers();
    fetchCategories();
    fetchBanners();
    fetchTestimonials();

    if (window.location.hash === '#bestsellers') {
      setTimeout(() => {
        const el = document.getElementById('bestsellers');
        if (el) el.scrollIntoView({ behavior: 'smooth' });
      }, 350);
    } else if (window.location.hash === '#categories') {
      setTimeout(() => {
        const el = document.getElementById('categories');
        if (el) el.scrollIntoView({ behavior: 'smooth' });
      }, 350);
    }
  }, []);

  useEffect(() => {
    let timer = null;
    const onResize = () => {
      clearTimeout(timer);
      timer = setTimeout(() => {
        setViewportWidth(window.innerWidth);
      }, 150);
    };
    window.addEventListener('resize', onResize, { passive: true });
    return () => {
      clearTimeout(timer);
      window.removeEventListener('resize', onResize);
    };
  }, []);

  const fetchBestsellers = async () => {
    setLoadingBestsellers(true);
    try {
      const { data } = await api.get('/products?isBestseller=true&activeOnly=true');
      if (Array.isArray(data) && data.length > 0) {
        setBestsellers(data);
      } else {
        // Fallback to active products if none are explicitly tagged as bestseller
        const fallback = await api.get('/products?activeOnly=true');
        if (Array.isArray(fallback.data) && fallback.data.length > 0) {
          setBestsellers(fallback.data.slice(0, 8));
        } else {
          setBestsellers([]);
        }
      }
    } catch (err) {
      console.error('Error fetching bestsellers:', err);
      try {
        const fallback = await api.get('/products?activeOnly=true');
        if (Array.isArray(fallback.data)) {
          setBestsellers(fallback.data.slice(0, 8));
        }
      } catch (fallbackErr) {
        setBestsellers([]);
      }
    } finally {
      setLoadingBestsellers(false);
    }
  };

  const fetchOffers = async () => {
    setLoadingOffers(true);
    try {
      const { data } = await api.get('/products?isOffer=true&activeOnly=true');
      setOffers(Array.isArray(data) ? data.slice(0, 4) : []);
    } catch (err) {
      console.error(err);
    } finally {
      setLoadingOffers(false);
    }
  };

  const fetchCategories = async () => {
    setLoadingCollections(true);
    try {
      let data = null;
      const pref = typeof window !== 'undefined' ? window.__PG_HOME_PREFETCH__?.categories : null;
      if (pref) {
        try { data = await pref; } catch { data = null; }
        if (window.__PG_HOME_PREFETCH__) window.__PG_HOME_PREFETCH__.categories = null;
      }
      if (!Array.isArray(data)) {
        const res = await api.get('/categories');
        data = res.data;
      }
      setCollections(
        (Array.isArray(data) ? data : []).map((category) => ({
          name: category.name,
          bannerImage: category.bannerImage,
        })),
      );
    } catch (err) {
      console.error(err);
    } finally {
      setLoadingCollections(false);
    }
  };

  const fetchBanners = async () => {
    try {
      let data = null;
      const pref = typeof window !== 'undefined' ? window.__PG_HOME_PREFETCH__?.banners : null;
      if (pref) {
        try { data = await pref; } catch { data = null; }
        if (window.__PG_HOME_PREFETCH__) window.__PG_HOME_PREFETCH__.banners = null;
      }
      if (!Array.isArray(data)) {
        const res = await api.get('/banners');
        data = res.data;
      }
      setBanners(Array.isArray(data) ? data : []);
    } catch (err) {
      console.error(err);
    } finally {
      setLoadingBanners(false);
    }
  };

  const fetchTestimonials = async () => {
    try {
      const { data } = await api.get('/testimonials');
      setTestimonials(Array.isArray(data) ? data : []);
    } catch (err) {
      console.error(err);
    }
  };

  // Keep one full product group on either side of the visible group so that
  // normalising scrollLeft never exposes an empty edge.
  const estimatedCardWidth = viewportWidth <= 648 ? Math.min(viewportWidth * 0.78, 280) : 280;
  const estimatedCardStep = estimatedCardWidth + (viewportWidth <= 648 ? 16 : 24);
  const minCardsPerGroup = 6;
  const copiesPerLoop = bestsellers.length
    ? Math.max(
      Math.ceil(minCardsPerGroup / bestsellers.length),
      Math.ceil((viewportWidth + 200) / (bestsellers.length * estimatedCardStep))
    )
    : 1;
  const carouselProducts = Array.from({ length: copiesPerLoop }, () => bestsellers).flat();

  // ── Best Sellers Carousel Normalisation & Auto-scroll every 2s ──────────
  useEffect(() => {
    if (loadingBestsellers || !bestsellers.length) return undefined;

    const viewport = bestsellersViewportRef.current;
    const firstGroup = bestsellersGroupRef.current;
    if (!viewport) return undefined;

    const getCardStep = () => {
      const card = viewport.querySelector('.best-sellers-card');
      const w = card ? card.offsetWidth : 280;
      const isMobile = window.innerWidth <= 648;
      const gap = isMobile ? 16 : 24;
      return w + gap;
    };

    const getGroupWidth = () => {
      if (firstGroup && firstGroup.offsetWidth > 0) {
        return firstGroup.offsetWidth;
      }
      return (carouselProducts.length || 10) * getCardStep();
    };

    // Center Card 0 of Group 1
    const initPosition = () => {
      if (!viewport) return;
      const W = getGroupWidth();
      const card = viewport.querySelector('.best-sellers-card');
      const w = card ? card.offsetWidth : 280;
      const target = W - (viewport.clientWidth - w) / 2;
      if (target > 0) {
        viewport.scrollLeft = target;
      }
    };

    initPosition();
    const t1 = setTimeout(initPosition, 80);
    const t2 = setTimeout(initPosition, 250);

    // Auto-scroll every 2 seconds
    const intervalId = setInterval(() => {
      if (!viewport) return;
      if (document.hidden) return;
      if (Date.now() < carouselPauseUntilRef.current) return;
      if (carouselHoveringRef.current || carouselTouchingRef.current) return;

      const step = getCardStep();
      const W = getGroupWidth();

      // If scrolled near the end of Group 2, wrap seamlessly back into Group 1
      if (viewport.scrollLeft >= 2 * W - viewport.clientWidth) {
        viewport.scrollLeft -= W;
      }

      viewport.scrollBy({ left: step, behavior: 'smooth' });
    }, 2000);

    const onPointerDown = () => {
      carouselTouchingRef.current = true;
      carouselPauseUntilRef.current = Date.now() + 3500;
    };
    const onPointerUp = () => {
      carouselTouchingRef.current = false;
      carouselPauseUntilRef.current = Date.now() + 3500;
    };
    const onMouseEnter = () => {
      carouselHoveringRef.current = true;
    };
    const onMouseLeave = () => {
      carouselHoveringRef.current = false;
    };

    viewport.addEventListener('pointerdown', onPointerDown, { passive: true });
    window.addEventListener('pointerup', onPointerUp, { passive: true });
    window.addEventListener('pointercancel', onPointerUp, { passive: true });
    viewport.addEventListener('mouseenter', onMouseEnter);
    viewport.addEventListener('mouseleave', onMouseLeave);

    return () => {
      clearInterval(intervalId);
      clearTimeout(t1);
      clearTimeout(t2);
      viewport.removeEventListener('pointerdown', onPointerDown);
      window.removeEventListener('pointerup', onPointerUp);
      window.removeEventListener('pointercancel', onPointerUp);
      viewport.removeEventListener('mouseenter', onMouseEnter);
      viewport.removeEventListener('mouseleave', onMouseLeave);
      carouselTouchingRef.current = false;
      carouselHoveringRef.current = false;
    };
  }, [loadingBestsellers, bestsellers.length, carouselProducts.length]);

  const navigateBestsellers = (direction) => {
    const viewport = bestsellersViewportRef.current;
    const firstGroup = bestsellersGroupRef.current;
    if (!viewport) return;
    carouselPauseUntilRef.current = Date.now() + 3500;

    const card = viewport.querySelector('.best-sellers-card');
    const w = card ? card.offsetWidth : 280;
    const isMobile = window.innerWidth <= 648;
    const gap = isMobile ? 16 : 24;
    const step = w + gap;
    const W = firstGroup && firstGroup.offsetWidth > 0 ? firstGroup.offsetWidth : (carouselProducts.length || 10) * step;

    if (direction > 0) {
      if (viewport.scrollLeft >= 2 * W - viewport.clientWidth) {
        viewport.scrollLeft -= W;
      }
      viewport.scrollBy({ left: step, behavior: 'smooth' });
    } else {
      if (viewport.scrollLeft <= W / 2) {
        viewport.scrollLeft += W;
      }
      viewport.scrollBy({ left: -step, behavior: 'smooth' });
    }
  };

  return (
    <div className="home-page" style={{ background: 'transparent' }}>
      {/* Storefront Hero Banner Slider (5s auto-scroll, manual buttons on desktop, touch swipe on mobile) */}
      <HeroBannerCarousel banners={banners} loading={loadingBanners} />

      {/* Collections Grid — restored to the earlier collection-grid/theme-card design */}
      <section
        id="categories"
        ref={collectionsRef}
        className="section-padding section-py home-collections-section"
        style={{ maxWidth: 1280, margin: '0 auto', scrollMarginTop: 80 }}
      >
        <motion.div
          initial={{ opacity: 0, y: 20 }}
          whileInView={{ opacity: 1, y: 0 }}
          viewport={{ once: true }}
          transition={{ duration: 0.6 }}
          className="collections-header-wrap"
        >
          <p
            style={{
              color: 'var(--accent)',
              fontSize: '0.75rem',
              fontWeight: 700,
              letterSpacing: '0.2em',
              textTransform: 'uppercase',
              marginBottom: 6,
            }}
          >
            Curated Elegance
          </p>
          <h2
            style={{
              fontFamily: '"Cormorant Garamond", Georgia, serif',
              fontWeight: 600,
              fontSize: 'clamp(1.8rem, 4vw, 2.5rem)',
              color: 'var(--text)',
              margin: 0,
            }}
          >
            The Signature Styles
          </h2>
          <p
            className="collection-tagline"
            style={{
              color: 'var(--text-secondary)',
              fontSize: 'clamp(0.85rem, 2.4vw, 0.95rem)',
              maxWidth: 480,
              margin: '6px auto 0',
              lineHeight: 1.4,
              padding: '0 12px',
            }}
          >
            Discover handcrafted bangles and timeless jewellery.
          </p>
        </motion.div>

        <div className="collection-grid">
          {loadingCollections ? (
            Array.from({ length: 8 }).map((_, index) => (
              <div className="collection-card-skeleton" key={index}>
                <div style={{ width: '100%', aspectRatio: '4/3', overflow: 'hidden' }}>
                  <div className="skeleton" style={{ width: '100%', height: '100%', borderRadius: 0 }} />
                </div>
                <div
                  style={{
                    padding: 16,
                    flex: 1,
                    display: 'flex',
                    flexDirection: 'column',
                    justifyContent: 'center',
                    background: 'var(--bg-card)',
                  }}
                >
                  <div className="skeleton" style={{ height: 20, width: '65%', marginBottom: 10, borderRadius: 4 }} />
                  <div className="skeleton" style={{ height: 14, width: '35%', borderRadius: 4 }} />
                </div>
              </div>
            ))
          ) : (
            collections.map((category, index) => (
              <motion.div
                key={category.name}
                initial={{ opacity: 0, y: 30 }}
                whileInView={{ opacity: 1, y: 0 }}
                viewport={{ once: true }}
                transition={{ delay: index * 0.08, duration: 0.5 }}
              >
                <Link
                  to={`/category/${encodeURIComponent(category.name)}`}
                  style={{ textDecoration: 'none', display: 'block', height: '100%' }}
                >
                  <div
                    className="theme-card"
                    style={{
                      borderRadius: 16,
                      overflow: 'hidden',
                      display: 'flex',
                      flexDirection: 'column',
                      height: '100%',
                    }}
                  >
                    <div
                      style={{
                        width: '100%',
                        aspectRatio: '4/3',
                        overflow: 'hidden',
                        background: 'var(--bg-secondary)',
                        display: 'flex',
                        alignItems: 'center',
                        justifyContent: 'center',
                        position: 'relative',
                      }}
                    >
                      <img
                        src={
                          category.bannerImage
                            ? optimizeImageUrl(category.bannerImage, 800)
                            : logoImg
                        }
                        srcSet={
                          category.bannerImage
                            ? getResponsiveImageSrcSet(category.bannerImage, [400, 800, 1600])
                            : undefined
                        }
                        sizes="(max-width: 767px) 48vw, 360px"
                        alt={category.name}
                        loading="lazy"
                        decoding="async"
                        onError={(event) => {
                          event.currentTarget.onerror = null;
                          event.currentTarget.src = logoImg;
                          event.currentTarget.style.objectFit = 'contain';
                          event.currentTarget.style.padding = '24px';
                        }}
                        style={{
                          width: '100%',
                          height: '100%',
                          objectFit: category.bannerImage ? 'cover' : 'contain',
                          padding: category.bannerImage ? 0 : '24px',
                          transition: 'transform 0.5s ease',
                        }}
                        onMouseEnter={(event) => {
                          event.currentTarget.style.transform = 'scale(1.05)';
                        }}
                        onMouseLeave={(event) => {
                          event.currentTarget.style.transform = 'scale(1)';
                        }}
                      />
                    </div>
                    <div
                      className="collection-card-content"
                      style={{
                        padding: 16,
                        flex: 1,
                        display: 'flex',
                        flexDirection: 'column',
                        justifyContent: 'center',
                        background: 'var(--bg-card)',
                      }}
                    >
                      <h3
                        className="collection-card-title"
                        style={{
                          fontFamily: 'Outfit, sans-serif',
                          fontWeight: 700,
                          color: 'var(--text)',
                          margin: '0 0 4px',
                        }}
                      >
                        {category.name}
                      </h3>
                      <div
                        style={{
                          display: 'inline-flex',
                          alignItems: 'center',
                          gap: 5,
                          color: 'var(--accent)',
                          fontWeight: 600,
                          fontSize: '0.85rem',
                        }}
                      >
                        Explore <ArrowRight size={14} />
                      </div>
                    </div>
                  </div>
                </Link>
              </motion.div>
            ))
          )}
        </div>
      </section>

      {/* Offers */}
      {(loadingOffers || offers.length > 0) && (
        <section className="section-padding section-py" style={{ maxWidth: 1280, margin: '0 auto' }}>
          <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'flex-end', marginBottom: 40, gap: 20 }}>
            <motion.div
              initial={{ opacity: 0, y: 20 }}
              whileInView={{ opacity: 1, y: 0 }}
              viewport={{ once: true }}
            >
              <p
                style={{
                  color: 'var(--accent)',
                  fontSize: '0.75rem',
                  fontWeight: 700,
                  letterSpacing: '0.2em',
                  textTransform: 'uppercase',
                  marginBottom: 12,
                }}
              >
                Special Deals
              </p>
              <h2
                style={{
                  fontFamily: '"Cormorant Garamond", Georgia, serif',
                  fontWeight: 600,
                  fontSize: 'clamp(1.5rem, 4vw, 2.5rem)',
                  color: 'var(--text)',
                  margin: 0,
                }}
              >
                Exclusive Offers
              </h2>
            </motion.div>
            <Link
              to="/offers"
              style={{
                display: 'inline-flex',
                alignItems: 'center',
                gap: 6,
                color: 'var(--text)',
                fontWeight: 600,
                fontSize: '0.85rem',
                textDecoration: 'none',
                borderBottom: '2px solid var(--text)',
                paddingBottom: 2,
                whiteSpace: 'nowrap',
              }}
            >
              View All <ArrowRight size={14} />
            </Link>
          </div>

          <div className="product-grid-4">
            {loadingOffers
              ? Array.from({ length: 4 }).map((_, index) => (
                <ProductCardSkeleton key={index} />
              ))
              : offers.map((product, index) => (
                <motion.div
                  key={product._id}
                  initial={{ opacity: 0, y: 30 }}
                  whileInView={{ opacity: 1, y: 0 }}
                  viewport={{ once: true }}
                  transition={{ delay: index * 0.1 }}
                >
                  <ProductCard product={product} />
                </motion.div>
              ))}
          </div>
        </section>
      )}

      {/* Best Sellers */}
      {(loadingBestsellers || bestsellers.length > 0) && (
        <section
          id="bestsellers"
          className="section-py"
          style={{ background: 'var(--bg-secondary)', borderTop: '1px solid var(--border)' }}
        >
          <div style={{ maxWidth: 1280, margin: '0 auto', width: '100%' }}>
            <motion.div
              initial={{ opacity: 0, y: 20 }}
              whileInView={{ opacity: 1, y: 0 }}
              viewport={{ once: true }}
              className="section-padding"
              style={{ textAlign: 'center', marginBottom: 32 }}
            >
              <p
                style={{
                  color: 'var(--accent)',
                  fontSize: '0.75rem',
                  fontWeight: 700,
                  letterSpacing: '0.2em',
                  textTransform: 'uppercase',
                  marginBottom: 12,
                }}
              >
                Customer Favourites
              </p>
              <h2
                style={{
                  fontFamily: '"Cormorant Garamond", Georgia, serif',
                  fontWeight: 600,
                  fontSize: 'clamp(1.8rem, 4vw, 2.8rem)',
                  color: 'var(--text)',
                  margin: 0,
                }}
              >
                Best Sellers
              </h2>
            </motion.div>

            <div className="best-sellers-carousel-layout">
              <div
                className="best-sellers-viewport"
                ref={bestsellersViewportRef}
                aria-label="Best-selling products"
                tabIndex={0}
              >
                {loadingBestsellers ? (
                  <div className="best-sellers-track">
                    <div className="best-sellers-group">
                      {Array.from({ length: 6 }).map((_, index) => (
                        <div className="best-sellers-card" key={`bestseller-skel-${index}`}>
                          <ProductCardSkeleton />
                        </div>
                      ))}
                    </div>
                  </div>
                ) : (
                  <div className="best-sellers-track">
                    {[0, 1, 2].map((groupIndex) => (
                      <div
                        className="best-sellers-group"
                        key={`best-sellers-group-${groupIndex}`}
                        ref={(el) => {
                          if (groupIndex === 0) bestsellersGroupRef.current = el;
                          if (el) el.inert = groupIndex !== 1;
                        }}
                        aria-hidden={groupIndex !== 1}
                      >
                        {carouselProducts.map((product, productIndex) => (
                          <div
                            className="best-sellers-card"
                            key={`${groupIndex}-${product._id || productIndex}-${productIndex}`}
                          >
                            <ProductCard product={product} />
                          </div>
                        ))}
                      </div>
                    ))}
                  </div>
                )}
              </div>

              {!loadingBestsellers && (
                <div className="best-sellers-controls" aria-label="Best Sellers carousel navigation">
                  <button
                    type="button"
                    className="best-sellers-nav-button"
                    aria-label="Scroll to previous best sellers"
                    onClick={() => navigateBestsellers(-1)}
                  >
                    <ChevronLeft size={18} />
                  </button>
                  <button
                    type="button"
                    className="best-sellers-nav-button"
                    aria-label="Scroll to next best sellers"
                    onClick={() => navigateBestsellers(1)}
                  >
                    <ChevronRight size={18} />
                  </button>
                </div>
              )}
            </div>
          </div>
        </section>
      )}

      {/* Testimonials */}
      {testimonials.length > 0 && (
        <section className="section-padding section-py" style={{ maxWidth: 1280, margin: '0 auto' }}>
          <motion.div
            initial={{ opacity: 0, y: 20 }}
            whileInView={{ opacity: 1, y: 0 }}
            viewport={{ once: true }}
            style={{ textAlign: 'center', marginBottom: 48 }}
          >
            <p
              style={{
                color: 'var(--accent)',
                fontSize: '0.75rem',
                fontWeight: 700,
                letterSpacing: '0.2em',
                textTransform: 'uppercase',
                marginBottom: 12,
              }}
            >
              What They Say
            </p>
            <h2
              style={{
                fontFamily: '"Cormorant Garamond", Georgia, serif',
                fontWeight: 600,
                fontSize: 'clamp(1.8rem, 4vw, 2.8rem)',
                color: 'var(--text)',
                margin: 0,
              }}
            >
              Customer Love
            </h2>
          </motion.div>

          <div
            style={{
              display: 'grid',
              gridTemplateColumns: 'repeat(auto-fill, minmax(280px, 1fr))',
              gap: 24,
            }}
          >
            {testimonials.map((testimonial, index) => (
              <motion.div
                key={testimonial._id || `${testimonial.customerName}-${index}`}
                initial={{ opacity: 0, y: 20 }}
                whileInView={{ opacity: 1, y: 0 }}
                viewport={{ once: true }}
                transition={{ delay: index * 0.08 }}
                style={{
                  background: 'var(--bg-card)',
                  border: '1px solid var(--border)',
                  borderRadius: 16,
                  padding: '28px 24px',
                  position: 'relative',
                  boxShadow: '0 4px 16px rgba(0,0,0,0.04)',
                }}
              >
                <Quote size={24} style={{ color: 'var(--accent)', opacity: 0.3, marginBottom: 12 }} />
                <div style={{ display: 'flex', gap: 3, marginBottom: 12 }}>
                  {Array.from({ length: testimonial.rating || 5 }).map((_, starIndex) => (
                    <Star key={starIndex} size={14} fill="var(--accent-gold)" color="var(--accent-gold)" />
                  ))}
                </div>
                <p
                  style={{
                    fontSize: '0.9rem',
                    color: 'var(--text-secondary)',
                    lineHeight: 1.7,
                    margin: '0 0 20px',
                    fontStyle: 'italic',
                  }}
                >
                  “{testimonial.review}”
                </p>
                <div style={{ display: 'flex', alignItems: 'center', gap: 12 }}>
                  {testimonial.avatar?.url ? (
                    <img
                      src={testimonial.avatar.url}
                      alt={testimonial.customerName || 'Customer'}
                      loading="lazy"
                      style={{ width: 40, height: 40, borderRadius: '50%', objectFit: 'cover' }}
                    />
                  ) : (
                    <div
                      style={{
                        width: 40,
                        height: 40,
                        borderRadius: '50%',
                        background: 'var(--accent-gradient)',
                        display: 'flex',
                        alignItems: 'center',
                        justifyContent: 'center',
                        color: 'white',
                        fontWeight: 800,
                        fontSize: '1rem',
                        fontFamily: 'Outfit, sans-serif',
                      }}
                    >
                      {(testimonial.customerName || '?')[0].toUpperCase()}
                    </div>
                  )}
                  <div>
                    <p style={{ fontWeight: 700, fontSize: '0.9rem', color: 'var(--text)', margin: 0 }}>
                      {testimonial.customerName}
                    </p>
                    {testimonial.location && (
                      <p style={{ fontSize: '0.75rem', color: 'var(--text-muted)', margin: 0 }}>
                        {testimonial.location}
                      </p>
                    )}
                  </div>
                </div>
              </motion.div>
            ))}
          </div>
        </section>
      )}

      {/* Exclusive Offers VIP Email Collection Banner */}
      <ExclusiveOffersBanner />

      {/* Brand Values */}
      <section className="section-padding section-py" style={{ maxWidth: 1280, margin: '0 auto' }}>
        <div
          style={{
            display: 'grid',
            gridTemplateColumns: 'repeat(auto-fit, minmax(200px, 1fr))',
            gap: 40,
          }}
        >
          {[
            {
              icon: <Crown size={32} color="var(--accent-gold)" strokeWidth={1.5} />,
              title: 'Premium Quality',
              desc: 'Every piece is curated with care for exceptional craftsmanship.',
            },
            {
              icon: <Sparkles size={32} color="var(--accent)" strokeWidth={1.5} />,
              title: 'Unique Designs',
              desc: "Exclusive collections you won't find anywhere else.",
            },
            {
              icon: <MessageCircle size={32} color="#10B981" strokeWidth={1.5} />,
              title: 'Easy Ordering',
              desc: 'Simple WhatsApp-based ordering with instant confirmation.',
            },
            {
              icon: <Heart size={32} color="#EF4444" strokeWidth={1.5} />,
              title: 'Made with Love',
              desc: 'Passion-driven accessories that celebrate your beauty.',
            },
          ].map(({ icon, title, desc }, index) => (
            <motion.div
              key={title}
              initial={{ opacity: 0, y: 20 }}
              whileInView={{ opacity: 1, y: 0 }}
              viewport={{ once: true }}
              transition={{ delay: index * 0.1 }}
              style={{ textAlign: 'center' }}
            >
              <div
                style={{
                  display: 'flex',
                  justifyContent: 'center',
                  background: 'var(--bg-secondary)',
                  width: 64,
                  height: 64,
                  borderRadius: '50%',
                  alignItems: 'center',
                  margin: '0 auto 16px',
                }}
              >
                {icon}
              </div>
              <h3
                style={{
                  fontFamily: 'Outfit, sans-serif',
                  fontWeight: 700,
                  fontSize: '1.05rem',
                  color: 'var(--text)',
                  margin: '0 0 10px',
                }}
              >
                {title}
              </h3>
              <p style={{ fontSize: '0.85rem', color: 'var(--text-secondary)', margin: 0, lineHeight: 1.6 }}>
                {desc}
              </p>
            </motion.div>
          ))}
        </div>
      </section>
    </div>
  );
};

export default Home;