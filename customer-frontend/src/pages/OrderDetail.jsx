import React, { useEffect, useState, useContext } from 'react';
import { Link, useParams, useNavigate, useLocation, Navigate } from 'react-router-dom';
import { motion } from 'framer-motion';
import {
  ArrowLeft,
  Package,
  Truck,
  CheckCircle2,
  Clock,
  MapPin,
  CreditCard,
  Copy,
  Check,
  ExternalLink,
  ShieldAlert,
  Phone,
  Sparkles,
  ShoppingBag,
} from 'lucide-react';
import { AuthContext } from '../context/AuthContext';
import { useTheme } from '../context/ThemeContext';
import api from '../utils/api';
import { optimizeImageUrl } from '../utils/cloudinary';
import { getProductUrl } from '../utils/urlHelper';
import { goBackInApp } from '../utils/navigationHelper';
import { formatProductName } from '../utils/formatHelper';
import { formatDisplayPhone, isIndiaCountry } from '../utils/countryPhoneHelper';
import logoImg from '../assets/pretty-glitz-logo.webp';

const STATUS_LABELS = {
  PENDING: 'Pending',
  PENDING_WHATSAPP: 'Awaiting Confirmation',
  CONFIRMED: 'Confirmed',
  PROCESSING: 'Processing',
  DISPATCHED: 'Dispatched',
  CANCELLED: 'Cancelled',
};

const STATUS_STYLES = {
  PENDING: { bg: 'rgba(245, 158, 11, 0.12)', text: '#F59E0B', border: 'rgba(245, 158, 11, 0.3)' },
  PENDING_WHATSAPP: { bg: 'rgba(245, 158, 11, 0.12)', text: '#F59E0B', border: 'rgba(245, 158, 11, 0.3)' },
  CONFIRMED: { bg: 'rgba(59, 130, 246, 0.12)', text: '#3B82F6', border: 'rgba(59, 130, 246, 0.3)' },
  PROCESSING: { bg: 'rgba(236, 72, 153, 0.12)', text: '#EC4899', border: 'rgba(236, 72, 153, 0.3)' },
  DISPATCHED: { bg: 'rgba(139, 92, 246, 0.12)', text: '#8B5CF6', border: 'rgba(139, 92, 246, 0.3)' },
  CANCELLED: { bg: 'rgba(239, 68, 68, 0.12)', text: '#EF4444', border: 'rgba(239, 68, 68, 0.3)' },
};

const TIMELINE_STEPS = [
  { key: 'CONFIRMED', label: 'Confirmed', dateField: 'confirmedAt' },
  { key: 'PROCESSING', label: 'Processing', dateField: 'processingAt' },
  { key: 'DISPATCHED', label: 'Dispatched', dateField: 'dispatchedAt' },
];

const OrderDetail = () => {
  const { orderId } = useParams();
  const navigate = useNavigate();
  const location = useLocation();
  const { user, loading: authLoading } = useContext(AuthContext);
  const { isDark } = useTheme();

  const [order, setOrder] = useState(null);
  const [loading, setLoading] = useState(true);
  const [accessDenied, setAccessDenied] = useState(false);
  const [errorMessage, setErrorMessage] = useState('');
  const [copiedTracking, setCopiedTracking] = useState(false);

  useEffect(() => {
    if (authLoading || !user || !orderId) return;

    let cancelled = false;
    setLoading(true);
    setAccessDenied(false);
    setErrorMessage('');

    api
      .get(`/orders/my-orders/${encodeURIComponent(orderId)}`)
      .then((res) => {
        if (!cancelled) {
          setOrder(res.data?.order || null);
        }
      })
      .catch((err) => {
        if (cancelled) return;
        const status = err.response?.status;
        if (status === 403 || status === 401) {
          setAccessDenied(true);
          setErrorMessage(
            err.response?.data?.message || 'Access denied. You can only view details for orders placed from your account.'
          );
        } else if (status === 404) {
          setErrorMessage('Order not found in your account.');
        } else {
          setErrorMessage('Could not load order details right now.');
        }
      })
      .finally(() => {
        if (!cancelled) setLoading(false);
      });

    return () => {
      cancelled = true;
    };
  }, [authLoading, user, orderId]);

  if (!authLoading && !user) {
    return <Navigate to="/login" state={{ from: location }} replace />;
  }

  const handleCopyTracking = () => {
    if (!order?.trackingId) return;
    try {
      navigator.clipboard.writeText(order.trackingId);
      setCopiedTracking(true);
      setTimeout(() => setCopiedTracking(false), 2500);
    } catch {
      // silent
    }
  };

  const formatDateTime = (dt) => {
    if (!dt) return '';
    return new Date(dt).toLocaleString('en-IN', {
      day: 'numeric',
      month: 'short',
      year: 'numeric',
      hour: '2-digit',
      minute: '2-digit',
    });
  };

  if (loading || authLoading) {
    return (
      <div style={{ minHeight: '80vh', paddingTop: 'calc(var(--nav-height, 76px) + 28px)', paddingBottom: 80 }}>
        <div className="section-padding" style={{ maxWidth: 920, margin: '0 auto' }}>
          <div className="skeleton" style={{ width: 150, height: 32, borderRadius: 999, marginBottom: 18 }} />
          <div className="skeleton" style={{ width: '100%', height: 220, borderRadius: 20, marginBottom: 16 }} />
          <div className="skeleton" style={{ width: '100%', height: 180, borderRadius: 20 }} />
        </div>
      </div>
    );
  }

  if (!order || accessDenied || errorMessage) {
    return (
      <div
        style={{
          minHeight: '80vh',
          paddingTop: 'calc(var(--nav-height, 76px) + 32px)',
          paddingBottom: 90,
          display: 'flex',
          alignItems: 'center',
          justifyContent: 'center',
          paddingLeft: 16,
          paddingRight: 16,
        }}
      >
        <div
          style={{
            maxWidth: 460,
            width: '100%',
            background: 'var(--bg-card)',
            border: '1px solid var(--border)',
            borderRadius: 22,
            padding: '34px 28px',
            textAlign: 'center',
            boxShadow: '0 14px 40px var(--shadow)',
          }}
        >
          <div
            style={{
              width: 62,
              height: 62,
              borderRadius: '50%',
              background: 'rgba(239, 68, 68, 0.12)',
              color: '#EF4444',
              display: 'flex',
              alignItems: 'center',
              justifyContent: 'center',
              margin: '0 auto 16px',
            }}
          >
            <ShieldAlert size={30} />
          </div>
          <h2
            style={{
              fontFamily: '"Cormorant Garamond", Georgia, serif',
              fontSize: '1.55rem',
              fontWeight: 700,
              color: 'var(--text)',
              margin: '0 0 8px',
            }}
          >
            {accessDenied ? 'Restricted Order Access' : 'Order Not Found'}
          </h2>
          <p style={{ fontSize: '0.88rem', color: 'var(--text-secondary)', lineHeight: 1.55, margin: '0 0 22px' }}>
            {errorMessage || 'We could not locate this order on your account.'}
          </p>
          <Link
            to="/account"
            style={{
              display: 'inline-flex',
              alignItems: 'center',
              gap: 8,
              padding: '10px 22px',
              borderRadius: 999,
              background: 'var(--accent-gradient, linear-gradient(135deg, #C4386C, #8A2BE2))',
              color: '#FFFFFF',
              textDecoration: 'none',
              fontSize: '0.84rem',
              fontWeight: 700,
            }}
          >
            <ArrowLeft size={15} />
            Back to My Orders
          </Link>
        </div>
      </div>
    );
  }

  const sStyle = STATUS_STYLES[order.status] || STATUS_STYLES.CONFIRMED;
  const statusLabel = STATUS_LABELS[order.status] || order.status.replace('_', ' ');
  const currentStepIdx = TIMELINE_STEPS.findIndex((s) => s.key === order.status);
  const computedItemsSum = (order.items || []).reduce(
    (sum, item) => sum + Number(item.price || 0) * Number(item.quantity || 1),
    0
  );
  const rawShipping = Number(order.shippingCharge || 0);
  const effectiveShipping =
    rawShipping > 0
      ? rawShipping
      : !order.isInternationalShipping &&
        !(order.customer?.country && !isIndiaCountry(order.customer.country)) &&
        computedItemsSum > 0 &&
        Number(order.totalAmount || 0) > computedItemsSum
      ? Math.max(0, Number(order.totalAmount || 0) - computedItemsSum)
      : 0;
  const itemsSubtotal =
    Number(order.itemsSubtotal) > 0 &&
    Number(order.itemsSubtotal) + effectiveShipping === Number(order.totalAmount || 0)
      ? Number(order.itemsSubtotal)
      : computedItemsSum > 0
      ? computedItemsSum
      : Math.max(0, Number(order.totalAmount || 0) - effectiveShipping);
  const progressRatio =
    TIMELINE_STEPS.length > 1 && currentStepIdx >= 0
      ? currentStepIdx === 0
        ? 0
        : Math.min(100, Math.round((currentStepIdx / (TIMELINE_STEPS.length - 1)) * 100))
      : 0;
  const cardSurface = isDark ? 'var(--bg-card)' : '#FFFFFF';
  const subtleShadow = isDark ? 'none' : '0 4px 20px rgba(0, 0, 0, 0.03)';

  return (
    <div style={{ paddingTop: 'calc(var(--nav-height, 76px) + 12px)', paddingBottom: 20 }}>
      <div className="section-padding" style={{ maxWidth: 860, margin: '0 auto' }}>

        {/* Top Minimal Navigation Bar */}
        <div
          style={{
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'space-between',
            flexWrap: 'wrap',
            gap: 10,
            marginBottom: 12,
            paddingBottom: 10,
            borderBottom: '1px solid var(--border)',
          }}
        >
          <div style={{ display: 'flex', alignItems: 'center', gap: 10 }}>
            <button
              type="button"
              onClick={() => goBackInApp(navigate, '/account')}
              aria-label="Back to My Orders"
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
              }}
            >
              <ArrowLeft size={16} />
            </button>
            <div>
              <h1
                style={{
                  margin: 0,
                  fontFamily: '"Cormorant Garamond", Georgia, serif',
                  fontSize: 'clamp(1.2rem, 3vw, 1.5rem)',
                  fontWeight: 700,
                  color: 'var(--text)',
                  lineHeight: 1.15,
                }}
              >
                Order Details
              </h1>
              <div style={{ fontSize: '0.75rem', color: 'var(--text-secondary)', marginTop: 1 }}>
                #{order.orderId} &bull; {formatDateTime(order.createdAt)}
              </div>
            </div>
          </div>

          <span
            style={{
              display: 'inline-flex',
              alignItems: 'center',
              gap: 6,
              fontSize: '0.74rem',
              fontWeight: 700,
              padding: '5px 12px',
              borderRadius: 999,
              background: sStyle.bg,
              color: sStyle.text,
              border: `1px solid ${sStyle.border}`,
              letterSpacing: '0.02em',
            }}
          >
            <span aria-hidden="true" style={{ width: 6, height: 6, borderRadius: '50%', background: sStyle.text }} />
            {statusLabel}
          </span>
        </div>

        {/* Unified Single Editorial Receipt Card */}
        <motion.div
          initial={{ opacity: 0, y: 10 }}
          animate={{ opacity: 1, y: 0 }}
          style={{
            background: cardSurface,
            border: '1px solid var(--border)',
            borderRadius: 18,
            overflow: 'hidden',
            boxShadow: subtleShadow,
          }}
        >
          {/* Section 1: Reference, Total & Fulfillment Stepper */}
          <div style={{ padding: '18px 20px' }}>
            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: 12 }}>
              <div>
                <div style={{ fontSize: '0.7rem', fontWeight: 700, textTransform: 'uppercase', letterSpacing: '0.08em', color: 'var(--text-muted)' }}>
                  Order Reference
                </div>
                <div style={{ fontSize: '1.05rem', fontWeight: 700, color: 'var(--text)', marginTop: 2 }}>
                  #{order.orderId}
                </div>
              </div>

              <div style={{ textAlign: 'right' }}>
                <div style={{ fontSize: '0.7rem', fontWeight: 700, textTransform: 'uppercase', letterSpacing: '0.08em', color: 'var(--text-muted)' }}>
                  Total {order.paymentStatus === 'PAID' ? 'Paid' : 'Amount'}
                </div>
                <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'flex-end', gap: 8, marginTop: 2 }}>
                  {order.paymentStatus === 'PAID' && (
                    <span style={{ fontSize: '0.68rem', fontWeight: 700, color: '#10B981', background: 'rgba(16, 185, 129, 0.1)', padding: '2px 8px', borderRadius: 999 }}>
                      ✓ Paid
                    </span>
                  )}
                  <span style={{ fontFamily: 'Outfit, sans-serif', fontSize: '1.25rem', fontWeight: 800, color: 'var(--text)' }}>
                    ₹{Number(order.totalAmount || 0).toLocaleString('en-IN')}
                  </span>
                </div>
              </div>
            </div>

            {order.status !== 'CANCELLED' ? (
              <div style={{ marginTop: 18, paddingTop: 16, borderTop: '1px solid var(--border)', position: 'relative' }}>
                <div
                  aria-hidden="true"
                  style={{
                    position: 'absolute',
                    top: 30,
                    left: '16.5%',
                    right: '16.5%',
                    height: 2,
                    background: 'var(--border)',
                    borderRadius: 999,
                    overflow: 'hidden',
                  }}
                >
                  <div
                    style={{
                      width: `${progressRatio}%`,
                      height: '100%',
                      background: 'var(--accent-gradient, linear-gradient(90deg, #C4386C, #8A2BE2))',
                      transition: 'width 0.35s ease',
                    }}
                  />
                </div>

                <div style={{ display: 'grid', gridTemplateColumns: 'repeat(3, 1fr)', gap: 6, position: 'relative', zIndex: 1 }}>
                  {TIMELINE_STEPS.map((step, idx) => {
                    const isCompleted = currentStepIdx >= idx || Boolean(order[step.dateField]);
                    return (
                      <div key={step.key} style={{ display: 'flex', flexDirection: 'column', alignItems: 'center', textAlign: 'center', gap: 5 }}>
                        <div
                          style={{
                            width: 28,
                            height: 28,
                            borderRadius: '50%',
                            background: isCompleted
                              ? 'var(--accent-gradient, linear-gradient(135deg, #C4386C, #8A2BE2))'
                              : cardSurface,
                            border: isCompleted ? 'none' : '1.5px solid var(--border-strong)',
                            color: isCompleted ? '#FFFFFF' : 'var(--text-muted)',
                            display: 'flex',
                            alignItems: 'center',
                            justifyContent: 'center',
                            boxShadow: isCompleted ? '0 3px 10px rgba(196, 56, 108, 0.28)' : 'none',
                          }}
                        >
                          {isCompleted ? <CheckCircle2 size={14} /> : <Clock size={13} />}
                        </div>
                        <div style={{ fontSize: '0.72rem', fontWeight: isCompleted ? 700 : 500, color: isCompleted ? 'var(--text)' : 'var(--text-muted)' }}>
                          {step.label}
                        </div>
                      </div>
                    );
                  })}
                </div>
              </div>
            ) : (
              <div style={{ marginTop: 14, padding: '10px 12px', borderRadius: 10, background: 'rgba(239, 68, 68, 0.08)', border: '1px solid rgba(239, 68, 68, 0.25)', color: '#EF4444', fontSize: '0.82rem', fontWeight: 600 }}>
                This order was cancelled{order.cancelledAt ? ` on ${formatDateTime(order.cancelledAt)}` : ''}.
              </div>
            )}

            {order.trackingId && (
              <div
                style={{
                  marginTop: 14,
                  padding: '10px 12px',
                  borderRadius: 12,
                  background: isDark ? 'rgba(139, 92, 246, 0.1)' : 'rgba(139, 92, 246, 0.06)',
                  border: '1px solid rgba(139, 92, 246, 0.24)',
                  display: 'flex',
                  alignItems: 'center',
                  justifyContent: 'space-between',
                  flexWrap: 'wrap',
                  gap: 10,
                }}
              >
                <div style={{ display: 'flex', alignItems: 'center', gap: 10 }}>
                  <div style={{ width: 32, height: 32, borderRadius: 8, background: 'rgba(139, 92, 246, 0.16)', color: '#8B5CF6', display: 'flex', alignItems: 'center', justifyContent: 'center' }}>
                    <Truck size={15} />
                  </div>
                  <div>
                    <div style={{ fontSize: '0.68rem', color: 'var(--text-secondary)', fontWeight: 700, textTransform: 'uppercase', letterSpacing: '0.05em' }}>
                      {order.courierPartner || 'ST Courier'} Tracking ID
                    </div>
                    <div style={{ display: 'flex', alignItems: 'center', gap: 8, marginTop: 1, flexWrap: 'wrap' }}>
                      <span style={{ fontFamily: 'monospace', fontWeight: 700, fontSize: '0.88rem', color: 'var(--text)' }}>
                        AWB: {order.trackingId}
                      </span>
                      <button
                        type="button"
                        onClick={handleCopyTracking}
                        style={{
                          background: copiedTracking ? 'rgba(16, 185, 129, 0.15)' : cardSurface,
                          border: `1px solid ${copiedTracking ? '#10B981' : 'var(--border)'}`,
                          color: copiedTracking ? '#10B981' : 'var(--text)',
                          borderRadius: 6,
                          padding: '2px 8px',
                          fontSize: '0.68rem',
                          fontWeight: 600,
                          cursor: 'pointer',
                          display: 'inline-flex',
                          alignItems: 'center',
                          gap: 4,
                        }}
                      >
                        {copiedTracking ? <Check size={11} /> : <Copy size={11} />}
                        {copiedTracking ? 'Copied' : 'Copy AWB'}
                      </button>
                    </div>
                  </div>
                </div>
                <a
                  href={
                    order.courierPartner?.toLowerCase().includes('blue')
                      ? `https://www.bluedart.com/tracking?trackNo=${encodeURIComponent(order.trackingId)}`
                      : 'https://stcourier.com/track/shipment'
                  }
                  target="_blank"
                  rel="noopener noreferrer"
                  style={{
                    display: 'inline-flex',
                    alignItems: 'center',
                    gap: 5,
                    padding: '6px 12px',
                    borderRadius: 999,
                    background: '#7C3AED',
                    color: '#FFFFFF',
                    textDecoration: 'none',
                    fontSize: '0.75rem',
                    fontWeight: 700,
                  }}
                >
                  <span>Track Parcel</span>
                  <ExternalLink size={12} />
                </a>
              </div>
            )}
          </div>

          {/* Section 2: Ordered Items */}
          <div style={{ padding: '14px 20px', borderTop: '1px solid var(--border)' }}>
            <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', marginBottom: 6 }}>
              <div style={{ display: 'flex', alignItems: 'center', gap: 7 }}>
                <Package size={15} style={{ color: 'var(--accent, #C4386C)' }} />
                <h2 style={{ margin: 0, fontFamily: '"Cormorant Garamond", Georgia, serif', fontSize: '1.12rem', fontWeight: 700, color: 'var(--text)' }}>
                  Items Ordered
                </h2>
              </div>
              <span
                style={{
                  fontSize: '0.72rem',
                  fontWeight: 600,
                  color: 'var(--text-secondary)',
                  background: isDark ? 'rgba(255, 255, 255, 0.06)' : '#FAF4EC',
                  border: '1px solid var(--border)',
                  padding: '2px 10px',
                  borderRadius: 999,
                }}
              >
                {order.items?.length || 0} item{(order.items?.length || 0) !== 1 ? 's' : ''}
              </span>
            </div>

            <div>
              {(order.items || []).map((item, idx) => {
                const productLink = item.product ? getProductUrl({ _id: item.product, name: item.name }) : null;
                const isLast = idx === (order.items?.length || 0) - 1;
                return (
                  <div
                    key={idx}
                    style={{
                      display: 'flex',
                      alignItems: 'center',
                      justifyContent: 'space-between',
                      gap: 12,
                      padding: '10px 0',
                      borderBottom: isLast ? 'none' : '1px solid var(--border)',
                    }}
                  >
                    <div style={{ display: 'flex', alignItems: 'center', gap: 11, minWidth: 0 }}>
                      <div
                        style={{
                          width: 48,
                          height: 48,
                          borderRadius: 9,
                          overflow: 'hidden',
                          background: 'var(--bg-secondary)',
                          border: '1px solid var(--border)',
                          flexShrink: 0,
                          display: 'flex',
                          alignItems: 'center',
                          justifyContent: 'center',
                        }}
                      >
                        {item.image ? (
                          <img
                            src={optimizeImageUrl(item.image, 400)}
                            alt={formatProductName(item.name)}
                            onError={(e) => {
                              e.currentTarget.onerror = null;
                              e.currentTarget.src = logoImg;
                              e.currentTarget.style.objectFit = 'contain';
                              e.currentTarget.style.padding = '5px';
                            }}
                            style={{ width: '100%', height: '100%', objectFit: 'cover' }}
                          />
                        ) : (
                          <ShoppingBag size={16} style={{ color: 'var(--text-muted)' }} />
                        )}
                      </div>

                      <div style={{ minWidth: 0 }}>
                        {productLink ? (
                          <Link
                            to={productLink}
                            style={{
                              fontWeight: 600,
                              fontSize: '0.86rem',
                              color: 'var(--text)',
                              textDecoration: 'none',
                              display: 'block',
                              overflow: 'hidden',
                              textOverflow: 'ellipsis',
                              whiteSpace: 'nowrap',
                            }}
                          >
                            {formatProductName(item.name)}
                          </Link>
                        ) : (
                          <div style={{ fontWeight: 600, fontSize: '0.86rem', color: 'var(--text)' }}>{formatProductName(item.name)}</div>
                        )}
                        <div style={{ fontSize: '0.73rem', color: 'var(--text-secondary)', marginTop: 2 }}>
                          {[
                            item.colorName ? `Colour: ${item.colorName}` : null,
                            item.size ? `Size: ${item.size}` : null,
                            item.pieceCount ? `${item.pieceCount} pcs` : null,
                            `Qty: ${item.quantity}`,
                          ]
                            .filter(Boolean)
                            .join(' • ')}
                        </div>
                      </div>
                    </div>

                    <div style={{ textAlign: 'right', flexShrink: 0 }}>
                      <div style={{ fontWeight: 700, fontSize: '0.9rem', color: 'var(--text)', fontFamily: 'Outfit, sans-serif' }}>
                        ₹{(item.price * item.quantity).toLocaleString('en-IN')}
                      </div>
                      {item.quantity > 1 && (
                        <div style={{ fontSize: '0.68rem', color: 'var(--text-secondary)' }}>₹{item.price} each</div>
                      )}
                    </div>
                  </div>
                );
              })}
            </div>
          </div>

          {/* Section 3: Compact Footer Grid — Delivery Address & Payment Breakdown */}
          <div
            style={{
              padding: '16px 20px',
              borderTop: '1px solid var(--border)',
              background: cardSurface,
              display: 'grid',
              gridTemplateColumns: 'repeat(auto-fit, minmax(240px, 1fr))',
              gap: 18,
            }}
          >
            <div>
              <div style={{ display: 'flex', alignItems: 'center', gap: 7, marginBottom: 8 }}>
                <MapPin size={15} style={{ color: 'var(--accent, #C4386C)' }} />
                <h3 style={{ margin: 0, fontFamily: '"Cormorant Garamond", Georgia, serif', fontSize: '1.08rem', fontWeight: 700, color: 'var(--text)' }}>
                  Delivery Address
                </h3>
              </div>
              <div style={{ fontSize: '0.85rem', fontWeight: 700, color: 'var(--text)' }}>{order.customer?.name}</div>
              <div style={{ fontSize: '0.78rem', color: 'var(--text-secondary)', marginTop: 3, display: 'flex', alignItems: 'center', gap: 5 }}>
                <Phone size={12} />
                {formatDisplayPhone(order.customer?.mobile)}
              </div>
              <div style={{ fontSize: '0.8rem', color: 'var(--text-secondary)', marginTop: 6, lineHeight: 1.5 }}>
                {order.customer?.address}
                {(order.customer?.city || order.customer?.state || order.customer?.country || order.customer?.pincode) && (
                  <div>
                    {[
                      order.customer?.city,
                      order.customer?.state,
                      !isIndiaCountry(order.customer?.country) ? order.customer?.country : null,
                      order.customer?.pincode,
                    ]
                      .filter(Boolean)
                      .join(', ')}
                  </div>
                )}
              </div>
              {order.customer?.notes && (
                <div style={{ marginTop: 8, fontSize: '0.74rem', color: 'var(--text-secondary)', background: isDark ? 'rgba(255, 255, 255, 0.03)' : '#FAF6F2', border: '1px solid var(--border)', padding: '7px 11px', borderRadius: 10 }}>
                  <strong>Note:</strong> {order.customer.notes}
                </div>
              )}
            </div>

            <div>
              <div style={{ display: 'flex', alignItems: 'center', gap: 7, marginBottom: 8 }}>
                <CreditCard size={15} style={{ color: 'var(--accent, #C4386C)' }} />
                <h3 style={{ margin: 0, fontFamily: '"Cormorant Garamond", Georgia, serif', fontSize: '1.08rem', fontWeight: 700, color: 'var(--text)' }}>
                  Payment Summary
                </h3>
              </div>
              <div style={{ display: 'flex', flexDirection: 'column', gap: 7, fontSize: '0.81rem' }}>
                <div style={{ display: 'flex', justifyContent: 'space-between', color: 'var(--text-secondary)' }}>
                  <span>Items Subtotal</span>
                  <span style={{ color: 'var(--text)', fontWeight: 600 }}>₹{itemsSubtotal.toLocaleString('en-IN')}</span>
                </div>
                <div style={{ display: 'flex', justifyContent: 'space-between', color: 'var(--text-secondary)' }}>
                  <span>Shipping</span>
                  {effectiveShipping > 0 ? (
                    <span style={{ color: 'var(--text)', fontWeight: 600 }}>₹{effectiveShipping.toLocaleString('en-IN')}</span>
                  ) : order.isInternationalShipping || (order.customer?.country && !isIndiaCountry(order.customer.country)) ? (
                    <span style={{ color: isDark ? '#FBBF24' : '#B45309', fontWeight: 700 }}>Calculated on WhatsApp</span>
                  ) : (
                    <span style={{ color: '#10B981', fontWeight: 700 }}>FREE</span>
                  )}
                </div>
                <div style={{ display: 'flex', justifyContent: 'space-between', fontWeight: 800, fontSize: '0.94rem', color: 'var(--text)', paddingTop: 7, borderTop: '1px solid var(--border)' }}>
                  <span>Total Amount</span>
                  <span style={{ fontFamily: 'Outfit, sans-serif' }}>₹{Number(order.totalAmount || 0).toLocaleString('en-IN')}</span>
                </div>
                {order.paymentGatewayPaymentId && (
                  <div style={{ marginTop: 2, fontSize: '0.72rem', color: 'var(--text-secondary)' }}>
                    Payment ID: <span style={{ fontFamily: 'monospace', color: 'var(--text)' }}>{order.paymentGatewayPaymentId}</span>
                  </div>
                )}
                <div style={{ marginTop: 2, display: 'inline-flex', alignItems: 'center', gap: 5, fontSize: '0.72rem', color: 'var(--text-muted)' }}>
                  <Sparkles size={12} /> Handcrafted &amp; safely packaged by PrettyGlitz
                </div>
              </div>
            </div>
          </div>
        </motion.div>
      </div>
    </div>
  );
};

export default OrderDetail;
