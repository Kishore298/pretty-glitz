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
import logoImg from '../assets/pretty-glitz-logo.webp';

const STATUS_LABELS = {
  PENDING: 'Pending',
  PENDING_WHATSAPP: 'Awaiting Confirmation',
  CONFIRMED: 'Confirmed',
  PROCESSING: 'Processing',
  DISPATCHED: 'Dispatched',
  DELIVERED: 'Delivered',
  CANCELLED: 'Cancelled',
};

const STATUS_STYLES = {
  PENDING: { bg: 'rgba(245, 158, 11, 0.12)', text: '#F59E0B', border: 'rgba(245, 158, 11, 0.3)' },
  PENDING_WHATSAPP: { bg: 'rgba(245, 158, 11, 0.12)', text: '#F59E0B', border: 'rgba(245, 158, 11, 0.3)' },
  CONFIRMED: { bg: 'rgba(59, 130, 246, 0.12)', text: '#3B82F6', border: 'rgba(59, 130, 246, 0.3)' },
  PROCESSING: { bg: 'rgba(236, 72, 153, 0.12)', text: '#EC4899', border: 'rgba(236, 72, 153, 0.3)' },
  DISPATCHED: { bg: 'rgba(139, 92, 246, 0.12)', text: '#8B5CF6', border: 'rgba(139, 92, 246, 0.3)' },
  DELIVERED: { bg: 'rgba(16, 185, 129, 0.12)', text: '#10B981', border: 'rgba(16, 185, 129, 0.3)' },
  CANCELLED: { bg: 'rgba(239, 68, 68, 0.12)', text: '#EF4444', border: 'rgba(239, 68, 68, 0.3)' },
};

const TIMELINE_STEPS = [
  { key: 'CONFIRMED', label: 'Confirmed', dateField: 'confirmedAt' },
  { key: 'PROCESSING', label: 'Crafting', dateField: 'processingAt' },
  { key: 'DISPATCHED', label: 'Dispatched', dateField: 'dispatchedAt' },
  { key: 'DELIVERED', label: 'Delivered', dateField: 'deliveredAt' },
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

  return (
    <div style={{ minHeight: '90vh', paddingTop: 'calc(var(--nav-height, 76px) + 18px)', paddingBottom: 100 }}>
      <div className="section-padding" style={{ maxWidth: 960, margin: '0 auto' }}>
        {/* Back Nav */}
        <button
          type="button"
          onClick={() => navigate('/account')}
          style={{
            display: 'inline-flex',
            alignItems: 'center',
            gap: 8,
            background: 'var(--bg-card)',
            border: '1px solid var(--border)',
            borderRadius: 999,
            padding: '7px 14px',
            color: 'var(--text)',
            fontSize: '0.82rem',
            fontWeight: 600,
            cursor: 'pointer',
            marginBottom: 16,
          }}
        >
          <ArrowLeft size={15} />
          <span>Back to My Orders</span>
        </button>

        {/* Main Order Header Card */}
        <motion.div
          initial={{ opacity: 0, y: 12 }}
          animate={{ opacity: 1, y: 0 }}
          style={{
            background: 'var(--bg-card)',
            border: '1px solid var(--border)',
            borderRadius: 20,
            padding: '22px 24px',
            marginBottom: 18,
            boxShadow: '0 8px 28px var(--shadow)',
          }}
        >
          <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'flex-start', flexWrap: 'wrap', gap: 14 }}>
            <div>
              <div style={{ display: 'flex', alignItems: 'center', gap: 8, flexWrap: 'wrap' }}>
                <h1
                  style={{
                    margin: 0,
                    fontFamily: '"Cormorant Garamond", Georgia, serif',
                    fontSize: 'clamp(1.35rem, 3vw, 1.85rem)',
                    fontWeight: 700,
                    color: 'var(--text)',
                  }}
                >
                  Order #{order.orderId}
                </h1>
                {order.paymentStatus === 'PAID' && (
                  <span
                    style={{
                      fontSize: '0.72rem',
                      fontWeight: 700,
                      padding: '3px 10px',
                      borderRadius: 999,
                      background: 'rgba(16, 185, 129, 0.12)',
                      color: '#10B981',
                      border: '1px solid rgba(16, 185, 129, 0.3)',
                      textTransform: 'uppercase',
                    }}
                  >
                    Paid
                  </span>
                )}
                <span
                  style={{
                    fontSize: '0.72rem',
                    fontWeight: 700,
                    padding: '4px 11px',
                    borderRadius: 999,
                    background: sStyle.bg,
                    color: sStyle.text,
                    border: `1px solid ${sStyle.border}`,
                    textTransform: 'uppercase',
                    letterSpacing: '0.04em',
                  }}
                >
                  {statusLabel}
                </span>
              </div>
              <p style={{ margin: '6px 0 0', fontSize: '0.82rem', color: 'var(--text-secondary)' }}>
                Placed on {formatDateTime(order.createdAt)}
              </p>
            </div>

            <div style={{ textAlign: 'right' }}>
              <div style={{ fontSize: '0.74rem', color: 'var(--text-secondary)', fontWeight: 600 }}>Order Total</div>
              <div style={{ fontFamily: 'Outfit, sans-serif', fontSize: '1.45rem', fontWeight: 800, color: 'var(--text)' }}>
                ₹{Number(order.totalAmount || 0).toLocaleString('en-IN')}
              </div>
            </div>
          </div>

          {/* Order Fulfillment Progress Timeline */}
          {order.status !== 'CANCELLED' ? (
            <div
              style={{
                marginTop: 22,
                paddingTop: 18,
                borderTop: '1px solid var(--border)',
                display: 'grid',
                gridTemplateColumns: 'repeat(4, 1fr)',
                gap: 8,
              }}
            >
              {TIMELINE_STEPS.map((step, idx) => {
                const isCompleted = currentStepIdx >= idx || Boolean(order[step.dateField]);
                return (
                  <div key={step.key} style={{ display: 'flex', flexDirection: 'column', alignItems: 'center', textAlign: 'center', gap: 6 }}>
                    <div
                      style={{
                        width: 30,
                        height: 30,
                        borderRadius: '50%',
                        background: isCompleted ? 'var(--accent-gradient, linear-gradient(135deg, #C4386C, #8A2BE2))' : 'var(--bg-secondary)',
                        border: isCompleted ? 'none' : '1px solid var(--border-strong)',
                        color: isCompleted ? '#FFFFFF' : 'var(--text-muted)',
                        display: 'flex',
                        alignItems: 'center',
                        justifyContent: 'center',
                      }}
                    >
                      {isCompleted ? <CheckCircle2 size={15} /> : <Clock size={14} />}
                    </div>
                    <div style={{ fontSize: '0.74rem', fontWeight: isCompleted ? 700 : 500, color: isCompleted ? 'var(--text)' : 'var(--text-muted)' }}>
                      {step.label}
                    </div>
                  </div>
                );
              })}
            </div>
          ) : (
            <div style={{ marginTop: 16, padding: '10px 14px', borderRadius: 10, background: 'rgba(239, 68, 68, 0.08)', border: '1px solid rgba(239, 68, 68, 0.25)', color: '#EF4444', fontSize: '0.82rem', fontWeight: 600 }}>
              This order was cancelled{order.cancelledAt ? ` on ${formatDateTime(order.cancelledAt)}` : ''}.
            </div>
          )}

          {/* Tracking Banner */}
          {order.trackingId && (
            <div
              style={{
                marginTop: 18,
                padding: '14px 16px',
                borderRadius: 14,
                background: isDark ? 'rgba(139, 92, 246, 0.1)' : 'rgba(139, 92, 246, 0.06)',
                border: '1px solid rgba(139, 92, 246, 0.25)',
                display: 'flex',
                alignItems: 'center',
                justifyContent: 'space-between',
                flexWrap: 'wrap',
                gap: 12,
              }}
            >
              <div style={{ display: 'flex', alignItems: 'center', gap: 10 }}>
                <div style={{ width: 38, height: 38, borderRadius: 10, background: 'rgba(139, 92, 246, 0.16)', color: '#8B5CF6', display: 'flex', alignItems: 'center', justifyContent: 'center' }}>
                  <Truck size={18} />
                </div>
                <div>
                  <div style={{ fontSize: '0.72rem', color: 'var(--text-secondary)', fontWeight: 700, textTransform: 'uppercase' }}>
                    {order.courierPartner || 'ST Courier'} Tracking ID
                  </div>
                  <div style={{ display: 'flex', alignItems: 'center', gap: 8, marginTop: 2 }}>
                    <span style={{ fontFamily: 'monospace', fontWeight: 700, fontSize: '0.94rem', color: 'var(--text)' }}>
                      {order.trackingId}
                    </span>
                    <button
                      type="button"
                      onClick={handleCopyTracking}
                      style={{
                        background: copiedTracking ? 'rgba(16, 185, 129, 0.15)' : 'var(--bg-card)',
                        border: `1px solid ${copiedTracking ? '#10B981' : 'var(--border)'}`,
                        color: copiedTracking ? '#10B981' : 'var(--text)',
                        borderRadius: 6,
                        padding: '2px 8px',
                        fontSize: '0.72rem',
                        fontWeight: 600,
                        cursor: 'pointer',
                        display: 'inline-flex',
                        alignItems: 'center',
                        gap: 4,
                      }}
                    >
                      {copiedTracking ? <Check size={12} /> : <Copy size={12} />}
                      {copiedTracking ? 'Copied' : 'Copy'}
                    </button>
                  </div>
                </div>
              </div>
              {order.trackingUrl && (
                <a
                  href={order.trackingUrl}
                  target="_blank"
                  rel="noopener noreferrer"
                  style={{
                    display: 'inline-flex',
                    alignItems: 'center',
                    gap: 6,
                    padding: '8px 16px',
                    borderRadius: 10,
                    background: '#8B5CF6',
                    color: '#FFFFFF',
                    textDecoration: 'none',
                    fontSize: '0.8rem',
                    fontWeight: 700,
                  }}
                >
                  <span>Track Parcel</span>
                  <ExternalLink size={13} />
                </a>
              )}
            </div>
          )}
        </motion.div>

        {/* Items Ordered */}
        <div
          style={{
            background: 'var(--bg-card)',
            border: '1px solid var(--border)',
            borderRadius: 20,
            padding: '20px 24px',
            marginBottom: 18,
          }}
        >
          <div style={{ display: 'flex', alignItems: 'center', gap: 8, marginBottom: 14 }}>
            <Package size={17} style={{ color: 'var(--accent, #C4386C)' }} />
            <h2 style={{ margin: 0, fontFamily: '"Cormorant Garamond", Georgia, serif', fontSize: '1.25rem', fontWeight: 700, color: 'var(--text)' }}>
              Ordered Items ({order.items?.length || 0})
            </h2>
          </div>

          <div style={{ display: 'flex', flexDirection: 'column', gap: 12 }}>
            {(order.items || []).map((item, idx) => {
              const productLink = item.product ? getProductUrl({ _id: item.product, name: item.name }) : null;
              return (
                <div
                  key={idx}
                  style={{
                    display: 'flex',
                    alignItems: 'center',
                    justifyContent: 'space-between',
                    gap: 14,
                    padding: '12px',
                    borderRadius: 14,
                    background: 'var(--bg-secondary)',
                    border: '1px solid var(--border)',
                  }}
                >
                  <div style={{ display: 'flex', alignItems: 'center', gap: 12, minWidth: 0 }}>
                    <div
                      style={{
                        width: 56,
                        height: 56,
                        borderRadius: 10,
                        overflow: 'hidden',
                        background: 'var(--bg-card)',
                        border: '1px solid var(--border)',
                        flexShrink: 0,
                        display: 'flex',
                        alignItems: 'center',
                        justifyContent: 'center',
                      }}
                    >
                      {item.image ? (
                        <img
                          src={optimizeImageUrl(item.image, 140)}
                          alt={item.name}
                          onError={(e) => {
                            e.currentTarget.onerror = null;
                            e.currentTarget.src = logoImg;
                            e.currentTarget.style.objectFit = 'contain';
                            e.currentTarget.style.padding = '6px';
                          }}
                          style={{ width: '100%', height: '100%', objectFit: 'cover' }}
                        />
                      ) : (
                        <ShoppingBag size={20} style={{ color: 'var(--text-muted)' }} />
                      )}
                    </div>

                    <div style={{ minWidth: 0 }}>
                      {productLink ? (
                        <Link
                          to={productLink}
                          style={{ fontWeight: 700, fontSize: '0.9rem', color: 'var(--text)', textDecoration: 'none' }}
                        >
                          {item.name}
                        </Link>
                      ) : (
                        <div style={{ fontWeight: 700, fontSize: '0.9rem', color: 'var(--text)' }}>{item.name}</div>
                      )}
                      <div style={{ fontSize: '0.78rem', color: 'var(--text-secondary)', marginTop: 3, display: 'flex', flexWrap: 'wrap', gap: 6 }}>
                        {item.colorName && <span>Colour: {item.colorName}</span>}
                        {item.size && <span>• Size: {item.size}</span>}
                        {item.pieceCount && <span>• {item.pieceCount} pcs</span>}
                        <span>• Qty: {item.quantity}</span>
                      </div>
                    </div>
                  </div>

                  <div style={{ textAlign: 'right', flexShrink: 0 }}>
                    <div style={{ fontWeight: 700, fontSize: '0.94rem', color: 'var(--text)', fontFamily: 'Outfit, sans-serif' }}>
                      ₹{(item.price * item.quantity).toLocaleString('en-IN')}
                    </div>
                    {item.quantity > 1 && (
                      <div style={{ fontSize: '0.72rem', color: 'var(--text-secondary)' }}>₹{item.price} each</div>
                    )}
                  </div>
                </div>
              );
            })}
          </div>
        </div>

        {/* Shipping Address & Payment Details Grid */}
        <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(260px, 1fr))', gap: 18 }}>
          <div style={{ background: 'var(--bg-card)', border: '1px solid var(--border)', borderRadius: 20, padding: '20px 24px' }}>
            <div style={{ display: 'flex', alignItems: 'center', gap: 8, marginBottom: 12 }}>
              <MapPin size={17} style={{ color: 'var(--accent, #C4386C)' }} />
              <h3 style={{ margin: 0, fontFamily: '"Cormorant Garamond", Georgia, serif', fontSize: '1.18rem', fontWeight: 700, color: 'var(--text)' }}>
                Delivery Address
              </h3>
            </div>
            <div style={{ fontSize: '0.88rem', fontWeight: 700, color: 'var(--text)' }}>{order.customer?.name}</div>
            <div style={{ fontSize: '0.82rem', color: 'var(--text-secondary)', marginTop: 4, display: 'flex', alignItems: 'center', gap: 5 }}>
              <Phone size={13} />
              +91 {order.customer?.mobile}
            </div>
            <div style={{ fontSize: '0.84rem', color: 'var(--text-secondary)', marginTop: 8, lineHeight: 1.55 }}>
              {order.customer?.address}
              {(order.customer?.city || order.customer?.pincode) && (
                <div>
                  {[order.customer?.city, order.customer?.pincode].filter(Boolean).join(' – ')}
                </div>
              )}
            </div>
            {order.customer?.notes && (
              <div style={{ marginTop: 10, fontSize: '0.78rem', color: 'var(--text-secondary)', background: 'var(--bg-secondary)', padding: '8px 10px', borderRadius: 8 }}>
                <strong>Note:</strong> {order.customer.notes}
              </div>
            )}
          </div>

          <div style={{ background: 'var(--bg-card)', border: '1px solid var(--border)', borderRadius: 20, padding: '20px 24px' }}>
            <div style={{ display: 'flex', alignItems: 'center', gap: 8, marginBottom: 12 }}>
              <CreditCard size={17} style={{ color: 'var(--accent, #C4386C)' }} />
              <h3 style={{ margin: 0, fontFamily: '"Cormorant Garamond", Georgia, serif', fontSize: '1.18rem', fontWeight: 700, color: 'var(--text)' }}>
                Payment Summary
              </h3>
            </div>
            <div style={{ display: 'flex', flexDirection: 'column', gap: 8, fontSize: '0.84rem' }}>
              <div style={{ display: 'flex', justifyContent: 'space-between', color: 'var(--text-secondary)' }}>
                <span>Subtotal</span>
                <span>₹{Number(order.totalAmount || 0).toLocaleString('en-IN')}</span>
              </div>
              <div style={{ display: 'flex', justifyContent: 'space-between', color: 'var(--text-secondary)' }}>
                <span>Shipping</span>
                <span style={{ color: '#10B981', fontWeight: 700 }}>FREE</span>
              </div>
              <div style={{ display: 'flex', justifyContent: 'space-between', fontWeight: 800, fontSize: '0.98rem', color: 'var(--text)', paddingTop: 8, borderTop: '1px solid var(--border)' }}>
                <span>Total Amount</span>
                <span>₹{Number(order.totalAmount || 0).toLocaleString('en-IN')}</span>
              </div>
              {order.paymentGatewayPaymentId && (
                <div style={{ marginTop: 6, fontSize: '0.76rem', color: 'var(--text-secondary)' }}>
                  Payment ID: <span style={{ fontFamily: 'monospace', color: 'var(--text)' }}>{order.paymentGatewayPaymentId}</span>
                </div>
              )}
              <div style={{ marginTop: 4, display: 'inline-flex', alignItems: 'center', gap: 5, fontSize: '0.76rem', color: 'var(--text-muted)' }}>
                <Sparkles size={12} /> Handcrafted &amp; safely packaged by PrettyGlitz
              </div>
            </div>
          </div>
        </div>
      </div>
    </div>
  );
};

export default OrderDetail;
