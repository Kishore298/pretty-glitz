import { useEffect, useLayoutEffect, useRef } from 'react';
import { useLocation, useNavigationType } from 'react-router-dom';

/**
 * Universal Scroll Restoration & Management
 *
 * 1. Sets manual browser scroll restoration to prevent flickering / jarring animations.
 * 2. Continuously records scroll position keyed by path+search in sessionStorage.
 * 3. Restores exact previous scroll position instantly when:
 *    - Returning from Cart via "Continue Shopping" or link navigation (`restoreScrollY` in state).
 *    - Navigating back/forward via browser history (`POP` navigation).
 * 4. Keeps an artificial minHeight lock and ResizeObserver on #root until async sections
 *    (such as ProductDetail + Complete Your Look) mount and reach targetY.
 * 5. Resets to top (0, 0) on new forward (`PUSH`) navigations without overwriting the outgoing route's saved scroll.
 */
const ScrollToTop = () => {
  const location = useLocation();
  const navType = useNavigationType();
  const activeKeyRef = useRef(location.pathname + location.search);
  const isRestoringRef = useRef(false);

  // Ensure manual scroll restoration globally
  useEffect(() => {
    if ('scrollRestoration' in window.history) {
      window.history.scrollRestoration = 'manual';
    }
  }, []);

  // Continuously record scroll position per route
  useEffect(() => {
    const currentKey = location.pathname + location.search;

    // Track last browsing page (skip cart/wishlist/checkout/login) so "Continue Shopping" never loops
    const utilityRoutes = ['/cart', '/wishlist', '/checkout', '/login'];
    const isUtilityRoute = utilityRoutes.includes(location.pathname);
    if (!isUtilityRoute) {
      try {
        sessionStorage.setItem('pg_prev_page', currentKey + location.hash);
      } catch {}
    }

    const handleScroll = () => {
      if (activeKeyRef.current !== currentKey || isRestoringRef.current) return;
      const scrollY = window.scrollY || window.pageYOffset || document.documentElement.scrollTop || 0;
      try {
        sessionStorage.setItem(`pg_pos_${currentKey}`, String(Math.round(scrollY)));
        if (!isUtilityRoute) {
          sessionStorage.setItem('pg_prev_scroll', String(Math.round(scrollY)));
        }
      } catch {}
    };

    window.addEventListener('scroll', handleScroll, { passive: true });
    if (!isRestoringRef.current) {
      handleScroll();
    }

    return () => {
      window.removeEventListener('scroll', handleScroll);
    };
  }, [location.pathname, location.search, location.hash]);

  // Handle instant scroll restoration on route transition before paint
  useLayoutEffect(() => {
    const html = document.documentElement;
    const prevBehavior = html.style.scrollBehavior;
    const prevOverflowAnchor = html.style.overflowAnchor;

    const currentKey = location.pathname + location.search;
    // Update activeKeyRef synchronously BEFORE scrolling so the outgoing route's scroll listener never records 0
    activeKeyRef.current = currentKey;
    html.style.scrollBehavior = 'auto';

    let targetY = null;

    // Explicit state restore request (e.g. from Cart Continue Shopping)
    if (typeof location.state?.restoreScrollY === 'number' && !isNaN(location.state.restoreScrollY) && location.state.restoreScrollY >= 0) {
      targetY = location.state.restoreScrollY;
    } else if (navType === 'POP') {
      // Browser back/forward navigation: check saved route position
      try {
        const saved = sessionStorage.getItem(`pg_pos_${currentKey}`);
        if (saved !== null) {
          const parsed = parseInt(saved, 10);
          if (!isNaN(parsed) && parsed >= 0) {
            targetY = parsed;
          }
        }
      } catch {}
    }

    if (targetY !== null && targetY > 0) {
      isRestoringRef.current = true;
      html.style.overflowAnchor = 'none';

      const prevMinHeight = document.body.style.minHeight;
      const requiredHeight = targetY + window.innerHeight + 120;
      if (document.documentElement.scrollHeight < requiredHeight) {
        document.body.style.minHeight = `${requiredHeight}px`;
      }

      const instantRestore = () => {
        if (!isRestoringRef.current) return;
        try {
          window.scrollTo({ top: targetY, left: 0, behavior: 'instant' });
        } catch {
          window.scrollTo(0, targetY);
        }
      };

      let cleanedUp = false;
      let settleTimer = null;
      let maxTimer = null;
      let resizeObserver = null;

      const finishRestore = (reapplyScroll = true) => {
        if (cleanedUp) return;
        cleanedUp = true;
        clearTimeout(settleTimer);
        clearTimeout(maxTimer);
        if (resizeObserver) resizeObserver.disconnect();
        window.removeEventListener('touchstart', onUserInteract);
        window.removeEventListener('wheel', onUserInteract);
        window.removeEventListener('keydown', onKeyInteract);

        if (reapplyScroll) {
          try {
            window.scrollTo({ top: targetY, left: 0, behavior: 'instant' });
          } catch {
            window.scrollTo(0, targetY);
          }
        }
        document.body.style.minHeight = prevMinHeight;
        if (reapplyScroll) {
          try {
            window.scrollTo({ top: targetY, left: 0, behavior: 'instant' });
          } catch {
            window.scrollTo(0, targetY);
          }
        }
        html.style.scrollBehavior = prevBehavior;
        html.style.overflowAnchor = prevOverflowAnchor;
        isRestoringRef.current = false;
      };

      const onUserInteract = () => finishRestore(false);
      const onKeyInteract = (e) => {
        if (['ArrowUp', 'ArrowDown', 'PageUp', 'PageDown', 'Home', 'End', ' '].includes(e.key)) {
          finishRestore(false);
        }
      };

      window.addEventListener('touchstart', onUserInteract, { passive: true });
      window.addEventListener('wheel', onUserInteract, { passive: true });
      window.addEventListener('keydown', onKeyInteract, { passive: true });

      instantRestore();

      const rootEl = document.getElementById('root') || document.body;
      const checkHeightAndRestore = () => {
        if (cleanedUp || !isRestoringRef.current) return;
        instantRestore();
        const contentHeight = rootEl ? rootEl.scrollHeight : document.documentElement.scrollHeight;
        if (contentHeight >= targetY + window.innerHeight) {
          clearTimeout(settleTimer);
          settleTimer = setTimeout(() => finishRestore(true), 160);
        }
      };

      if (typeof ResizeObserver !== 'undefined' && rootEl) {
        resizeObserver = new ResizeObserver(checkHeightAndRestore);
        resizeObserver.observe(rootEl);
      }

      // Micro-retries for early hydration + 3.5s max fallback if page ends up shorter than targetY
      const t1 = setTimeout(checkHeightAndRestore, 50);
      const t2 = setTimeout(checkHeightAndRestore, 180);
      const t3 = setTimeout(checkHeightAndRestore, 450);
      maxTimer = setTimeout(() => finishRestore(true), 3500);

      return () => {
        clearTimeout(t1);
        clearTimeout(t2);
        clearTimeout(t3);
        finishRestore(false);
      };
    }

    // Target is 0 or default forward navigation: instant reset to top
    isRestoringRef.current = false;
    if (targetY === 0 || navType !== 'POP') {
      try {
        window.scrollTo({ top: 0, left: 0, behavior: 'instant' });
      } catch {
        window.scrollTo(0, 0);
      }
    }

    const raf = requestAnimationFrame(() => {
      html.style.scrollBehavior = prevBehavior;
      html.style.overflowAnchor = prevOverflowAnchor;
    });

    return () => cancelAnimationFrame(raf);
  }, [location, navType]);

  return null;
};

export default ScrollToTop;
