import React, { Suspense, lazy, useContext, useEffect } from 'react';
import { BrowserRouter as Router, Routes, Route, Navigate } from 'react-router-dom';
import { AuthProvider, AuthContext } from './context/AuthContext';
import { CartProvider, CartContext } from './context/CartContext';
import { WishlistProvider, WishlistContext } from './context/WishlistContext';
import { NotificationProvider } from './context/NotificationContext';
import { ThemeProvider } from './context/ThemeContext';
import Navbar from './components/Navbar';
import Footer from './components/Footer';
import BottomNav from './components/BottomNav';
import ScrollToTop from './components/ScrollToTop';
import PageTracker from './components/PageTracker';
import ProductDetailSkeleton from './components/ProductDetailSkeleton';

const CHUNK_RELOAD_KEY = 'pg_chunk_reload_at';

/**
 * Wraps React.lazy with automatic one-time recovery when a stale deployment or
 * HMR chunk hash fails to load.
 */
const lazyWithRetry = (importer) =>
  lazy(async () => {
    try {
      const mod = await importer();
      try {
        sessionStorage.removeItem(CHUNK_RELOAD_KEY);
      } catch {}
      return mod;
    } catch (err) {
      const isChunkError =
        err?.name === 'ChunkLoadError' ||
        /Loading chunk [\w-]+ failed|Failed to fetch dynamically imported module/i.test(err?.message || '');

      if (isChunkError && typeof window !== 'undefined') {
        try {
          const lastReload = Number(sessionStorage.getItem(CHUNK_RELOAD_KEY) || 0);
          if (!lastReload || Date.now() - lastReload > 15000) {
            sessionStorage.setItem(CHUNK_RELOAD_KEY, String(Date.now()));
            window.location.reload();
            return new Promise(() => {});
          }
        } catch {}
      }
      throw err;
    }
  });

class RouteErrorBoundary extends React.Component {
  constructor(props) {
    super(props);
    this.state = { hasError: false, error: null };
  }

  static getDerivedStateFromError(error) {
    return { hasError: true, error };
  }

  componentDidCatch(error) {
    console.error('[RouteErrorBoundary]', error);
  }

  render() {
    if (this.state.hasError) {
      return (
        <div
          style={{
            minHeight: '65vh',
            display: 'flex',
            flexDirection: 'column',
            alignItems: 'center',
            justifyContent: 'center',
            padding: '24px 16px',
            textAlign: 'center',
            gap: 12,
          }}
        >
          <h2
            style={{
              margin: 0,
              fontFamily: '"Cormorant Garamond", Georgia, serif',
              fontSize: '1.65rem',
              color: 'var(--text)',
            }}
          >
            New update available
          </h2>
          <p style={{ margin: 0, maxWidth: 380, fontSize: '0.88rem', color: 'var(--text-secondary)', lineHeight: 1.5 }}>
            A fresh version of this page was loaded. Please refresh to continue seamlessly.
          </p>
          <button
            type="button"
            onClick={() => window.location.reload()}
            style={{
              marginTop: 4,
              padding: '10px 22px',
              borderRadius: 999,
              border: 'none',
              background: 'var(--accent-gradient, linear-gradient(135deg, #C4386C, #8A2BE2))',
              color: '#FFFFFF',
              fontSize: '0.84rem',
              fontWeight: 700,
              cursor: 'pointer',
              boxShadow: '0 6px 20px rgba(196, 56, 108, 0.28)',
            }}
          >
            Refresh Page
          </button>
        </div>
      );
    }
    return this.props.children;
  }
}

// Lazy loaded pages for performance optimization
const Home        = lazyWithRetry(() => import('./pages/Home'));
const Categories  = lazyWithRetry(() => import('./pages/Categories'));
const CategoryPage= lazyWithRetry(() => import('./pages/CategoryPage'));
const ProductDetail = lazyWithRetry(() => import('./pages/ProductDetail'));
const Search      = lazyWithRetry(() => import('./pages/Search'));
const Cart        = lazyWithRetry(() => import('./pages/Cart'));
const Checkout    = lazyWithRetry(() => import('./pages/Checkout'));
const Offers      = lazyWithRetry(() => import('./pages/Offers'));
const Wishlist    = lazyWithRetry(() => import('./pages/Wishlist'));
const Login       = lazyWithRetry(() => import('./pages/Login'));
const Register    = lazyWithRetry(() => import('./pages/Register'));
const Account     = lazyWithRetry(() => import('./pages/Account'));
const OrderDetail = lazyWithRetry(() => import('./pages/OrderDetail'));
const Policies    = lazyWithRetry(() => import('./pages/Policies'));

// Route-aware fallback loader (matches ProductDetail geometry to eliminate CLS)
const PageLoader = () => {
  if (typeof window !== 'undefined' && window.location.pathname.startsWith('/product/')) {
    return <ProductDetailSkeleton />;
  }
  return (
    <div style={{ minHeight: '100vh', display: 'flex', alignItems: 'center', justifyContent: 'center' }}>
      <div className="skeleton" style={{ width: 60, height: 60, borderRadius: '50%' }} />
    </div>
  );
};

/**
 * AuthSyncBridge — Runs inside all three providers so it can call
 * syncWithServer on both CartContext and WishlistContext when the user
 * becomes authenticated (e.g. page reload with existing token or fresh login).
 */
const AuthSyncBridge = () => {
  const { user, getToken } = useContext(AuthContext);
  const { syncWithServer: syncCart, loadServerCart } = useContext(CartContext);
  const { syncWithServer: syncWishlist, loadServerWishlist } = useContext(WishlistContext);

  useEffect(() => {
    if (!user) return;
    const token = getToken();
    if (!token) return;

    // Check if there are guest items pending merge.
    const hasGuestCart     = Boolean(localStorage.getItem('prettyglitz_cart'));
    const hasGuestWishlist = Boolean(localStorage.getItem('prettyglitz_wishlist'));

    if (hasGuestCart) {
      syncCart(token);
    } else {
      loadServerCart();
    }

    if (hasGuestWishlist) {
      syncWishlist(token);
    } else {
      loadServerWishlist();
    }
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [user]);

  return null;
};

function App() {
  return (
    <ThemeProvider>
      <Router>
        <AuthProvider>
          <CartProvider>
            <WishlistProvider>
              <NotificationProvider>
                <AuthSyncBridge />
                <ScrollToTop />
                <PageTracker />
                <div className="flex flex-col min-h-screen" style={{ position: 'relative', zIndex: 1 }}>
                  <Navbar />
                  <main className="flex-grow" style={{ minHeight: '100vh' }}>
                    <RouteErrorBoundary>
                      <Suspense fallback={<PageLoader />}>
                      <Routes>
                        {/* ── Existing routes (UNCHANGED) ── */}
                        <Route path="/"                          element={<Home />} />
                        <Route path="/products"                 element={<Navigate to="/categories" replace />} />
                        <Route path="/categories"              element={<Categories />} />
                        <Route path="/collections"             element={<Categories />} />
                        <Route path="/category/:categoryName"                  element={<CategoryPage />} />
                        <Route path="/category/:categoryName/:subcategoryName" element={<CategoryPage />} />
                        <Route path="/product/:id"                             element={<ProductDetail />} />
                        <Route path="/products/:id"                            element={<ProductDetail />} />
                        <Route path="/search"                  element={<Search />} />
                        <Route path="/offers"                  element={<Offers />} />
                        <Route path="/cart"                    element={<Cart />} />
                        <Route path="/checkout"                element={<Checkout />} />

                        {/* ── New customer routes ── */}
                        <Route path="/wishlist"                element={<Wishlist />} />
                        <Route path="/login"                   element={<Login />} />
                        <Route path="/register"               element={<Register />} />
                        <Route path="/account"                element={<Account />} />
                        <Route path="/order/:orderId"         element={<OrderDetail />} />
                        <Route path="/orders/:orderId"        element={<OrderDetail />} />
                        <Route path="/track-order"            element={<Navigate to="/account" replace />} />

                        {/* ── Customer Policy & Care Routes ── */}
                        <Route path="/shipping-policy"             element={<Policies />} />
                        <Route path="/cancellation-refund-policy" element={<Policies />} />
                        <Route path="/return-refund-policy"        element={<Policies />} />
                        <Route path="/privacy-policy"              element={<Policies />} />
                        <Route path="/terms-and-conditions"        element={<Policies />} />
                        <Route path="/terms"                       element={<Policies />} />
                      </Routes>
                      </Suspense>
                    </RouteErrorBoundary>
                  </main>
                  <Footer />
                  <BottomNav />
                </div>
              </NotificationProvider>
            </WishlistProvider>
          </CartProvider>
        </AuthProvider>
      </Router>
    </ThemeProvider>
  );
}

export default App;
