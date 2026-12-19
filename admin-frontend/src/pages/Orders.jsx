import React, { useState, useEffect, useCallback } from 'react';
import { useParams, useSearchParams, useNavigate } from 'react-router-dom';
import toast from 'react-hot-toast';
import { motion, AnimatePresence } from 'framer-motion';
import {
  ShoppingBag,
  Search,
  RefreshCw,
  Phone,
  MapPin,
  Clock,
  CheckCircle,
  Truck,
  XCircle,
  Copy,
  Check,
  ExternalLink,
  MessageCircle,
  Send,
  CreditCard,
  X,
  Eye,
  Package,
  FileText,
  Tag,
  Printer,
  Download,
} from 'lucide-react';
import api from '../utils/api';
import { useSocket } from '../context/SocketContext';
import PageHeader from '../components/PageHeader';
import AdminDropdown from '../components/AdminDropdown';
import ConfirmModal from '../components/ConfirmModal';
import ThermalPrintModal from '../components/ThermalPrintModal';
import {
  downloadThermalInvoicePdf,
  downloadThermalShippingLabelPdf,
} from '../utils/thermalDocuments';

const STATUS_CONFIG = {
  ALL: {
    label: 'All Orders',
    color: '#ACA6B8',
    bg: 'rgba(255, 255, 255, 0.05)',
    border: 'rgba(255, 255, 255, 0.12)',
  },
  CONFIRMED: {
    label: 'Confirmed',
    badge: 'Confirmed',
    color: '#3B82F6',
    bg: 'rgba(59, 130, 246, 0.12)',
    border: 'rgba(59, 130, 246, 0.35)',
    icon: CheckCircle,
  },
  PROCESSING: {
    label: 'Processing',
    badge: 'Processing',
    color: '#EC4899',
    bg: 'rgba(236, 72, 153, 0.12)',
    border: 'rgba(236, 72, 153, 0.35)',
    icon: Clock,
  },
  DISPATCHED: {
    label: 'Dispatched',
    badge: 'Dispatched',
    color: '#8B5CF6',
    bg: 'rgba(139, 92, 246, 0.12)',
    border: 'rgba(139, 92, 246, 0.35)',
    icon: Truck,
  },
  CANCELLED: {
    label: 'Cancelled',
    badge: 'Cancelled',
    color: '#EF4444',
    bg: 'rgba(239, 68, 68, 0.12)',
    border: 'rgba(239, 68, 68, 0.35)',
    icon: XCircle,
  },
  PENDING_WHATSAPP: {
    label: 'Legacy Requests',
    badge: 'Awaiting Confirmation',
    color: '#F59E0B',
    bg: 'rgba(245, 158, 11, 0.12)',
    border: 'rgba(245, 158, 11, 0.35)',
    icon: Clock,
  },
};

const Orders = () => {
  const { orderId: routeOrderId } = useParams();
  const [searchParams] = useSearchParams();
  const navigate = useNavigate();
  const queryOrderId = searchParams.get('id');
  const activeUrlOrderId = routeOrderId || queryOrderId || null;

  useSocket();

  const [orders, setOrders] = useState([]);
  const [loading, setLoading] = useState(true);
  const [statusFilter, setStatusFilter] = useState('ALL');
  const [searchQuery, setSearchQuery] = useState('');
  const [statusCounts, setStatusCounts] = useState({});
  const [selectedOrder, setSelectedOrder] = useState(null);
  const [loadingModalOrder, setLoadingModalOrder] = useState(false);
  const [trackingInput, setTrackingInput] = useState('');
  const [copiedAwb, setCopiedAwb] = useState('');
  const [statusUpdating, setStatusUpdating] = useState(false);

  const handleCopyAwb = useCallback((awb) => {
    const val = String(awb || '').trim();
    if (!val) return;
    navigator.clipboard?.writeText(val);
    setCopiedAwb(val);
    toast.success('AWB number copied!');
    setTimeout(() => setCopiedAwb((prev) => (prev === val ? '' : prev)), 2000);
  }, []);
  const [resendingWhatsApp, setResendingWhatsApp] = useState(false);
  const [showResendConfirm, setShowResendConfirm] = useState(false);
  const [customWaText, setCustomWaText] = useState('');
  const [sendingCustomWa, setSendingCustomWa] = useState(false);
  const [page, setPage] = useState(1);
  const [totalPages, setTotalPages] = useState(1);
  const [totalOrders, setTotalOrders] = useState(0);
  const [thermalStudio, setThermalStudio] = useState({
    isOpen: false,
    tab: 'invoice',
    order: null,
  });

  useEffect(() => {
    if (selectedOrder) {
      setTrackingInput(selectedOrder.trackingId || '');
    }
  }, [selectedOrder]);

  const openOrderModal = useCallback(
    (order) => {
      if (!order?.orderId) return;
      setSelectedOrder(order);
      setCustomWaText('');
      navigate(`/order/${encodeURIComponent(order.orderId.toLowerCase())}`);
    },
    [navigate]
  );

  const closeOrderModal = useCallback(() => {
    setSelectedOrder(null);
    setCustomWaText('');
    navigate('/orders');
  }, [navigate]);

  // Close popup on Escape key
  useEffect(() => {
    if (!selectedOrder) return undefined;
    const onKeyDown = (e) => {
      if (e.key === 'Escape' && !showResendConfirm && !thermalStudio.isOpen) {
        closeOrderModal();
      }
    };
    document.addEventListener('keydown', onKeyDown);
    return () => document.removeEventListener('keydown', onKeyDown);
  }, [selectedOrder, showResendConfirm, thermalStudio.isOpen, closeOrderModal]);

  const fetchOrders = useCallback(async () => {
    setLoading(true);
    try {
      const params = {
        page,
        limit: 25,
      };
      if (statusFilter !== 'ALL') {
        params.status = statusFilter;
      }
      if (searchQuery.trim()) {
        params.search = searchQuery.trim();
      }

      const res = await api.get('/orders', { params });
      if (res.data && res.data.success) {
        const list = res.data.orders || [];
        setOrders(list);
        setStatusCounts(res.data.statusCounts || {});
        setTotalPages(res.data.totalPages || 1);
        setTotalOrders(res.data.statusCounts?.ALL ?? res.data.total ?? list.length);

        setSelectedOrder((prev) => {
          if (!prev) return null;
          return list.find((o) => o.orderId === prev.orderId) || prev;
        });
      }
    } catch (err) {
      console.error('Failed to load orders:', err);
      toast.error(err.response?.data?.message || 'Failed to load orders.');
    } finally {
      setLoading(false);
    }
  }, [page, statusFilter, searchQuery]);

  // Sync URL `/order/pg-2026-0001` (or legacy `?id=PG-...`) with popup modal state
  useEffect(() => {
    if (!activeUrlOrderId) {
      setSelectedOrder(null);
      return;
    }

    const cleanUpper = activeUrlOrderId.trim().toUpperCase();
    // Normalize query link `/orders?id=...` cleanly into `/order/pg-...`
    if (!routeOrderId && queryOrderId) {
      navigate(`/order/${encodeURIComponent(cleanUpper.toLowerCase())}`, { replace: true });
    }

    const localMatch = orders.find((o) => o.orderId?.toUpperCase() === cleanUpper || o._id === activeUrlOrderId);
    if (localMatch) {
      setSelectedOrder(localMatch);
      return;
    }

    let cancelled = false;
    setLoadingModalOrder(true);
    api
      .get(`/orders/${encodeURIComponent(cleanUpper)}`)
      .then((res) => {
        if (!cancelled && res.data?.order) {
          setSelectedOrder(res.data.order);
        }
      })
      .catch(() => {
        if (!cancelled) {
          toast.error(`Order ${cleanUpper} could not be found.`);
          navigate('/orders', { replace: true });
        }
      })
      .finally(() => {
        if (!cancelled) setLoadingModalOrder(false);
      });

    return () => {
      cancelled = true;
    };
  }, [activeUrlOrderId, routeOrderId, queryOrderId, orders, navigate]);

  // Auto-refresh orders on notification poll event & periodic interval while visible
  useEffect(() => {
    const handleOrderEvent = () => {
      fetchOrders();
    };
    window.addEventListener('pg:order_event', handleOrderEvent);

    const intervalId = setInterval(() => {
      if (typeof document === 'undefined' || document.visibilityState === 'visible') {
        fetchOrders();
      }
    }, 25000);

    return () => {
      window.removeEventListener('pg:order_event', handleOrderEvent);
      clearInterval(intervalId);
    };
  }, [fetchOrders]);

  useEffect(() => {
    fetchOrders();
  }, [fetchOrders]);

  // Update order status & tracking
  const handleUpdateStatus = async (orderId, newStatus, trackingNum = null) => {
    setStatusUpdating(true);
    try {
      const payload = { status: newStatus };
      if (trackingNum !== null) {
        payload.trackingId = trackingNum;
        payload.courierPartner = 'ST Courier';
      }
      const res = await api.patch(`/orders/${orderId}/status`, payload);
      if (res.data && res.data.success) {
        toast.success(`Order status updated to ${newStatus}`);
        setOrders((prev) =>
          prev.map((o) => (o.orderId === orderId ? { ...o, ...res.data.order } : o))
        );
        if (selectedOrder && selectedOrder.orderId === orderId) {
          setSelectedOrder((prev) => ({ ...prev, ...res.data.order }));
        }
      }
    } catch (err) {
      toast.error(err.response?.data?.message || 'Failed to update order status.');
    } finally {
      setStatusUpdating(false);
    }
  };

  const copyToClipboard = (text, label) => {
    navigator.clipboard.writeText(text);
    toast.success(`${label} copied!`);
  };

  const handleQuickDownloadDoc = async (e, type, order) => {
    if (e) e.stopPropagation();
    if (!order) return;
    try {
      if (type === 'label') {
        await downloadThermalShippingLabelPdf(order);
        toast.success(`Downloaded 3" Shipping Label PDF (${order.orderId})`);
      } else {
        await downloadThermalInvoicePdf(order);
        toast.success(`Downloaded 3" Invoice PDF (${order.orderId})`);
      }
    } catch (err) {
      console.error('Thermal document download failed:', err);
      toast.error('Failed to build 80mm thermal PDF.');
    }
  };

  const openThermalStudio = (e, tab, order) => {
    if (e) e.stopPropagation();
    if (!order) return;
    setThermalStudio({ isOpen: true, tab, order });
  };

  const formatOrderPhone = (mobile) => {
    const raw = String(mobile || '').trim();
    if (!raw) return '—';
    if (raw.startsWith('+')) return raw;
    const digits = raw.replace(/\D/g, '');
    if (digits.length === 10 && /^[6-9]\d{9}$/.test(digits)) return `+91 ${digits}`;
    return digits ? `+${digits}` : raw;
  };

  const openWhatsAppChat = (order) => {
    const targetMobile = order?.accountMobile || order?.customer?.mobile;
    if (!order || !targetMobile) return;
    const raw = String(targetMobile).trim();
    const digits = raw.replace(/\D/g, '');
    const waDigits = digits.length === 10 && /^[6-9]\d{9}$/.test(digits) && !raw.startsWith('+')
      ? `91${digits}`
      : digits;
    const greeting = encodeURIComponent(
      `Hello ${order.customer.name}! Update regarding your PrettyGlitz order #${order.orderId} (₹${order.totalAmount}). Let us know if you need any assistance!`
    );
    window.open(`https://wa.me/${waDigits}?text=${greeting}`, '_blank');
  };

  const handleResendWhatsApp = async (order) => {
    if (!order) return;
    setResendingWhatsApp(true);
    try {
      const res = await api.post(`/orders/${order._id || order.orderId}/resend-whatsapp`, {
        messageType: order.status === 'CONFIRMED' || order.status === 'PENDING_WHATSAPP' ? 'ORDER_CONFIRMATION' : 'STATUS_UPDATE',
      });
      if (res.data?.success) {
        toast.success(res.data.message || 'WhatsApp notification resent!');
        if (res.data.order) {
          setSelectedOrder((prev) => (prev ? { ...prev, ...res.data.order } : prev));
          setOrders((prev) =>
            prev.map((o) => (o.orderId === order.orderId ? { ...o, ...res.data.order } : o))
          );
        }
      }
      setShowResendConfirm(false);
    } catch (err) {
      toast.error(err.response?.data?.message || 'Failed to resend WhatsApp message');
    } finally {
      setResendingWhatsApp(false);
    }
  };

  const handleSendCustomWhatsApp = async (e) => {
    e.preventDefault();
    if (!selectedOrder || !customWaText.trim()) {
      toast.error('Please enter a custom message to send.');
      return;
    }
    setSendingCustomWa(true);
    try {
      const res = await api.post(`/orders/${selectedOrder._id || selectedOrder.orderId}/resend-whatsapp`, {
        messageType: 'CUSTOM',
        customText: customWaText.trim(),
      });
      if (res.data?.success) {
        toast.success(
          res.data.simulated
            ? 'Custom WhatsApp message logged (Simulation mode).'
            : 'Custom WhatsApp message sent via Cloud API!'
        );
        setCustomWaText('');
        if (res.data.order) {
          setSelectedOrder((prev) => (prev ? { ...prev, ...res.data.order } : prev));
          setOrders((prev) =>
            prev.map((o) => (o.orderId === selectedOrder.orderId ? { ...o, ...res.data.order } : o))
          );
        }
      }
    } catch (err) {
      toast.error(err.response?.data?.message || 'Failed to send custom WhatsApp message.');
    } finally {
      setSendingCustomWa(false);
    }
  };

  const formatDateTime = (isoString) => {
    if (!isoString) return '—';
    return new Date(isoString).toLocaleString('en-IN', {
      day: 'numeric',
      month: 'short',
      year: 'numeric',
      hour: '2-digit',
      minute: '2-digit',
    });
  };

  // Visible filter tabs (keep legacy tab only if legacy records exist in DB)
  const visibleTabs = Object.entries(STATUS_CONFIG).filter(
    ([key]) => key !== 'PENDING_WHATSAPP' || (statusCounts.PENDING_WHATSAPP || 0) > 0
  );

  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: 20, paddingBottom: 60 }}>
      {/* Page Header */}
      <PageHeader
        title="Orders & Fulfillment"
        subtitle="Track paid orders, update courier status, and click any order to view full details"
        badge={`${totalOrders} orders`}
        actions={
          <button
            onClick={fetchOrders}
            disabled={loading}
            className="btn-secondary"
            style={{
              display: 'flex',
              alignItems: 'center',
              gap: 8,
              padding: '9px 16px',
              borderRadius: 12,
              fontSize: '0.84rem',
            }}
          >
            <RefreshCw size={15} className={loading ? 'spin' : ''} />
            <span>Refresh</span>
          </button>
        }
      />

      {/* Filter Tabs + Search Row */}
      <div style={{ display: 'flex', flexDirection: 'column', gap: 12 }}>
        <div
          className="orders-filter-tabs"
          style={{
            display: 'flex',
            alignItems: 'center',
            gap: 8,
            overflowX: 'auto',
            paddingBottom: 2,
          }}
        >
          {visibleTabs.map(([key, config]) => {
            const isActive = statusFilter === key;
            const count = key === 'ALL' ? totalOrders : statusCounts[key] || 0;

            return (
              <button
                key={key}
                onClick={() => {
                  setStatusFilter(key);
                  setPage(1);
                }}
                className="orders-filter-tab-btn"
                style={{
                  display: 'flex',
                  alignItems: 'center',
                  gap: 8,
                  padding: '8px 14px',
                  borderRadius: 12,
                  background: isActive ? config.bg : 'rgba(255, 255, 255, 0.03)',
                  border: isActive ? `1px solid ${config.border}` : '1px solid rgba(255, 255, 255, 0.08)',
                  color: isActive ? config.color : '#ACA6B8',
                  fontWeight: isActive ? 700 : 500,
                  fontSize: '0.83rem',
                  cursor: 'pointer',
                  whiteSpace: 'nowrap',
                  transition: 'all 0.18s ease',
                }}
              >
                <span>{config.label}</span>
                <span
                  style={{
                    padding: '2px 7px',
                    borderRadius: 10,
                    fontSize: '0.72rem',
                    fontWeight: 700,
                    background: isActive ? 'rgba(0, 0, 0, 0.28)' : 'rgba(255, 255, 255, 0.08)',
                    color: isActive ? '#FFFFFF' : '#ACA6B8',
                  }}
                >
                  {count}
                </span>
              </button>
            );
          })}
        </div>

        {/* Search Bar */}
        <div
          className="orders-search-bar"
          style={{
            display: 'flex',
            alignItems: 'center',
            gap: 12,
            padding: '10px 16px',
            background: 'var(--surface-primary, #14131E)',
            border: '1px solid rgba(201, 168, 76, 0.16)',
            borderRadius: 14,
          }}
        >
          <Search size={18} color="#ACA6B8" />
          <input
            type="text"
            placeholder="Search by Order ID (PG-2026-0001), customer name, mobile, or city..."
            value={searchQuery}
            onChange={(e) => {
              setSearchQuery(e.target.value);
              setPage(1);
            }}
            style={{
              flex: 1,
              background: 'transparent',
              border: 'none',
              outline: 'none',
              color: '#FAF9FC',
              fontSize: '0.88rem',
            }}
          />
          {searchQuery && (
            <button
              onClick={() => setSearchQuery('')}
              style={{
                background: 'transparent',
                border: 'none',
                color: '#ACA6B8',
                cursor: 'pointer',
                fontSize: '0.8rem',
              }}
            >
              Clear
            </button>
          )}
        </div>
      </div>

      {/* Loading / Empty State / Full-Width Orders Table + Mobile List */}
      {loading ? (
        <div
          style={{
            padding: '70px 20px',
            textAlign: 'center',
            color: '#ACA6B8',
            background: 'var(--surface-primary, #14131E)',
            borderRadius: 18,
            border: '1px solid rgba(255, 255, 255, 0.06)',
          }}
        >
          <RefreshCw size={26} className="spin" style={{ margin: '0 auto 12px' }} />
          <div>Loading orders...</div>
        </div>
      ) : orders.length === 0 ? (
        <div
          style={{
            padding: '70px 20px',
            textAlign: 'center',
            color: '#ACA6B8',
            background: 'var(--surface-primary, #14131E)',
            borderRadius: 18,
            border: '1px solid rgba(255, 255, 255, 0.06)',
          }}
        >
          <ShoppingBag size={36} style={{ opacity: 0.35, margin: '0 auto 12px' }} />
          <div style={{ fontWeight: 700, fontSize: '1.05rem', color: '#FAF9FC', marginBottom: 4 }}>
            No orders found
          </div>
          <div style={{ fontSize: '0.84rem' }}>
            {searchQuery ? 'Try a different Order ID, customer name, or phone number.' : 'Customer orders will appear here automatically once placed.'}
          </div>
        </div>
      ) : (
        <>
          {/* Desktop Full-Width Modern Table */}
          <div
            className="orders-desktop-table"
            style={{
              background: 'var(--surface-primary, #14131E)',
              border: '1px solid rgba(255, 255, 255, 0.08)',
              borderRadius: 18,
              overflow: 'hidden',
            }}
          >
            <div style={{ overflowX: 'auto' }}>
              <table style={{ width: '100%', borderCollapse: 'collapse', textAlign: 'left' }}>
                <thead>
                  <tr
                    style={{
                      background: 'rgba(255, 255, 255, 0.025)',
                      borderBottom: '1px solid rgba(255, 255, 255, 0.08)',
                      fontSize: '0.73rem',
                      textTransform: 'uppercase',
                      letterSpacing: '0.07em',
                      color: '#8E889D',
                    }}
                  >
                    <th style={{ padding: '14px 18px', fontWeight: 700 }}>Order &amp; Date</th>
                    <th style={{ padding: '14px 16px', fontWeight: 700 }}>Customer</th>
                    <th style={{ padding: '14px 16px', fontWeight: 700 }}>Items</th>
                    <th style={{ padding: '14px 16px', fontWeight: 700 }}>Payment</th>
                    <th style={{ padding: '14px 16px', fontWeight: 700 }}>Status</th>
                    <th style={{ padding: '14px 16px', fontWeight: 700 }}>Tracking / WA</th>
                    <th style={{ padding: '14px 18px', fontWeight: 700, textAlign: 'right' }}>Action</th>
                  </tr>
                </thead>
                <tbody>
                  {orders.map((order, idx) => {
                    const statusCfg = STATUS_CONFIG[order.status] || STATUS_CONFIG.CONFIRMED;
                    const firstItem = order.items?.[0];
                    const isRowSelected = selectedOrder?.orderId === order.orderId;

                    return (
                      <tr
                        key={order._id || order.orderId}
                        onClick={() => openOrderModal(order)}
                        style={{
                          borderBottom: idx < orders.length - 1 ? '1px solid rgba(255, 255, 255, 0.06)' : 'none',
                          background: isRowSelected ? 'rgba(201, 168, 76, 0.08)' : 'transparent',
                          cursor: 'pointer',
                          transition: 'background 0.15s ease',
                        }}
                        onMouseEnter={(e) => {
                          if (!isRowSelected) e.currentTarget.style.background = 'rgba(255, 255, 255, 0.03)';
                        }}
                        onMouseLeave={(e) => {
                          if (!isRowSelected) e.currentTarget.style.background = 'transparent';
                        }}
                      >
                        <td style={{ padding: '14px 18px', verticalAlign: 'middle' }}>
                          <div style={{ fontFamily: 'monospace', fontWeight: 700, fontSize: '0.9rem', color: 'var(--accent-gold, #C9A84C)' }}>
                            {order.orderId}
                          </div>
                          <div style={{ fontSize: '0.74rem', color: '#8E889D', marginTop: 3 }}>
                            {formatDateTime(order.createdAt)}
                          </div>
                        </td>

                        <td style={{ padding: '14px 16px', verticalAlign: 'middle' }}>
                          <div style={{ fontWeight: 600, fontSize: '0.9rem', color: '#FAF9FC' }}>
                            {order.customer?.name}
                          </div>
                          <div style={{ fontSize: '0.76rem', color: '#ACA6B8', marginTop: 2 }}>
                            {formatOrderPhone(order.customer?.mobile)}{order.customer?.city ? ` • ${order.customer.city}` : ''}{order.customer?.country && order.customer.country.toLowerCase() !== 'india' ? `, ${order.customer.country}` : ''}
                          </div>
                        </td>

                        <td style={{ padding: '14px 16px', verticalAlign: 'middle' }}>
                          <div style={{ display: 'flex', alignItems: 'center', gap: 10 }}>
                            <div
                              style={{
                                width: 38,
                                height: 38,
                                borderRadius: 9,
                                overflow: 'hidden',
                                background: '#1D1B2A',
                                border: '1px solid rgba(255, 255, 255, 0.08)',
                                flexShrink: 0,
                                display: 'flex',
                                alignItems: 'center',
                                justifyContent: 'center',
                              }}
                            >
                              {firstItem?.image ? (
                                <img src={firstItem.image} alt="" style={{ width: '100%', height: '100%', objectFit: 'cover' }} />
                              ) : (
                                <Package size={16} color="#7A748A" />
                              )}
                            </div>
                            <div style={{ minWidth: 0 }}>
                              <div style={{ fontSize: '0.84rem', fontWeight: 600, color: '#FAF9FC', maxWidth: 200, whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis' }}>
                                {firstItem?.name || 'Order Items'}
                              </div>
                              <div style={{ fontSize: '0.74rem', color: '#8E889D' }}>
                                {order.items?.length || 0} {order.items?.length === 1 ? 'item' : 'items'}
                              </div>
                            </div>
                          </div>
                        </td>

                        <td style={{ padding: '14px 16px', verticalAlign: 'middle' }}>
                          <div style={{ fontFamily: 'Outfit, sans-serif', fontWeight: 800, fontSize: '0.98rem', color: '#FAF9FC' }}>
                            ₹{order.totalAmount?.toLocaleString('en-IN')}
                          </div>
                          <span
                            style={{
                              display: 'inline-block',
                              marginTop: 3,
                              padding: '1px 7px',
                              borderRadius: 6,
                              fontSize: '0.68rem',
                              fontWeight: 700,
                              background: order.paymentStatus === 'PAID' ? 'rgba(16, 185, 129, 0.14)' : 'rgba(245, 158, 11, 0.14)',
                              color: order.paymentStatus === 'PAID' ? '#10B981' : '#F59E0B',
                            }}
                          >
                            {order.paymentStatus || 'PENDING'}
                          </span>
                        </td>

                        <td style={{ padding: '14px 16px', verticalAlign: 'middle' }}>
                          <span
                            style={{
                              display: 'inline-flex',
                              alignItems: 'center',
                              gap: 5,
                              fontSize: '0.74rem',
                              fontWeight: 700,
                              padding: '4px 10px',
                              borderRadius: 999,
                              background: statusCfg.bg,
                              border: `1px solid ${statusCfg.border}`,
                              color: statusCfg.color,
                              whiteSpace: 'nowrap',
                            }}
                          >
                            {statusCfg.badge || order.status}
                          </span>
                        </td>

                        <td style={{ padding: '14px 16px', verticalAlign: 'middle' }}>
                          {order.trackingId ? (
                            <div style={{ display: 'inline-flex', alignItems: 'center', gap: 6, flexWrap: 'wrap' }}>
                              <span style={{ fontFamily: 'monospace', fontSize: '0.76rem', color: '#A78BFA', fontWeight: 600 }}>
                                {order.trackingId}
                              </span>
                              <button
                                type="button"
                                onClick={(e) => {
                                  e.stopPropagation();
                                  handleCopyAwb(order.trackingId);
                                }}
                                title="Copy AWB Number"
                                style={{
                                  background: copiedAwb === order.trackingId ? 'rgba(16, 185, 129, 0.16)' : 'rgba(255, 255, 255, 0.06)',
                                  border: `1px solid ${copiedAwb === order.trackingId ? '#10B981' : 'rgba(255, 255, 255, 0.12)'}`,
                                  color: copiedAwb === order.trackingId ? '#34D399' : '#D1D5DB',
                                  borderRadius: 6,
                                  padding: '2px 5px',
                                  cursor: 'pointer',
                                  display: 'inline-flex',
                                  alignItems: 'center',
                                }}
                              >
                                {copiedAwb === order.trackingId ? <Check size={11} /> : <Copy size={11} />}
                              </button>
                              <a
                                href="https://stcourier.com/track/shipment"
                                target="_blank"
                                rel="noopener noreferrer"
                                onClick={(e) => e.stopPropagation()}
                                title="Track on ST Courier"
                                style={{
                                  color: '#A78BFA',
                                  display: 'inline-flex',
                                  alignItems: 'center',
                                }}
                              >
                                <ExternalLink size={12} />
                              </a>
                            </div>
                          ) : (
                            <span style={{ fontSize: '0.74rem', color: order.whatsappDeliveryStatus === 'FAILED' ? '#EF4444' : '#8E889D' }}>
                              WA: {order.whatsappDeliveryStatus || 'PENDING'}
                            </span>
                          )}
                        </td>

                        <td style={{ padding: '14px 18px', verticalAlign: 'middle', textAlign: 'right' }}>
                          <div style={{ display: 'inline-flex', alignItems: 'center', gap: 6 }}>
                            <button
                              type="button"
                              title='Download 3" Order Invoice PDF'
                              onClick={(e) => handleQuickDownloadDoc(e, 'invoice', order)}
                              style={{
                                width: 32,
                                height: 32,
                                borderRadius: 9,
                                background: 'rgba(201, 168, 76, 0.08)',
                                border: '1px solid rgba(201, 168, 76, 0.24)',
                                color: '#E8CE8A',
                                display: 'inline-flex',
                                alignItems: 'center',
                                justifyContent: 'center',
                                cursor: 'pointer',
                              }}
                            >
                              <FileText size={14} />
                            </button>
                            <button
                              type="button"
                              title='Download 3" Shipping Label PDF'
                              onClick={(e) => handleQuickDownloadDoc(e, 'label', order)}
                              style={{
                                width: 32,
                                height: 32,
                                borderRadius: 9,
                                background: 'rgba(139, 92, 246, 0.1)',
                                border: '1px solid rgba(139, 92, 246, 0.28)',
                                color: '#C4B5FD',
                                display: 'inline-flex',
                                alignItems: 'center',
                                justifyContent: 'center',
                                cursor: 'pointer',
                              }}
                            >
                              <Tag size={14} />
                            </button>
                            <button
                              type="button"
                              onClick={(e) => {
                                e.stopPropagation();
                                openOrderModal(order);
                              }}
                              style={{
                                display: 'inline-flex',
                                alignItems: 'center',
                                gap: 6,
                                padding: '7px 12px',
                                borderRadius: 10,
                                background: 'rgba(201, 168, 76, 0.1)',
                                border: '1px solid rgba(201, 168, 76, 0.3)',
                                color: 'var(--accent-gold, #C9A84C)',
                                fontSize: '0.78rem',
                                fontWeight: 700,
                                cursor: 'pointer',
                                whiteSpace: 'nowrap',
                              }}
                            >
                              <Eye size={14} />
                              <span>View</span>
                            </button>
                          </div>
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          </div>

          {/* Mobile Responsive Cards List */}
          <div className="orders-mobile-list" style={{ display: 'none', flexDirection: 'column', gap: 12 }}>
            {orders.map((order) => {
              const statusCfg = STATUS_CONFIG[order.status] || STATUS_CONFIG.CONFIRMED;
              return (
                <div
                  key={order._id || order.orderId}
                  onClick={() => openOrderModal(order)}
                  style={{
                    padding: '15px 16px',
                    borderRadius: 16,
                    background: 'var(--surface-primary, #14131E)',
                    border: '1px solid rgba(255, 255, 255, 0.08)',
                    cursor: 'pointer',
                  }}
                >
                  <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', marginBottom: 8 }}>
                    <span style={{ fontFamily: 'monospace', fontWeight: 700, fontSize: '0.9rem', color: 'var(--accent-gold, #C9A84C)' }}>
                      {order.orderId}
                    </span>
                    <div style={{ display: 'flex', alignItems: 'center', gap: 6 }}>
                      {order.paymentStatus === 'PAID' && (
                        <span style={{ padding: '2px 7px', borderRadius: 6, fontSize: '0.68rem', fontWeight: 700, background: 'rgba(16, 185, 129, 0.14)', color: '#10B981' }}>
                          PAID
                        </span>
                      )}
                      <span
                        style={{
                          fontSize: '0.7rem',
                          fontWeight: 700,
                          padding: '3px 8px',
                          borderRadius: 8,
                          background: statusCfg.bg,
                          border: `1px solid ${statusCfg.border}`,
                          color: statusCfg.color,
                        }}
                      >
                        {statusCfg.badge || order.status}
                      </span>
                    </div>
                  </div>
                  <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 6 }}>
                    <span style={{ fontWeight: 600, fontSize: '0.92rem', color: '#FAF9FC' }}>
                      {order.customer?.name}
                    </span>
                    <span style={{ fontFamily: 'Outfit, sans-serif', fontWeight: 800, fontSize: '1.04rem', color: '#FAF9FC' }}>
                      ₹{order.totalAmount?.toLocaleString('en-IN')}
                    </span>
                  </div>
                  <div style={{ display: 'flex', justifyContent: 'space-between', fontSize: '0.75rem', color: '#ACA6B8' }}>
                    <span>{order.items?.length || 0} items • {formatOrderPhone(order.customer?.mobile)}</span>
                    <span>{formatDateTime(order.createdAt)}</span>
                  </div>
                  <div style={{ display: 'flex', gap: 8, marginTop: 10, paddingTop: 10, borderTop: '1px solid rgba(255, 255, 255, 0.06)' }}>
                    <button
                      type="button"
                      onClick={(e) => handleQuickDownloadDoc(e, 'invoice', order)}
                      style={{
                        flex: 1,
                        display: 'inline-flex',
                        alignItems: 'center',
                        justifyContent: 'center',
                        gap: 5,
                        padding: '6px 10px',
                        borderRadius: 8,
                        background: 'rgba(201, 168, 76, 0.1)',
                        border: '1px solid rgba(201, 168, 76, 0.28)',
                        color: '#E8CE8A',
                        fontSize: '0.73rem',
                        fontWeight: 700,
                        cursor: 'pointer',
                      }}
                    >
                      <Download size={12} /> Invoice (3&quot;)
                    </button>
                    <button
                      type="button"
                      onClick={(e) => handleQuickDownloadDoc(e, 'label', order)}
                      style={{
                        flex: 1,
                        display: 'inline-flex',
                        alignItems: 'center',
                        justifyContent: 'center',
                        gap: 5,
                        padding: '6px 10px',
                        borderRadius: 8,
                        background: 'rgba(139, 92, 246, 0.12)',
                        border: '1px solid rgba(139, 92, 246, 0.3)',
                        color: '#C4B5FD',
                        fontSize: '0.73rem',
                        fontWeight: 700,
                        cursor: 'pointer',
                      }}
                    >
                      <Tag size={12} /> Label (3&quot;)
                    </button>
                  </div>
                </div>
              );
            })}
          </div>
        </>
      )}

      {/* Pagination */}
      {totalPages > 1 && (
        <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'center', gap: 12, paddingTop: 6 }}>
          <button
            disabled={page <= 1}
            onClick={() => setPage((p) => Math.max(1, p - 1))}
            style={{
              padding: '7px 16px',
              borderRadius: 10,
              background: 'rgba(255, 255, 255, 0.05)',
              border: '1px solid rgba(255, 255, 255, 0.1)',
              color: '#FAF9FC',
              fontSize: '0.82rem',
              cursor: page <= 1 ? 'not-allowed' : 'pointer',
            }}
          >
            Previous
          </button>
          <span style={{ fontSize: '0.82rem', color: '#ACA6B8' }}>
            Page {page} of {totalPages}
          </span>
          <button
            disabled={page >= totalPages}
            onClick={() => setPage((p) => Math.min(totalPages, p + 1))}
            style={{
              padding: '7px 16px',
              borderRadius: 10,
              background: 'rgba(255, 255, 255, 0.05)',
              border: '1px solid rgba(255, 255, 255, 0.1)',
              color: '#FAF9FC',
              fontSize: '0.82rem',
              cursor: page >= totalPages ? 'not-allowed' : 'pointer',
            }}
          >
            Next
          </button>
        </div>
      )}

      {/* ── Order Details Pop-Up Modal (synced with `/order/pg-2026-0001` URL) ── */}
      <AnimatePresence>
        {(selectedOrder || loadingModalOrder) && (
          <motion.div
            key="admin-order-modal-backdrop"
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0 }}
            onClick={closeOrderModal}
            className="admin-modal-overlay"
            style={{
              position: 'fixed',
              inset: 0,
              zIndex: 1100,
              background: 'rgba(6, 5, 10, 0.78)',
              backdropFilter: 'blur(6px)',
              WebkitBackdropFilter: 'blur(6px)',
              display: 'flex',
              alignItems: 'center',
              justifyContent: 'center',
              overflowY: 'auto',
            }}
          >
            <motion.div
              key="admin-order-modal-panel"
              initial={{ opacity: 0, scale: 0.96, y: 14 }}
              animate={{ opacity: 1, scale: 1, y: 0 }}
              exit={{ opacity: 0, scale: 0.96, y: 14 }}
              transition={{ duration: 0.2 }}
              onClick={(e) => e.stopPropagation()}
              className="admin-modal-card no-scrollbar"
              style={{
                width: '100%',
                maxWidth: 960,
                maxHeight: '92vh',
                overflowY: 'auto',
                background: 'var(--surface-primary, #14131E)',
                border: '1px solid rgba(201, 168, 76, 0.28)',
                boxShadow: '0 28px 70px rgba(0, 0, 0, 0.7)',
                display: 'flex',
                flexDirection: 'column',
                gap: 20,
              }}
            >
              {loadingModalOrder && !selectedOrder ? (
                <div style={{ padding: '70px 20px', textAlign: 'center', color: '#ACA6B8' }}>
                  <RefreshCw size={24} className="spin" style={{ margin: '0 auto 12px' }} />
                  <div>Loading order details...</div>
                </div>
              ) : (
                <>
                  {/* Modal Header */}
                  <div
                    style={{
                      display: 'flex',
                      flexWrap: 'wrap',
                      alignItems: 'center',
                      justifyContent: 'space-between',
                      gap: 14,
                      borderBottom: '1px solid rgba(255, 255, 255, 0.08)',
                      paddingBottom: 16,
                    }}
                  >
                    <div>
                      <div style={{ display: 'flex', alignItems: 'center', gap: 10, flexWrap: 'wrap' }}>
                        <h2
                          style={{
                            margin: 0,
                            fontFamily: 'Outfit, sans-serif',
                            fontSize: '1.45rem',
                            fontWeight: 800,
                            color: '#FAF9FC',
                          }}
                        >
                          {selectedOrder.orderId}
                        </h2>
                        <button
                          type="button"
                          onClick={() => copyToClipboard(selectedOrder.orderId, 'Order ID')}
                          style={{
                            background: 'rgba(255, 255, 255, 0.06)',
                            border: '1px solid rgba(255, 255, 255, 0.14)',
                            color: '#ACA6B8',
                            padding: '4px 9px',
                            borderRadius: 8,
                            cursor: 'pointer',
                            display: 'inline-flex',
                            alignItems: 'center',
                            gap: 4,
                            fontSize: '0.72rem',
                          }}
                        >
                          <Copy size={12} /> Copy
                        </button>
                        {selectedOrder.paymentStatus && (
                          <span
                            style={{
                              display: 'inline-flex',
                              alignItems: 'center',
                              gap: 4,
                              padding: '3px 9px',
                              borderRadius: 8,
                              fontSize: '0.72rem',
                              fontWeight: 700,
                              background: selectedOrder.paymentStatus === 'PAID' ? 'rgba(16, 185, 129, 0.15)' : 'rgba(245, 158, 11, 0.15)',
                              color: selectedOrder.paymentStatus === 'PAID' ? '#10B981' : '#F59E0B',
                            }}
                          >
                            <CreditCard size={12} />
                            {selectedOrder.paymentStatus}
                            {selectedOrder.paymentGatewayPaymentId ? ` (${selectedOrder.paymentGatewayPaymentId})` : ''}
                          </span>
                        )}
                      </div>
                      <div style={{ fontSize: '0.78rem', color: '#ACA6B8', marginTop: 4 }}>
                        Placed on {formatDateTime(selectedOrder.createdAt)}
                      </div>
                    </div>

                    <div style={{ display: 'flex', alignItems: 'center', gap: 10, flexWrap: 'wrap' }}>
                      <label style={{ fontSize: '0.78rem', color: '#ACA6B8', fontWeight: 600 }}>Status:</label>
                      <AdminDropdown
                        value={selectedOrder.status}
                        disabled={statusUpdating}
                        onChange={(val) => handleUpdateStatus(selectedOrder.orderId, val, trackingInput)}
                        options={[
                          { value: 'CONFIRMED', label: 'Confirmed' },
                          { value: 'PROCESSING', label: 'Processing' },
                          { value: 'DISPATCHED', label: 'Dispatched' },
                          { value: 'CANCELLED', label: 'Cancelled' },
                          ...(selectedOrder.status === 'PENDING_WHATSAPP'
                            ? [{ value: 'PENDING_WHATSAPP', label: 'Awaiting Confirmation (Legacy)' }]
                            : []),
                        ]}
                        title="ORDER STATUS"
                        style={{ minWidth: 168 }}
                      />
                      <button
                        type="button"
                        onClick={closeOrderModal}
                        aria-label="Close order details popup"
                        style={{
                          width: 36,
                          height: 36,
                          borderRadius: '50%',
                          background: 'rgba(255, 255, 255, 0.08)',
                          border: '1px solid rgba(255, 255, 255, 0.14)',
                          color: '#FAF9FC',
                          display: 'flex',
                          alignItems: 'center',
                          justifyContent: 'center',
                          cursor: 'pointer',
                        }}
                      >
                        <X size={18} />
                      </button>
                    </div>
                  </div>

                  {/* 3-Inch Thermal Invoice & Shipping Label Action Strip */}
                  <div
                    style={{
                      display: 'flex',
                      flexWrap: 'wrap',
                      alignItems: 'center',
                      justifyContent: 'space-between',
                      gap: 10,
                      padding: '11px 14px',
                      borderRadius: 14,
                      background: 'rgba(255, 255, 255, 0.025)',
                      border: '1px solid rgba(255, 255, 255, 0.08)',
                    }}
                  >
                    <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
                      <Printer size={16} color="#C9A84C" />
                      <span style={{ fontSize: '0.78rem', fontWeight: 700, color: '#E4E0EE' }}>
                        3&quot; (80mm) Thermal Roll Prints &amp; PDFs
                      </span>
                    </div>

                    <div style={{ display: 'flex', flexWrap: 'wrap', alignItems: 'center', gap: 8 }}>
                      <button
                        type="button"
                        onClick={(e) => handleQuickDownloadDoc(e, 'invoice', selectedOrder)}
                        style={{
                          display: 'inline-flex',
                          alignItems: 'center',
                          gap: 6,
                          padding: '7px 12px',
                          borderRadius: 10,
                          background: 'rgba(201, 168, 76, 0.14)',
                          border: '1px solid rgba(201, 168, 76, 0.36)',
                          color: '#FDE68A',
                          fontSize: '0.77rem',
                          fontWeight: 700,
                          cursor: 'pointer',
                        }}
                      >
                        <Download size={13} />
                        <span>Download Invoice</span>
                      </button>

                      <button
                        type="button"
                        onClick={(e) => handleQuickDownloadDoc(e, 'label', selectedOrder)}
                        style={{
                          display: 'inline-flex',
                          alignItems: 'center',
                          gap: 6,
                          padding: '7px 12px',
                          borderRadius: 10,
                          background: 'rgba(139, 92, 246, 0.16)',
                          border: '1px solid rgba(139, 92, 246, 0.38)',
                          color: '#DDD6FE',
                          fontSize: '0.77rem',
                          fontWeight: 700,
                          cursor: 'pointer',
                        }}
                      >
                        <Tag size={13} />
                        <span>Download Shipping Label</span>
                      </button>

                      <button
                        type="button"
                        onClick={(e) => openThermalStudio(e, 'invoice', selectedOrder)}
                        style={{
                          display: 'inline-flex',
                          alignItems: 'center',
                          gap: 6,
                          padding: '7px 12px',
                          borderRadius: 10,
                          background: 'rgba(255, 255, 255, 0.06)',
                          border: '1px solid rgba(255, 255, 255, 0.15)',
                          color: '#FAF9FC',
                          fontSize: '0.77rem',
                          fontWeight: 600,
                          cursor: 'pointer',
                        }}
                      >
                        <Printer size={13} />
                        <span>Preview / Edit From &amp; Print</span>
                      </button>
                    </div>
                  </div>

                  {/* Two-Column Modal Body */}
                  <div
                    className="order-modal-grid"
                    style={{
                      display: 'grid',
                      gridTemplateColumns: '1.25fr 1fr',
                      gap: 18,
                      alignItems: 'start',
                    }}
                  >
                    {/* Left Column: Tracking + Ordered Items + Total */}
                    <div style={{ display: 'flex', flexDirection: 'column', gap: 16 }}>
                      {/* Courier Tracking */}
                      <div
                        style={{
                          background: 'rgba(139, 92, 246, 0.08)',
                          border: '1px solid rgba(139, 92, 246, 0.25)',
                          borderRadius: 14,
                          padding: '14px 16px',
                          display: 'flex',
                          flexDirection: 'column',
                          gap: 10,
                        }}
                      >
                        <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', flexWrap: 'wrap', gap: 8 }}>
                          <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
                            <Truck size={16} color="#A78BFA" />
                            <span style={{ fontSize: '0.82rem', fontWeight: 700, color: '#FAF9FC' }}>
                              ST Courier Tracking
                            </span>
                          </div>
                          {selectedOrder.trackingId && (
                            <div style={{ display: 'flex', alignItems: 'center', gap: 8, flexWrap: 'wrap' }}>
                              <button
                                type="button"
                                onClick={() => handleCopyAwb(selectedOrder.trackingId)}
                                style={{
                                  fontSize: '0.72rem',
                                  fontFamily: 'monospace',
                                  fontWeight: 700,
                                  color: copiedAwb === selectedOrder.trackingId ? '#34D399' : '#FAF9FC',
                                  background: copiedAwb === selectedOrder.trackingId ? 'rgba(16, 185, 129, 0.16)' : 'rgba(255, 255, 255, 0.06)',
                                  border: `1px solid ${copiedAwb === selectedOrder.trackingId ? '#10B981' : 'rgba(167, 139, 250, 0.35)'}`,
                                  borderRadius: 6,
                                  padding: '3px 8px',
                                  cursor: 'pointer',
                                  display: 'inline-flex',
                                  alignItems: 'center',
                                  gap: 5,
                                }}
                                title="Click to copy AWB number"
                              >
                                <span>AWB: {selectedOrder.trackingId}</span>
                                {copiedAwb === selectedOrder.trackingId ? <Check size={11} /> : <Copy size={11} />}
                              </button>
                              <a
                                href="https://stcourier.com/track/shipment"
                                target="_blank"
                                rel="noopener noreferrer"
                                style={{
                                  fontSize: '0.76rem',
                                  color: '#A78BFA',
                                  textDecoration: 'none',
                                  display: 'inline-flex',
                                  alignItems: 'center',
                                  gap: 4,
                                  fontWeight: 600,
                                }}
                              >
                                Open Tracker <ExternalLink size={12} />
                              </a>
                            </div>
                          )}
                        </div>
                        <div style={{ display: 'flex', gap: 8 }}>
                          <input
                            type="text"
                            value={trackingInput}
                            onChange={(e) => setTrackingInput(e.target.value)}
                            placeholder="Enter ST Courier tracking number..."
                            className="admin-input"
                            style={{ height: 36, fontSize: '0.82rem', flex: 1 }}
                          />
                          <button
                            type="button"
                            onClick={() => handleUpdateStatus(selectedOrder.orderId, selectedOrder.status, trackingInput)}
                            disabled={statusUpdating}
                            className="btn-primary"
                            style={{ height: 36, padding: '0 14px', fontSize: '0.8rem', whiteSpace: 'nowrap' }}
                          >
                            Save
                          </button>
                        </div>
                      </div>

                      {/* Ordered Items */}
                      <div
                        style={{
                          background: 'rgba(255, 255, 255, 0.02)',
                          border: '1px solid rgba(255, 255, 255, 0.08)',
                          borderRadius: 14,
                          overflow: 'hidden',
                        }}
                      >
                        <div style={{ padding: '12px 16px', borderBottom: '1px solid rgba(255, 255, 255, 0.08)', display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
                          <span style={{ fontSize: '0.78rem', fontWeight: 700, color: 'var(--accent-gold, #C9A84C)', textTransform: 'uppercase', letterSpacing: '0.06em' }}>
                            Ordered Items ({selectedOrder.items?.length || 0})
                          </span>
                          <span style={{ fontSize: '0.75rem', color: '#8E889D' }}>Amount</span>
                        </div>
                        {selectedOrder.items?.map((item, idx) => (
                          <div
                            key={item._id || idx}
                            style={{
                              display: 'flex',
                              alignItems: 'center',
                              justifyContent: 'space-between',
                              gap: 12,
                              padding: '11px 16px',
                              borderBottom: idx < selectedOrder.items.length - 1 ? '1px solid rgba(255, 255, 255, 0.06)' : 'none',
                            }}
                          >
                            <div style={{ display: 'flex', alignItems: 'center', gap: 11, minWidth: 0 }}>
                              <div
                                style={{
                                  width: 42,
                                  height: 42,
                                  borderRadius: 8,
                                  overflow: 'hidden',
                                  background: '#1A1828',
                                  flexShrink: 0,
                                  border: '1px solid rgba(255, 255, 255, 0.08)',
                                  display: 'flex',
                                  alignItems: 'center',
                                  justifyContent: 'center',
                                }}
                              >
                                {item.image ? (
                                  <img src={item.image} alt={item.name} style={{ width: '100%', height: '100%', objectFit: 'cover' }} />
                                ) : (
                                  <ShoppingBag size={16} color="#6E687A" />
                                )}
                              </div>
                              <div style={{ minWidth: 0 }}>
                                <div style={{ fontWeight: 600, fontSize: '0.86rem', color: '#FAF9FC', whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis' }}>
                                  {item.name}
                                </div>
                                <div style={{ display: 'flex', flexWrap: 'wrap', gap: 6, fontSize: '0.74rem', color: '#ACA6B8', marginTop: 2 }}>
                                  {item.colorName && (
                                    <span style={{ padding: '1px 6px', borderRadius: 4, background: 'rgba(236, 22, 140, 0.14)', color: '#EC168C', fontWeight: 600 }}>
                                      {item.colorName}
                                    </span>
                                  )}
                                  {item.size && (
                                    <span style={{ padding: '1px 6px', borderRadius: 4, background: 'rgba(255, 255, 255, 0.07)' }}>
                                      Size {item.size}
                                    </span>
                                  )}
                                  {item.pieceCount && <span>{item.pieceCount} Pcs</span>}
                                  <span>Qty: {item.quantity}</span>
                                </div>
                              </div>
                            </div>
                            <div style={{ textAlign: 'right', flexShrink: 0 }}>
                              <div style={{ fontFamily: 'Outfit, sans-serif', fontWeight: 700, fontSize: '0.92rem', color: '#FAF9FC' }}>
                                ₹{(item.price * item.quantity).toLocaleString('en-IN')}
                              </div>
                              {item.quantity > 1 && (
                                <div style={{ fontSize: '0.7rem', color: '#8E889D' }}>₹{item.price} each</div>
                              )}
                            </div>
                          </div>
                        ))}
                      </div>

                      {/* Total Payable Box */}
                      <div
                        style={{
                          display: 'flex',
                          alignItems: 'center',
                          justifyContent: 'space-between',
                          padding: '15px 18px',
                          background: 'linear-gradient(135deg, rgba(201, 168, 76, 0.12), rgba(236, 22, 140, 0.08))',
                          border: '1px solid rgba(201, 168, 76, 0.25)',
                          borderRadius: 14,
                        }}
                      >
                        <div>
                          <div style={{ fontSize: '0.78rem', color: '#ACA6B8', fontWeight: 600 }}>Total Order Value</div>
                          <div style={{ fontSize: '0.72rem', color: selectedOrder.isInternationalShipping ? '#FBBF24' : 'var(--accent-gold, #C9A84C)' }}>
                            {selectedOrder.isInternationalShipping
                              ? 'International Shipping: Calculated on WhatsApp'
                              : selectedOrder.shippingCharge > 0
                              ? `Includes ₹${selectedOrder.shippingCharge} Shipping`
                              : 'All-India Free Shipping Included'}
                          </div>
                        </div>
                        <div style={{ fontFamily: 'Outfit, sans-serif', fontSize: '1.5rem', fontWeight: 800, color: '#FAF9FC' }}>
                          ₹{selectedOrder.totalAmount?.toLocaleString('en-IN')}
                        </div>
                      </div>
                    </div>

                    {/* Right Column: Customer Address + WhatsApp Controls */}
                    <div style={{ display: 'flex', flexDirection: 'column', gap: 16 }}>
                      {/* Customer & Delivery Address */}
                      <div
                        style={{
                          background: 'rgba(255, 255, 255, 0.02)',
                          border: '1px solid rgba(255, 255, 255, 0.08)',
                          borderRadius: 14,
                          padding: '16px 18px',
                          display: 'flex',
                          flexDirection: 'column',
                          gap: 10,
                        }}
                      >
                        <div style={{ fontSize: '0.74rem', fontWeight: 700, color: 'var(--accent-gold, #C9A84C)', textTransform: 'uppercase', letterSpacing: '0.06em' }}>
                          Customer &amp; Delivery Destination
                        </div>
                        <div>
                          <div style={{ fontWeight: 700, fontSize: '0.96rem', color: '#FAF9FC' }}>{selectedOrder.customer?.name}</div>
                          <div style={{ display: 'flex', alignItems: 'center', gap: 6, fontSize: '0.82rem', color: '#ACA6B8', marginTop: 4 }}>
                            <Phone size={13} />
                            <span>{formatOrderPhone(selectedOrder.customer?.mobile)}</span>
                          </div>
                        </div>
                        <div style={{ display: 'flex', alignItems: 'flex-start', gap: 7, fontSize: '0.82rem', color: '#E4E0EE', lineHeight: 1.5, paddingTop: 6, borderTop: '1px solid rgba(255, 255, 255, 0.06)' }}>
                          <MapPin size={15} color="#ACA6B8" style={{ flexShrink: 0, marginTop: 2 }} />
                          <div>
                            <div>{selectedOrder.customer?.address}</div>
                            <div>
                              {[
                                selectedOrder.customer?.city,
                                selectedOrder.customer?.state,
                                selectedOrder.customer?.country && selectedOrder.customer.country.toLowerCase() !== 'india'
                                  ? selectedOrder.customer.country
                                  : null,
                                selectedOrder.customer?.pincode,
                              ]
                                .filter(Boolean)
                                .join(' – ')}
                            </div>
                          </div>
                        </div>
                        {selectedOrder.customer?.notes && (
                          <div style={{ padding: '8px 10px', borderRadius: 8, background: 'rgba(255, 255, 255, 0.04)', fontSize: '0.76rem', color: '#ACA6B8' }}>
                            <strong style={{ color: '#FAF9FC' }}>Note: </strong>
                            {selectedOrder.customer.notes}
                          </div>
                        )}
                      </div>

                      {/* WhatsApp Cloud API Controls */}
                      <div
                        style={{
                          background: 'rgba(37, 211, 102, 0.04)',
                          border: '1px solid rgba(37, 211, 102, 0.2)',
                          borderRadius: 14,
                          padding: '16px 18px',
                          display: 'flex',
                          flexDirection: 'column',
                          gap: 12,
                        }}
                      >
                        <div style={{ fontSize: '0.74rem', fontWeight: 700, color: '#25D366', textTransform: 'uppercase', letterSpacing: '0.06em' }}>
                          WhatsApp Cloud API &amp; Alerts
                        </div>

                        <div style={{ fontSize: '0.74rem', color: '#ACA6B8', display: 'flex', flexWrap: 'wrap', gap: '4px 10px' }}>
                          <span>
                            Customer WA: <strong style={{ color: selectedOrder.whatsappDeliveryStatus === 'FAILED' ? '#EF4444' : '#25D366' }}>
                              {selectedOrder.whatsappDeliveryStatus || (selectedOrder.whatsappSentAt ? 'SENT' : 'PENDING')}
                            </strong>
                          </span>
                          {selectedOrder.adminWhatsappStatus && (
                            <span>
                              • Admin Alert: <strong style={{ color: selectedOrder.adminWhatsappStatus === 'FAILED' ? '#EF4444' : '#10B981' }}>
                                {selectedOrder.adminWhatsappStatus}
                              </strong>
                            </span>
                          )}
                          {selectedOrder.whatsappSendCount > 0 && (
                            <span>• Sent {selectedOrder.whatsappSendCount}x</span>
                          )}
                        </div>

                        {/* Custom Message Input */}
                        <form onSubmit={handleSendCustomWhatsApp} style={{ display: 'flex', gap: 6 }}>
                          <input
                            type="text"
                            value={customWaText}
                            onChange={(e) => setCustomWaText(e.target.value)}
                            placeholder="Send custom WhatsApp message..."
                            className="admin-input"
                            style={{ height: 35, fontSize: '0.78rem', flex: 1 }}
                          />
                          <button
                            type="submit"
                            disabled={sendingCustomWa || !customWaText.trim()}
                            style={{
                              display: 'inline-flex',
                              alignItems: 'center',
                              gap: 5,
                              height: 35,
                              padding: '0 12px',
                              borderRadius: 8,
                              border: '1px solid rgba(37, 211, 102, 0.45)',
                              background: 'rgba(37, 211, 102, 0.16)',
                              color: '#25D366',
                              fontSize: '0.76rem',
                              fontWeight: 700,
                              cursor: sendingCustomWa || !customWaText.trim() ? 'not-allowed' : 'pointer',
                              opacity: sendingCustomWa || !customWaText.trim() ? 0.55 : 1,
                              whiteSpace: 'nowrap',
                            }}
                          >
                            <Send size={13} />
                            <span>{sendingCustomWa ? 'Sending...' : 'Send'}</span>
                          </button>
                        </form>

                        {/* Action Buttons */}
                        <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap' }}>
                          <button
                            type="button"
                            disabled={resendingWhatsApp}
                            onClick={() => setShowResendConfirm(true)}
                            style={{
                              flex: 1,
                              display: 'inline-flex',
                              alignItems: 'center',
                              justifyContent: 'center',
                              gap: 6,
                              padding: '8px 12px',
                              borderRadius: 10,
                              background: 'rgba(37, 211, 102, 0.14)',
                              border: '1px solid rgba(37, 211, 102, 0.38)',
                              color: '#25D366',
                              fontSize: '0.78rem',
                              fontWeight: 700,
                              cursor: resendingWhatsApp ? 'not-allowed' : 'pointer',
                            }}
                          >
                            <RefreshCw size={13} className={resendingWhatsApp ? 'animate-spin' : ''} />
                            <span>{resendingWhatsApp ? 'Sending...' : 'Resend Update'}</span>
                          </button>

                          <button
                            type="button"
                            onClick={() => openWhatsAppChat(selectedOrder)}
                            style={{
                              flex: 1,
                              display: 'inline-flex',
                              alignItems: 'center',
                              justifyContent: 'center',
                              gap: 6,
                              padding: '8px 12px',
                              borderRadius: 10,
                              background: 'linear-gradient(135deg, #25D366, #128C7E)',
                              border: 'none',
                              color: '#FFFFFF',
                              fontSize: '0.78rem',
                              fontWeight: 700,
                              cursor: 'pointer',
                            }}
                          >
                            <MessageCircle size={14} />
                            <span>Chat</span>
                            <ExternalLink size={11} />
                          </button>
                        </div>
                      </div>
                    </div>
                  </div>
                </>
              )}
            </motion.div>
          </motion.div>
        )}
      </AnimatePresence>

      {/* Confirm Resend WhatsApp Modal */}
      <ConfirmModal
        isOpen={showResendConfirm}
        onClose={() => setShowResendConfirm(false)}
        onConfirm={() => handleResendWhatsApp(selectedOrder)}
        title="Resend WhatsApp Notification"
        message={`Resend the WhatsApp notification to ${selectedOrder?.customer?.name || 'the customer'} (${selectedOrder?.customer?.mobile || ''}) for order ${selectedOrder?.orderId}?`}
        confirmText={resendingWhatsApp ? 'Sending...' : 'Resend WhatsApp'}
        type="info"
        loading={resendingWhatsApp}
      />

      {/* 3-Inch (80mm) Thermal Invoice & Shipping Label Preview Studio */}
      <ThermalPrintModal
        isOpen={thermalStudio.isOpen}
        initialTab={thermalStudio.tab}
        order={thermalStudio.order || selectedOrder}
        onClose={() => setThermalStudio({ isOpen: false, tab: 'invoice', order: null })}
      />
    </div>
  );
};

export default Orders;
