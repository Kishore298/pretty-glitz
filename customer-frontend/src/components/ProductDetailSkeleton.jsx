import React from 'react';

/**
 * Route-matched skeleton for `/product/:id` used by both App Suspense fallback
 * and ProductDetail's loading state so layout geometry matches frame-to-frame (zero CLS).
 */
const ProductDetailSkeleton = () => (
  <div className="product-detail-page" aria-busy="true" aria-label="Loading product details">
    <div className="product-detail-container">
      {/* Matches .product-detail-breadcrumb exact line height & margin */}
      <div className="product-detail-breadcrumb" aria-hidden="true">
        <span className="skeleton" style={{ display: 'inline-block', width: 170, height: 14, borderRadius: 4 }} />
      </div>

      <div className="product-detail-layout">
        <div className="product-gallery-wrapper">
          <div className="skeleton product-detail-gallery-main" />
        </div>

        <div className="product-info-wrapper" style={{ display: 'flex', flexDirection: 'column', gap: 14 }}>
          <div className="skeleton" style={{ width: '78%', height: 34 }} />
          <div className="skeleton" style={{ width: '38%', height: 28 }} />
          <div style={{ display: 'flex', gap: 8, overflow: 'hidden' }}>
            <div className="skeleton" style={{ width: 74, height: 92, borderRadius: 12, flexShrink: 0 }} />
            <div className="skeleton" style={{ width: 74, height: 92, borderRadius: 12, flexShrink: 0 }} />
            <div className="skeleton" style={{ width: 74, height: 92, borderRadius: 12, flexShrink: 0 }} />
            <div className="skeleton" style={{ width: 74, height: 92, borderRadius: 12, flexShrink: 0 }} />
          </div>
          <div className="skeleton" style={{ width: '100%', height: 48, borderRadius: 12, marginTop: 6 }} />
          <div className="skeleton" style={{ width: '100%', height: 56, borderRadius: 14, marginTop: 14 }} />
          <div className="skeleton" style={{ width: '100%', height: 56, borderRadius: 14 }} />
        </div>
      </div>
    </div>
  </div>
);

export default ProductDetailSkeleton;
