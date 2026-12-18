import React, { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { ChevronRight } from 'lucide-react';
import api from '../utils/api';
import ProductCard from '../components/ProductCard';
import ProductCardSkeleton from '../components/ProductCardSkeleton';
import { motion } from 'framer-motion';
import { sortWithInStockFirst } from '../utils/stockValidator';


const Offers = () => {
  const [products, setProducts] = useState([]);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    fetchOffers();
    const hasRestoreState = Boolean(
      window.history.state?.usr?.restoreScrollY !== undefined
    );
    if (!hasRestoreState) {
      try {
        window.scrollTo({ top: 0, left: 0, behavior: 'instant' });
      } catch {
        window.scrollTo(0, 0);
      }
    }
  }, []);

  const fetchOffers = async () => {
    setLoading(true);
    try {
      const { data } = await api.get('/products?isOffer=true&activeOnly=true');
      setProducts(sortWithInStockFirst(data));
    } catch (err) {
      console.error(err);
    }
    setLoading(false);
  };

  return (
    <div className="offers-page" style={{ paddingBottom: 100 }}>
      {/* Breadcrumb Bar aligned consistently with other pages */}
      <div className="section-padding" style={{ maxWidth: 1280, margin: '0 auto' }}>
        <div className="breadcrumb">
          <Link to="/">Home</Link>
          <ChevronRight size={11} className="separator" />
          <span style={{ color: 'var(--accent)', fontWeight: 600 }}>Special Offers</span>
        </div>
      </div>

      {/* ── Banner ────────────────────────────────────────────── */}
      <div className="page-banner offers-hero-banner" style={{ 
        background: 'var(--bg-secondary)',
        display: 'flex', alignItems: 'center', justifyContent: 'center',
        borderBottom: `1px solid var(--border)`,
        position: 'relative',
        overflow: 'hidden',
      }}>
        {/* Decorative background blob */}
        <div style={{
          position: 'absolute', top: '50%', left: '50%', transform: 'translate(-50%, -50%)',
          width: '60vw', height: '60vw', maxWidth: 800, maxHeight: 800,
          background: 'radial-gradient(circle, rgba(255,20,147,0.05) 0%, transparent 70%)',
          borderRadius: '50%', pointerEvents: 'none'
        }} />

        <div className="section-padding" style={{ position: 'relative', zIndex: 2, textAlign: 'center', width: '100%' }}>
          <motion.div initial={{ opacity: 0, y: 12 }} animate={{ opacity: 1, y: 0 }} transition={{ duration: 0.35 }}>
            <h1 style={{
              fontFamily: '"Cormorant Garamond", Georgia, serif', fontWeight: 700,
              fontSize: 'clamp(1.6rem, 3.8vw, 2.35rem)',
              lineHeight: 1.15,
              color: 'var(--text)', 
              margin: 0,
            }}>
              Special Offers
            </h1>
            <p style={{ 
              color: 'var(--text-secondary)', 
              margin: '4px auto 0',
              fontSize: 'clamp(0.84rem, 2.2vw, 0.95rem)',
              lineHeight: 1.4,
              maxWidth: 500,
            }}>
              Explore our exclusive deals and discounted collections.
            </p>
          </motion.div>
        </div>
      </div>

      {/* ── Product Grid ──────────────────────────────────────── */}
      <div className="section-padding offers-products-wrap" style={{ maxWidth: 1280, margin: '18px auto 0' }}>
        {loading ? (
          <div className="product-grid-4">
            {Array.from({ length: 8 }).map((_, i) => (
              <ProductCardSkeleton key={i} />
            ))}
          </div>
        ) : products.length === 0 ? (
          <motion.div initial={{ opacity: 0 }} animate={{ opacity: 1 }} style={{ textAlign: 'center', padding: '80px 0', color: 'var(--text-secondary)', fontSize: '1.1rem' }}>
            No special offers available at the moment. Check back later!
          </motion.div>
        ) : (
          <div className="product-grid-4">
            {products.map((p, i) => (
              <motion.div 
                key={p._id}
                initial={{ opacity: 0, y: 30 }}
                animate={{ opacity: 1, y: 0 }}
                transition={{ delay: i * 0.05, duration: 0.5 }}
                style={{ height: 'auto', alignSelf: 'start' }}
              >
                <ProductCard product={p} />
              </motion.div>
            ))}
          </div>
        )}
      </div>
    </div>
  );
};

export default Offers;
