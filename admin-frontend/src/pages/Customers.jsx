import React, { useState, useEffect, useCallback } from 'react';
import toast from 'react-hot-toast';
import {
  Users,
  Search,
  RefreshCw,
  Phone,
  MapPin,
  ShoppingBag,
  Heart,
  TrendingUp,
  DollarSign,
  ChevronRight,
  X,
  MessageCircle,
  Sparkles,
  Send,
  ExternalLink,
  CheckCircle2,
  Copy,
} from 'lucide-react';
import api from '../utils/api';
import { optimizeImageUrl } from '../utils/cloudinary';
import PageHeader from '../components/PageHeader';
import PageWrapper from '../components/PageWrapper';
import AdminDropdown from '../components/AdminDropdown';
import ConfirmModal from '../components/ConfirmModal';

const OFFER_TEMPLATES = [
  {
    title: 'Festive 20% Off',
    text: 'Festive Special: Enjoy an exclusive 20% OFF on our complete handcrafted designer glass bangle collection! Use code FESTIVE20 during checkout. Valid for this week only.',
  },
  {
    title: 'Free Luxury Gift Box',
    text: 'Privilege Treat: Get a complimentary premium velvet gift packaging box with your next handcrafted jewellery order over ₹999. Reply here to claim your offer.',
  },
  {
    title: 'New VIP Collection',
    text: 'VIP Early Access: Our brand new Bridal & Occasion Glass Bangle sets have arrived! Reply to this message to see exclusive designs before public release.',
  },
  {
    title: 'Free Express Shipping',
    text: 'Special Customer Benefit: Enjoy Free ST Courier Express Delivery on your next order, no minimum order value required! Reply with your favourite pieces.',
  },
];

const API_ORIGIN = (process.env.REACT_APP_API_URL || 'http://localhost:5000/api').replace(/\/api\/?$/, '');

const resolveMediaSrc = (url) => {
  if (!url) return '';
  if (/^https?:\/\//i.test(url)) return optimizeImageUrl(url, 200);
  if (url.startsWith('/')) return `${API_ORIGIN}${url}`;
  return url;
};

const Customers = () => {
  const [loading, setLoading] = useState(true);
  const [stats, setStats] = useState({
    totalCustomers: 0,
    repeatCustomers: 0,
    repeatRate: 0,
    totalRevenue: 0,
    totalOrdersCount: 0,
    overallAOV: 0,
  });
  const [customers, setCustomers] = useState([]);
  const [search, setSearch] = useState('');
  const [filterType, setFilterType] = useState('ALL'); // 'ALL' | 'REPEAT' | 'HIGH_SPEND'
  const [sortBy, setSortBy] = useState('lastOrderDate'); // 'lastOrderDate' | 'totalSpend' | 'totalOrders'

  // Selected customer for order history & cart/wishlist drawer
  const [selectedCustomer, setSelectedCustomer] = useState(null);
  const [drawerTab, setDrawerTab] = useState('orders'); // 'orders' | 'bag'
  const [loadingOrders, setLoadingOrders] = useState(false);
  const [customerOrders, setCustomerOrders] = useState([]);
  const [expandedOrderId, setExpandedOrderId] = useState(null);
  const [loadingBagWishlist, setLoadingBagWishlist] = useState(false);
  const [customerBag, setCustomerBag] = useState([]);
  const [customerBagTotal, setCustomerBagTotal] = useState(0);
  const [customerWishlist, setCustomerWishlist] = useState([]);

  // Custom WhatsApp Offer Modal State
  const [offerModalOpen, setOfferModalOpen] = useState(false);
  const [targetPhone, setTargetPhone] = useState('');
  const [targetName, setTargetName] = useState('');
  const [offerMessageText, setOfferMessageText] = useState(OFFER_TEMPLATES[0].text);
  const [sendingOffer, setSendingOffer] = useState(false);
  const [showOfferConfirm, setShowOfferConfirm] = useState(false);
  const [lastSentResult, setLastSentResult] = useState(null);

  const openOfferModal = (cust = null) => {
    if (cust) {
      setTargetPhone(cust.phone || '');
      setTargetName(cust.name || '');
    } else {
      setTargetPhone('');
      setTargetName('');
    }
    setLastSentResult(null);
    setOfferModalOpen(true);
  };

  const handleSendOffer = async () => {
    const cleanPhone = String(targetPhone).replace(/\D/g, '').slice(-10);
    if (!/^[6-9]\d{9}$/.test(cleanPhone)) {
      toast.error('Please enter a valid 10-digit Indian phone number (starting with 6-9).');
      return;
    }
    if (!offerMessageText.trim() || offerMessageText.trim().length < 5) {
      toast.error('Offer message must be at least 5 characters long.');
      return;
    }

    setSendingOffer(true);
    try {
      const res = await api.post('/admin/customers/send-whatsapp-offer', {
        customerPhone: cleanPhone,
        customerName: targetName.trim(),
        offerMessage: offerMessageText.trim(),
      });

      if (res.data?.success) {
        toast.success(res.data.message || 'Custom WhatsApp offer sent successfully!');
        setLastSentResult({
          phone: cleanPhone,
          name: targetName.trim(),
          waLink: res.data.waLink,
          simulated: res.data.simulated,
        });
        setShowOfferConfirm(false);
      }
    } catch (err) {
      console.error('Failed to send customer WhatsApp offer:', err);
      toast.error(err.response?.data?.message || 'Failed to dispatch offer message.');
      setShowOfferConfirm(false);
    } finally {
      setSendingOffer(false);
    }
  };

  const fetchCustomers = useCallback(async () => {
    setLoading(true);
    try {
      const res = await api.get('/admin/customers', {
        params: {
          search,
          sortBy,
          sortOrder: 'desc',
        },
      });
      if (res.data?.success) {
        setStats(res.data.stats || {});
        setCustomers(res.data.customers || []);
      }
    } catch (err) {
      console.error('Error fetching customers:', err);
      toast.error('Failed to load customer analytics');
    } finally {
      setLoading(false);
    }
  }, [search, sortBy]);

  useEffect(() => {
    fetchCustomers();
  }, [fetchCustomers]);

  // Load orders + cart & wishlist for a specific customer
  const handleOpenCustomer = async (cust, initialTab = 'orders') => {
    setSelectedCustomer(cust);
    setDrawerTab(initialTab);
    setLoadingOrders(true);
    setLoadingBagWishlist(true);
    setExpandedOrderId(null);
    setCustomerOrders([]);
    setCustomerBag([]);
    setCustomerBagTotal(0);
    setCustomerWishlist([]);

    const identifier = cust.userId || cust.id || cust.phone;
    const [ordersRes, bagRes] = await Promise.allSettled([
      api.get(`/admin/customers/${encodeURIComponent(cust.phone)}/orders`, {
        params: cust.userId || cust.id ? { userId: cust.userId || cust.id } : undefined,
      }),
      api.get(`/admin/customers/${encodeURIComponent(identifier)}/bag-wishlist`, {
        params: cust.userId || cust.id ? { userId: cust.userId || cust.id } : undefined,
      }),
    ]);

    if (ordersRes.status === 'fulfilled' && ordersRes.value.data?.success) {
      setCustomerOrders(ordersRes.value.data.orders || []);
    } else if (ordersRes.status === 'rejected') {
      console.error('Error fetching customer orders:', ordersRes.reason);
      toast.error('Failed to load customer orders');
    }
    setLoadingOrders(false);

    if (bagRes.status === 'fulfilled' && bagRes.value.data?.success) {
      setCustomerBag(bagRes.value.data.cartItems || []);
      setCustomerBagTotal(bagRes.value.data.cartTotal || 0);
      setCustomerWishlist(bagRes.value.data.wishlistItems || []);
    } else if (bagRes.status === 'rejected') {
      console.error('Error fetching customer cart/wishlist:', bagRes.reason);
      toast.error('Failed to load customer cart & wishlist');
    }
    setLoadingBagWishlist(false);
  };

  // Filtered list based on tab
  const displayedCustomers = customers.filter((c) => {
    if (filterType === 'REPEAT') return c.totalOrders > 1;
    if (filterType === 'HIGH_SPEND') return c.totalSpend >= 2000;
    return true;
  });

  return (
    <PageWrapper>
      <PageHeader
        title="Customer Management & Analytics"
        subtitle="Track customer order history, lifetime value (LTV), repeat rates, and engagement."
        icon={Users}
      >
        <div style={{ display: 'flex', alignItems: 'center', gap: 10 }}>
          <button
            onClick={() => openOfferModal(null)}
            style={{
              display: 'inline-flex',
              alignItems: 'center',
              gap: 8,
              padding: '9px 18px',
              borderRadius: 10,
              background: 'linear-gradient(135deg, var(--accent-pink, #EC168C), var(--accent-purple, #9B3DFF))',
              border: 'none',
              color: '#FFFFFF',
              fontSize: '0.86rem',
              fontWeight: 700,
              cursor: 'pointer',
              boxShadow: '0 4px 16px rgba(236, 22, 140, 0.35)',
              transition: 'transform 0.15s ease',
            }}
            onMouseEnter={(e) => (e.currentTarget.style.transform = 'translateY(-1px)')}
            onMouseLeave={(e) => (e.currentTarget.style.transform = 'none')}
          >
            <Sparkles size={16} />
            <span>Send WhatsApp Offer</span>
          </button>

          <button
            onClick={fetchCustomers}
            disabled={loading}
            style={{
              display: 'inline-flex',
              alignItems: 'center',
              gap: 8,
              padding: '9px 18px',
              borderRadius: 10,
              background: 'rgba(255, 255, 255, 0.06)',
              border: '1px solid rgba(255, 255, 255, 0.12)',
              color: '#FFFFFF',
              fontSize: '0.86rem',
              fontWeight: 600,
              cursor: loading ? 'not-allowed' : 'pointer',
            }}
          >
            <RefreshCw size={15} className={loading ? 'animate-spin' : ''} />
            Refresh
          </button>
        </div>
      </PageHeader>

      {/* KPI Stats Cards */}
      <div
        className="dashboard-stats-grid"
        style={{
          display: 'grid',
          gridTemplateColumns: 'repeat(auto-fit, minmax(210px, 1fr))',
          gap: 14,
          marginBottom: 20,
        }}
      >
        {/* Total Customers */}
        <div
          className="stat-card"
          style={{
            background: 'var(--card-bg, #151420)',
            border: '1px solid rgba(255, 255, 255, 0.08)',
            borderRadius: 14,
            padding: '14px 16px',
            boxShadow: '0 8px 24px rgba(0, 0, 0, 0.25)',
          }}
        >
          <div className="stat-card-top" style={{ display: 'flex', alignItems: 'flex-start', justifyContent: 'space-between', marginBottom: 6 }}>
            <div style={{ minWidth: 0 }}>
              <div className="stat-card-label" style={{ fontSize: '0.7rem', fontWeight: 700, color: '#ACA6B8', textTransform: 'uppercase', letterSpacing: '0.06em', marginBottom: 4 }}>
                Total Customers
              </div>
              <div className="stat-card-val" style={{ fontSize: '1.55rem', fontWeight: 800, color: '#FAF9FC', fontFamily: 'Outfit, sans-serif', lineHeight: 1.1 }}>
                {stats.totalCustomers}
              </div>
            </div>
            <div className="stat-card-icon" style={{ width: 34, height: 34, borderRadius: 10, background: 'rgba(59, 130, 246, 0.12)', color: '#3B82F6', display: 'flex', alignItems: 'center', justifyContent: 'center', flexShrink: 0, marginLeft: 8 }}>
              <Users size={16} />
            </div>
          </div>
          <div className="stat-card-footer" style={{ fontSize: '0.74rem', color: '#ACA6B8', marginTop: 6 }}>
            Unique buyer profiles
          </div>
        </div>

        {/* Repeat Customers */}
        <div
          className="stat-card"
          style={{
            background: 'var(--card-bg, #151420)',
            border: '1px solid rgba(255, 255, 255, 0.08)',
            borderRadius: 14,
            padding: '14px 16px',
            boxShadow: '0 8px 24px rgba(0, 0, 0, 0.25)',
          }}
        >
          <div className="stat-card-top" style={{ display: 'flex', alignItems: 'flex-start', justifyContent: 'space-between', marginBottom: 6 }}>
            <div style={{ minWidth: 0 }}>
              <div className="stat-card-label" style={{ fontSize: '0.7rem', fontWeight: 700, color: '#ACA6B8', textTransform: 'uppercase', letterSpacing: '0.06em', marginBottom: 4 }}>
                Repeat Buyers
              </div>
              <div className="stat-card-val" style={{ fontSize: '1.55rem', fontWeight: 800, color: '#FAF9FC', fontFamily: 'Outfit, sans-serif', lineHeight: 1.1 }}>
                {stats.repeatCustomers}
                <span style={{ fontSize: '0.78rem', color: '#10B981', fontWeight: 700, marginLeft: 6 }}>
                  ({stats.repeatRate}%)
                </span>
              </div>
            </div>
            <div className="stat-card-icon" style={{ width: 34, height: 34, borderRadius: 10, background: 'rgba(16, 185, 129, 0.12)', color: '#10B981', display: 'flex', alignItems: 'center', justifyContent: 'center', flexShrink: 0, marginLeft: 8 }}>
              <TrendingUp size={16} />
            </div>
          </div>
          <div className="stat-card-footer" style={{ fontSize: '0.74rem', color: '#ACA6B8', marginTop: 6 }}>
            Placed 2 or more orders
          </div>
        </div>

        {/* Total Lifetime Value */}
        <div
          className="stat-card"
          style={{
            background: 'var(--card-bg, #151420)',
            border: '1px solid rgba(255, 255, 255, 0.08)',
            borderRadius: 14,
            padding: '14px 16px',
            boxShadow: '0 8px 24px rgba(0, 0, 0, 0.25)',
          }}
        >
          <div className="stat-card-top" style={{ display: 'flex', alignItems: 'flex-start', justifyContent: 'space-between', marginBottom: 6 }}>
            <div style={{ minWidth: 0 }}>
              <div className="stat-card-label" style={{ fontSize: '0.7rem', fontWeight: 700, color: '#ACA6B8', textTransform: 'uppercase', letterSpacing: '0.06em', marginBottom: 4 }}>
                Total Revenue (LTV)
              </div>
              <div className="stat-card-val" style={{ fontSize: '1.55rem', fontWeight: 800, color: '#FAF9FC', fontFamily: 'Outfit, sans-serif', lineHeight: 1.1 }}>
                ₹{stats.totalRevenue?.toLocaleString('en-IN') || 0}
              </div>
            </div>
            <div className="stat-card-icon" style={{ width: 34, height: 34, borderRadius: 10, background: 'rgba(236, 72, 153, 0.12)', color: '#EC4899', display: 'flex', alignItems: 'center', justifyContent: 'center', flexShrink: 0, marginLeft: 8 }}>
              <DollarSign size={16} />
            </div>
          </div>
          <div className="stat-card-footer" style={{ fontSize: '0.74rem', color: '#ACA6B8', marginTop: 6 }}>
            Across {stats.totalOrdersCount} total orders
          </div>
        </div>

        {/* Average Spend / AOV */}
        <div
          className="stat-card"
          style={{
            background: 'var(--card-bg, #151420)',
            border: '1px solid rgba(255, 255, 255, 0.08)',
            borderRadius: 14,
            padding: '14px 16px',
            boxShadow: '0 8px 24px rgba(0, 0, 0, 0.25)',
          }}
        >
          <div className="stat-card-top" style={{ display: 'flex', alignItems: 'flex-start', justifyContent: 'space-between', marginBottom: 6 }}>
            <div style={{ minWidth: 0 }}>
              <div className="stat-card-label" style={{ fontSize: '0.7rem', fontWeight: 700, color: '#ACA6B8', textTransform: 'uppercase', letterSpacing: '0.06em', marginBottom: 4 }}>
                Average Order Value
              </div>
              <div className="stat-card-val" style={{ fontSize: '1.55rem', fontWeight: 800, color: '#FAF9FC', fontFamily: 'Outfit, sans-serif', lineHeight: 1.1 }}>
                ₹{stats.overallAOV?.toLocaleString('en-IN') || 0}
              </div>
            </div>
            <div className="stat-card-icon" style={{ width: 34, height: 34, borderRadius: 10, background: 'rgba(245, 158, 11, 0.12)', color: '#F59E0B', display: 'flex', alignItems: 'center', justifyContent: 'center', flexShrink: 0, marginLeft: 8 }}>
              <ShoppingBag size={16} />
            </div>
          </div>
          <div className="stat-card-footer" style={{ fontSize: '0.74rem', color: '#ACA6B8', marginTop: 6 }}>
            Per order average spend
          </div>
        </div>
      </div>

      {/* Search & Filter Toolbar */}
      <div
        style={{
          display: 'flex',
          alignItems: 'center',
          justifyContent: 'space-between',
          flexWrap: 'wrap',
          gap: 12,
          background: 'var(--card-bg, #151420)',
          border: '1px solid rgba(255, 255, 255, 0.08)',
          borderRadius: 14,
          padding: '14px 18px',
          marginBottom: 20,
        }}
      >
        {/* Search */}
        <div style={{ display: 'flex', alignItems: 'center', gap: 10, flex: 1, minWidth: 'min(100%, 240px)' }}>
          <Search size={16} style={{ color: '#ACA6B8' }} />
          <input
            type="text"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="Search by customer name, phone (+91), or city..."
            style={{
              background: 'transparent',
              border: 'none',
              color: '#FAF9FC',
              fontSize: '0.88rem',
              outline: 'none',
              width: '100%',
            }}
          />
        </div>

        {/* Filter Pills */}
        <div style={{ display: 'flex', alignItems: 'center', gap: 8, flexWrap: 'wrap' }}>
          <button
            onClick={() => setFilterType('ALL')}
            style={{
              padding: '6px 14px',
              borderRadius: 8,
              fontSize: '0.78rem',
              fontWeight: 600,
              cursor: 'pointer',
              border: 'none',
              background: filterType === 'ALL' ? '#C4386C' : 'rgba(255, 255, 255, 0.06)',
              color: '#FFFFFF',
            }}
          >
            All ({customers.length})
          </button>
          <button
            onClick={() => setFilterType('REPEAT')}
            style={{
              padding: '6px 14px',
              borderRadius: 8,
              fontSize: '0.78rem',
              fontWeight: 600,
              cursor: 'pointer',
              border: 'none',
              background: filterType === 'REPEAT' ? '#10B981' : 'rgba(255, 255, 255, 0.06)',
              color: '#FFFFFF',
            }}
          >
            Repeat Buyers ({customers.filter((c) => c.totalOrders > 1).length})
          </button>
          <button
            onClick={() => setFilterType('HIGH_SPEND')}
            style={{
              padding: '6px 14px',
              borderRadius: 8,
              fontSize: '0.78rem',
              fontWeight: 600,
              cursor: 'pointer',
              border: 'none',
              background: filterType === 'HIGH_SPEND' ? '#8B5CF6' : 'rgba(255, 255, 255, 0.06)',
              color: '#FFFFFF',
            }}
          >
            High Value (≥ ₹2,000)
          </button>

          {/* Sort By Dropdown */}
          <AdminDropdown
            value={sortBy}
            onChange={setSortBy}
            title="Sort Customers"
            align="right"
            options={[
              { value: 'lastOrderDate', label: 'Most Recent Activity', icon: '🕒' },
              { value: 'totalSpend', label: 'Highest Total Spend', icon: '💰' },
              { value: 'totalOrders', label: 'Most Orders Placed', icon: '📦' },
            ]}
          />
        </div>
      </div>

      {/* Customers Table */}
      <div
        style={{
          background: 'var(--card-bg, #151420)',
          border: '1px solid rgba(255, 255, 255, 0.08)',
          borderRadius: 16,
          overflow: 'hidden',
          boxShadow: '0 8px 32px rgba(0, 0, 0, 0.3)',
        }}
      >
        <div style={{ overflowX: 'auto' }}>
          <table style={{ width: '100%', borderCollapse: 'collapse', textAlign: 'left', minWidth: 840 }}>
            <thead>
              <tr style={{ background: 'rgba(255, 255, 255, 0.03)', borderBottom: '1px solid rgba(255, 255, 255, 0.08)' }}>
                <th style={{ padding: '14px 16px', fontSize: '0.75rem', fontWeight: 700, color: '#ACA6B8', textTransform: 'uppercase', letterSpacing: '0.06em', whiteSpace: 'nowrap' }}>Customer</th>
                <th style={{ padding: '14px 16px', fontSize: '0.75rem', fontWeight: 700, color: '#ACA6B8', textTransform: 'uppercase', letterSpacing: '0.06em', whiteSpace: 'nowrap' }}>Orders</th>
                <th style={{ padding: '14px 16px', fontSize: '0.75rem', fontWeight: 700, color: '#ACA6B8', textTransform: 'uppercase', letterSpacing: '0.06em', whiteSpace: 'nowrap' }}>Total Spend (LTV)</th>
                <th style={{ padding: '14px 16px', fontSize: '0.75rem', fontWeight: 700, color: '#ACA6B8', textTransform: 'uppercase', letterSpacing: '0.06em', whiteSpace: 'nowrap' }}>Avg. Order</th>
                <th style={{ padding: '14px 16px', fontSize: '0.75rem', fontWeight: 700, color: '#ACA6B8', textTransform: 'uppercase', letterSpacing: '0.06em', whiteSpace: 'nowrap' }}>Location</th>
                <th style={{ padding: '14px 16px', fontSize: '0.75rem', fontWeight: 700, color: '#ACA6B8', textTransform: 'uppercase', letterSpacing: '0.06em', whiteSpace: 'nowrap' }}>Last Active</th>
                <th style={{ padding: '14px 16px', fontSize: '0.75rem', fontWeight: 700, color: '#ACA6B8', textTransform: 'uppercase', letterSpacing: '0.06em', textAlign: 'right', whiteSpace: 'nowrap', width: '1%' }}>Actions</th>
              </tr>
            </thead>
            <tbody>
              {loading ? (
                <tr>
                  <td colSpan={7} style={{ padding: 48, textAlign: 'center', color: '#ACA6B8' }}>
                    <RefreshCw size={24} className="animate-spin" style={{ margin: '0 auto 10px', display: 'block' }} />
                    Loading customer analytics...
                  </td>
                </tr>
              ) : displayedCustomers.length === 0 ? (
                <tr>
                  <td colSpan={7} style={{ padding: 48, textAlign: 'center', color: '#ACA6B8' }}>
                    No customers found matching your criteria.
                  </td>
                </tr>
              ) : (
                displayedCustomers.map((cust) => (
                  <tr
                    key={cust.phone}
                    onClick={() => handleOpenCustomer(cust)}
                    style={{
                      borderBottom: '1px solid rgba(255, 255, 255, 0.05)',
                      cursor: 'pointer',
                      transition: 'background 0.15s ease',
                    }}
                    onMouseEnter={(e) => (e.currentTarget.style.background = 'rgba(255, 255, 255, 0.03)')}
                    onMouseLeave={(e) => (e.currentTarget.style.background = 'transparent')}
                  >
                    {/* Customer */}
                    <td style={{ padding: '14px 16px' }}>
                      <div style={{ display: 'flex', alignItems: 'center', gap: 12 }}>
                        <div
                          style={{
                            width: 38,
                            height: 38,
                            borderRadius: '50%',
                            background: cust.totalOrders > 1 ? 'linear-gradient(135deg, #EC168C, #8A2BE2)' : 'rgba(255, 255, 255, 0.08)',
                            color: '#FFFFFF',
                            display: 'flex',
                            alignItems: 'center',
                            justifyContent: 'center',
                            fontWeight: 700,
                            fontSize: '0.85rem',
                            flexShrink: 0,
                          }}
                        >
                          {cust.name.charAt(0).toUpperCase()}
                        </div>
                        <div style={{ minWidth: 0 }}>
                          <div style={{ fontWeight: 700, fontSize: '0.92rem', color: '#FAF9FC', whiteSpace: 'nowrap' }}>
                            {cust.name}
                          </div>
                          <div style={{ fontSize: '0.78rem', color: '#ACA6B8', display: 'flex', alignItems: 'center', gap: 4, marginTop: 2, whiteSpace: 'nowrap' }}>
                            <Phone size={12} />
                            {cust.displayPhone || `+91 ${cust.phone}`}
                          </div>
                        </div>
                      </div>
                    </td>

                    {/* Orders count */}
                    <td style={{ padding: '14px 16px', whiteSpace: 'nowrap' }}>
                      <span
                        style={{
                          display: 'inline-flex',
                          alignItems: 'center',
                          gap: 5,
                          padding: '4px 11px',
                          borderRadius: 999,
                          fontSize: '0.75rem',
                          fontWeight: 700,
                          whiteSpace: 'nowrap',
                          fontVariantNumeric: 'tabular-nums',
                          letterSpacing: '0.01em',
                          background:
                            cust.totalOrders > 1
                              ? 'rgba(16, 185, 129, 0.14)'
                              : cust.totalOrders === 1
                              ? 'rgba(201, 168, 76, 0.14)'
                              : 'rgba(255, 255, 255, 0.04)',
                          color:
                            cust.totalOrders > 1
                              ? '#34D399'
                              : cust.totalOrders === 1
                              ? '#E5C378'
                              : '#9CA3AF',
                          border:
                            cust.totalOrders > 1
                              ? '1px solid rgba(16, 185, 129, 0.34)'
                              : cust.totalOrders === 1
                              ? '1px solid rgba(201, 168, 76, 0.34)'
                              : '1px solid rgba(255, 255, 255, 0.1)',
                        }}
                      >
                        <span style={{ fontWeight: 800 }}>{cust.totalOrders}</span>
                        <span style={{ fontWeight: 600, opacity: 0.9 }}>
                          {cust.totalOrders === 1 ? 'order' : 'orders'}
                        </span>
                      </span>
                    </td>

                    {/* Total Spend */}
                    <td style={{ padding: '14px 16px', whiteSpace: 'nowrap' }}>
                      <div style={{ fontWeight: 800, fontSize: '0.95rem', color: '#FAF9FC', fontFamily: 'Outfit, sans-serif' }}>
                        ₹{cust.totalSpend.toLocaleString('en-IN')}
                      </div>
                    </td>

                    {/* AOV */}
                    <td style={{ padding: '14px 16px', whiteSpace: 'nowrap' }}>
                      <div style={{ fontWeight: 600, fontSize: '0.88rem', color: '#ACA6B8', fontFamily: 'Outfit, sans-serif' }}>
                        ₹{cust.averageOrderValue.toLocaleString('en-IN')}
                      </div>
                    </td>

                    {/* City */}
                    <td style={{ padding: '14px 16px' }}>
                      <div style={{ fontSize: '0.84rem', color: '#FAF9FC', display: 'flex', alignItems: 'center', gap: 5, whiteSpace: 'nowrap' }}>
                        <MapPin size={13} style={{ color: '#ACA6B8', flexShrink: 0 }} />
                        {cust.city || '—'}
                      </div>
                    </td>

                    {/* Last Active */}
                    <td style={{ padding: '14px 16px', whiteSpace: 'nowrap' }}>
                      <div style={{ fontSize: '0.8rem', color: '#ACA6B8' }}>
                        {cust.lastActivityDate || cust.lastOrderDate
                          ? new Date(cust.lastActivityDate || cust.lastOrderDate).toLocaleDateString('en-IN', { day: 'numeric', month: 'short', year: 'numeric' })
                          : '—'}
                      </div>
                    </td>

                    {/* Action */}
                    <td style={{ padding: '14px 16px', textAlign: 'right', whiteSpace: 'nowrap', width: '1%' }}>
                      <div style={{ display: 'inline-flex', alignItems: 'center', gap: 6, justifyContent: 'flex-end', flexWrap: 'nowrap', whiteSpace: 'nowrap' }}>
                        <button
                          onClick={(e) => {
                            e.stopPropagation();
                            handleOpenCustomer(cust, 'bag');
                          }}
                          title="View customer's saved Cart & Wishlist items"
                          style={{
                            height: 30,
                            padding: '0 10px',
                            borderRadius: 8,
                            background: 'rgba(139, 92, 246, 0.14)',
                            border: '1px solid rgba(139, 92, 246, 0.35)',
                            color: '#C4B5FD',
                            fontWeight: 700,
                            fontSize: '0.74rem',
                            cursor: 'pointer',
                            display: 'inline-flex',
                            alignItems: 'center',
                            gap: 5,
                            whiteSpace: 'nowrap',
                            flexShrink: 0,
                          }}
                        >
                          <ShoppingBag size={12} />
                          <span>Cart ({cust.cartItemsCount || 0})</span>
                          <span style={{ opacity: 0.55 }}>•</span>
                          <Heart size={12} style={{ color: '#F472B6' }} />
                          <span>({cust.wishlistItemsCount || 0})</span>
                        </button>
                        <button
                          onClick={(e) => {
                            e.stopPropagation();
                            openOfferModal(cust);
                          }}
                          title="Send custom WhatsApp offer"
                          style={{
                            height: 30,
                            padding: '0 10px',
                            borderRadius: 8,
                            background: 'rgba(37, 211, 102, 0.12)',
                            border: '1px solid rgba(37, 211, 102, 0.35)',
                            color: '#25D366',
                            fontWeight: 700,
                            fontSize: '0.74rem',
                            cursor: 'pointer',
                            display: 'inline-flex',
                            alignItems: 'center',
                            gap: 5,
                            whiteSpace: 'nowrap',
                            flexShrink: 0,
                          }}
                        >
                          <Sparkles size={12} />
                          <span>Offer</span>
                        </button>
                        <button
                          onClick={(e) => {
                            e.stopPropagation();
                            handleOpenCustomer(cust, 'orders');
                          }}
                          style={{
                            height: 30,
                            padding: '0 11px',
                            borderRadius: 8,
                            background: 'rgba(196, 56, 108, 0.15)',
                            border: '1px solid rgba(196, 56, 108, 0.3)',
                            color: '#EC4899',
                            fontWeight: 700,
                            fontSize: '0.74rem',
                            cursor: 'pointer',
                            display: 'inline-flex',
                            alignItems: 'center',
                            gap: 5,
                            whiteSpace: 'nowrap',
                            flexShrink: 0,
                          }}
                        >
                          <span>History</span>
                          <ChevronRight size={13} />
                        </button>
                      </div>
                    </td>
                  </tr>
                ))
              )}
            </tbody>
          </table>
        </div>
      </div>

      {/* Customer Details & Order History Drawer / Modal */}
      {selectedCustomer && (
        <div
          style={{
            position: 'fixed',
            inset: 0,
            zIndex: 9999,
            background: 'rgba(0, 0, 0, 0.75)',
            backdropFilter: 'blur(8px)',
            display: 'flex',
            justifyContent: 'flex-end',
          }}
          onClick={() => setSelectedCustomer(null)}
        >
          <div
            style={{
              width: '100%',
              maxWidth: 620,
              height: '100%',
              background: '#151420',
              borderLeft: '1px solid rgba(255, 255, 255, 0.12)',
              boxShadow: '-8px 0 36px rgba(0, 0, 0, 0.6)',
              overflowY: 'auto',
              padding: '24px 24px',
              display: 'flex',
              flexDirection: 'column',
              boxSizing: 'border-box',
            }}
            onClick={(e) => e.stopPropagation()}
          >
            {/* Drawer Header */}
            <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', paddingBottom: 18, borderBottom: '1px solid rgba(255, 255, 255, 0.08)', marginBottom: 20 }}>
              <div style={{ display: 'flex', alignItems: 'center', gap: 12 }}>
                <div
                  style={{
                    width: 44,
                    height: 44,
                    borderRadius: '50%',
                    background: 'linear-gradient(135deg, #EC168C, #8A2BE2)',
                    color: '#FFFFFF',
                    display: 'flex',
                    alignItems: 'center',
                    justifyContent: 'center',
                    fontWeight: 800,
                    fontSize: '1.1rem',
                  }}
                >
                  {selectedCustomer.name.charAt(0).toUpperCase()}
                </div>
                <div>
                  <h2 style={{ fontSize: '1.25rem', fontWeight: 800, color: '#FAF9FC', margin: 0 }}>
                    {selectedCustomer.name}
                  </h2>
                  <div style={{ fontSize: '0.82rem', color: '#ACA6B8', marginTop: 2 }}>
                    {selectedCustomer.displayPhone || `+91 ${selectedCustomer.phone}`} {selectedCustomer.city ? `• ${selectedCustomer.city}` : ''}
                  </div>
                </div>
              </div>

              <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
                <button
                  type="button"
                  onClick={() => openOfferModal(selectedCustomer)}
                  style={{
                    padding: '8px 12px',
                    borderRadius: 8,
                    background: 'linear-gradient(135deg, rgba(236, 22, 140, 0.2), rgba(138, 43, 226, 0.2))',
                    border: '1px solid rgba(236, 22, 140, 0.4)',
                    color: '#F472B6',
                    display: 'inline-flex',
                    alignItems: 'center',
                    gap: 6,
                    fontSize: '0.78rem',
                    fontWeight: 700,
                    cursor: 'pointer',
                  }}
                >
                  <Sparkles size={14} /> Send Offer
                </button>
                <a
                  href={`https://wa.me/${selectedCustomer.waDigits || `91${selectedCustomer.phone}`}`}
                  target="_blank"
                  rel="noopener noreferrer"
                  style={{
                    padding: '8px 12px',
                    borderRadius: 8,
                    background: '#25D366',
                    color: '#FFFFFF',
                    display: 'inline-flex',
                    alignItems: 'center',
                    gap: 6,
                    fontSize: '0.78rem',
                    fontWeight: 700,
                    textDecoration: 'none',
                  }}
                >
                  <MessageCircle size={14} /> WhatsApp
                </a>
                <button
                  onClick={() => setSelectedCustomer(null)}
                  style={{
                    width: 34,
                    height: 34,
                    borderRadius: '50%',
                    background: 'rgba(255, 255, 255, 0.08)',
                    border: 'none',
                    color: '#FAF9FC',
                    cursor: 'pointer',
                    display: 'flex',
                    alignItems: 'center',
                    justifyContent: 'center',
                  }}
                >
                  <X size={18} />
                </button>
              </div>
            </div>

            {/* Customer Summary Cards */}
            <div
              style={{
                display: 'grid',
                gridTemplateColumns: 'repeat(3, 1fr)',
                gap: 10,
                marginBottom: 24,
              }}
            >
              <div style={{ background: 'rgba(255, 255, 255, 0.04)', borderRadius: 12, padding: '12px 14px', border: '1px solid rgba(255, 255, 255, 0.06)' }}>
                <div style={{ fontSize: '0.72rem', color: '#ACA6B8', textTransform: 'uppercase', fontWeight: 600 }}>Total Spent</div>
                <div style={{ fontSize: '1.2rem', fontWeight: 800, color: '#FAF9FC', fontFamily: 'Outfit, sans-serif', marginTop: 4 }}>
                  ₹{selectedCustomer.totalSpend.toLocaleString('en-IN')}
                </div>
              </div>

              <div style={{ background: 'rgba(255, 255, 255, 0.04)', borderRadius: 12, padding: '12px 14px', border: '1px solid rgba(255, 255, 255, 0.06)' }}>
                <div style={{ fontSize: '0.72rem', color: '#ACA6B8', textTransform: 'uppercase', fontWeight: 600 }}>Total Orders</div>
                <div style={{ fontSize: '1.2rem', fontWeight: 800, color: '#FAF9FC', fontFamily: 'Outfit, sans-serif', marginTop: 4 }}>
                  {selectedCustomer.totalOrders}
                </div>
              </div>

              <div style={{ background: 'rgba(255, 255, 255, 0.04)', borderRadius: 12, padding: '12px 14px', border: '1px solid rgba(255, 255, 255, 0.06)' }}>
                <div style={{ fontSize: '0.72rem', color: '#ACA6B8', textTransform: 'uppercase', fontWeight: 600 }}>Avg. Order</div>
                <div style={{ fontSize: '1.2rem', fontWeight: 800, color: '#FAF9FC', fontFamily: 'Outfit, sans-serif', marginTop: 4 }}>
                  ₹{selectedCustomer.averageOrderValue.toLocaleString('en-IN')}
                </div>
              </div>
            </div>

            {/* Drawer Section Switcher */}
            <div
              style={{
                display: 'grid',
                gridTemplateColumns: '1fr 1fr',
                gap: 8,
                padding: 4,
                borderRadius: 12,
                background: 'rgba(255, 255, 255, 0.04)',
                border: '1px solid rgba(255, 255, 255, 0.08)',
                marginBottom: 18,
              }}
            >
              <button
                type="button"
                onClick={() => setDrawerTab('orders')}
                style={{
                  padding: '9px 12px',
                  borderRadius: 9,
                  border: 'none',
                  cursor: 'pointer',
                  fontSize: '0.82rem',
                  fontWeight: 700,
                  display: 'flex',
                  alignItems: 'center',
                  justifyContent: 'center',
                  gap: 6,
                  background: drawerTab === 'orders' ? 'linear-gradient(135deg, #EC168C, #8A2BE2)' : 'transparent',
                  color: drawerTab === 'orders' ? '#FFFFFF' : '#ACA6B8',
                }}
              >
                <ShoppingBag size={14} />
                <span>Orders ({loadingOrders ? selectedCustomer.totalOrders : customerOrders.length})</span>
              </button>
              <button
                type="button"
                onClick={() => setDrawerTab('bag')}
                style={{
                  padding: '9px 12px',
                  borderRadius: 9,
                  border: 'none',
                  cursor: 'pointer',
                  fontSize: '0.82rem',
                  fontWeight: 700,
                  display: 'flex',
                  alignItems: 'center',
                  justifyContent: 'center',
                  gap: 6,
                  background: drawerTab === 'bag' ? 'linear-gradient(135deg, #EC168C, #8A2BE2)' : 'transparent',
                  color: drawerTab === 'bag' ? '#FFFFFF' : '#ACA6B8',
                }}
              >
                <Heart size={14} />
                <span>
                  Cart ({loadingBagWishlist ? (selectedCustomer.cartItemsCount || 0) : customerBag.reduce((s, i) => s + (i.quantity || 1), 0)}) &bull; Wishlist ({loadingBagWishlist ? (selectedCustomer.wishlistItemsCount || 0) : customerWishlist.length})
                </span>
              </button>
            </div>

            {drawerTab === 'orders' ? (
              <>
            {/* Order History Timeline Heading */}
            <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', marginBottom: 14 }}>
              <h3 style={{ fontSize: '0.94rem', fontWeight: 700, color: '#FAF9FC', margin: 0, textTransform: 'uppercase', letterSpacing: '0.06em' }}>
                Order History ({customerOrders.length})
              </h3>
              <span style={{ fontSize: '0.78rem', color: '#ACA6B8' }}>Click order to see full details</span>
            </div>

            {/* Orders List */}
            {loadingOrders ? (
              <div style={{ textAlign: 'center', padding: 36, color: '#ACA6B8' }}>
                <RefreshCw size={20} className="animate-spin" style={{ margin: '0 auto 8px', display: 'block' }} />
                Loading orders...
              </div>
            ) : customerOrders.length === 0 ? (
              <div style={{ textAlign: 'center', padding: 36, color: '#ACA6B8', background: 'rgba(255, 255, 255, 0.02)', borderRadius: 12 }}>
                No past orders found for this customer phone number.
              </div>
            ) : (
              <div style={{ display: 'flex', flexDirection: 'column', gap: 12 }}>
                {customerOrders.map((ord) => {
                  const isExpanded = expandedOrderId === ord._id;

                  return (
                    <div
                      key={ord._id}
                      style={{
                        background: 'rgba(255, 255, 255, 0.03)',
                        border: '1px solid rgba(255, 255, 255, 0.08)',
                        borderRadius: 14,
                        overflow: 'hidden',
                        transition: 'border-color 0.2s ease',
                      }}
                    >
                      {/* Order Summary Row */}
                      <div
                        onClick={() => setExpandedOrderId(isExpanded ? null : ord._id)}
                        style={{
                          padding: '14px 16px',
                          display: 'flex',
                          alignItems: 'center',
                          justifyContent: 'space-between',
                          cursor: 'pointer',
                          background: isExpanded ? 'rgba(255, 255, 255, 0.04)' : 'transparent',
                        }}
                      >
                        <div>
                          <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
                            <span style={{ fontWeight: 800, fontSize: '0.94rem', color: '#FAF9FC', fontFamily: 'Outfit, sans-serif' }}>
                              #{ord.orderId}
                            </span>
                            <span
                              style={{
                                padding: '2px 8px',
                                borderRadius: 999,
                                fontSize: '0.72rem',
                                fontWeight: 700,
                                background:
                                  ord.status === 'DISPATCHED'
                                    ? 'rgba(139, 92, 246, 0.16)'
                                    : ord.status === 'CONFIRMED'
                                    ? 'rgba(59, 130, 246, 0.16)'
                                    : ord.status === 'CANCELLED'
                                    ? 'rgba(239, 68, 68, 0.16)'
                                    : 'rgba(245, 158, 11, 0.16)',
                                color:
                                  ord.status === 'DISPATCHED'
                                    ? '#8B5CF6'
                                    : ord.status === 'CONFIRMED'
                                    ? '#3B82F6'
                                    : ord.status === 'CANCELLED'
                                    ? '#EF4444'
                                    : '#F59E0B',
                              }}
                            >
                              {ord.status}
                            </span>
                          </div>
                          <div style={{ fontSize: '0.78rem', color: '#ACA6B8', marginTop: 4 }}>
                            {new Date(ord.createdAt).toLocaleDateString('en-IN', {
                              day: 'numeric',
                              month: 'short',
                              year: 'numeric',
                              hour: '2-digit',
                              minute: '2-digit',
                            })}
                          </div>
                        </div>

                        <div style={{ textAlign: 'right' }}>
                          <div style={{ fontWeight: 800, fontSize: '1rem', color: '#FAF9FC', fontFamily: 'Outfit, sans-serif' }}>
                            ₹{ord.totalAmount}
                          </div>
                          <div style={{ fontSize: '0.76rem', color: '#EC4899', fontWeight: 600, marginTop: 2 }}>
                            {ord.items?.length || 0} items {isExpanded ? '▲' : '▼'}
                          </div>
                        </div>
                      </div>

                      {/* Expanded Order Details */}
                      {isExpanded && (
                        <div
                          style={{
                            padding: '14px 16px',
                            borderTop: '1px solid rgba(255, 255, 255, 0.06)',
                            background: 'rgba(0, 0, 0, 0.2)',
                          }}
                        >
                          {/* Shipping info */}
                          <div style={{ marginBottom: 12, fontSize: '0.8rem', color: '#ACA6B8' }}>
                            <div style={{ fontWeight: 700, color: '#FAF9FC', marginBottom: 2 }}>Shipping Address:</div>
                            {ord.customerAddress || ord.shippingAddress?.streetAddress || '—'}, {ord.customerCity || ord.shippingAddress?.city || ''}
                          </div>

                          {/* Tracking ID if any */}
                          {ord.trackingId && (
                            <div style={{ marginBottom: 12, fontSize: '0.8rem', color: '#A78BFA', fontWeight: 600, display: 'flex', alignItems: 'center', gap: 8, flexWrap: 'wrap' }}>
                              <span>
                                AWB / Tracking: <span style={{ fontFamily: 'monospace', color: '#FAF9FC' }}>{ord.trackingId}</span> ({ord.courierPartner || 'ST Courier'})
                              </span>
                              <button
                                type="button"
                                onClick={() => {
                                  navigator.clipboard?.writeText(ord.trackingId);
                                  toast.success('AWB copied!');
                                }}
                                style={{
                                  background: 'rgba(255, 255, 255, 0.06)',
                                  border: '1px solid rgba(167, 139, 250, 0.35)',
                                  color: '#FAF9FC',
                                  borderRadius: 6,
                                  padding: '2px 7px',
                                  fontSize: '0.7rem',
                                  fontWeight: 600,
                                  cursor: 'pointer',
                                  display: 'inline-flex',
                                  alignItems: 'center',
                                  gap: 4,
                                }}
                              >
                                <Copy size={10} /> Copy AWB
                              </button>
                              <a
                                href="https://stcourier.com/track/shipment"
                                target="_blank"
                                rel="noopener noreferrer"
                                style={{
                                  color: '#A78BFA',
                                  textDecoration: 'none',
                                  display: 'inline-flex',
                                  alignItems: 'center',
                                  gap: 4,
                                  fontSize: '0.74rem',
                                  fontWeight: 700,
                                }}
                              >
                                Track <ExternalLink size={11} />
                              </a>
                            </div>
                          )}

                          {/* Items List */}
                          <div style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
                            {ord.items?.map((item, itemIdx) => (
                              <div
                                key={itemIdx}
                                style={{
                                  display: 'flex',
                                  alignItems: 'center',
                                  justifyContent: 'space-between',
                                  padding: '8px 12px',
                                  background: 'rgba(255, 255, 255, 0.03)',
                                  borderRadius: 8,
                                }}
                              >
                                <div style={{ display: 'flex', alignItems: 'center', gap: 10 }}>
                                  {item.image && (
                                    <img
                                      src={item.image}
                                      alt={item.name}
                                      style={{ width: 36, height: 36, borderRadius: 6, objectFit: 'cover' }}
                                    />
                                  )}
                                  <div>
                                    <div style={{ fontWeight: 600, fontSize: '0.82rem', color: '#FAF9FC' }}>
                                      {item.name}
                                    </div>
                                    <div style={{ fontSize: '0.74rem', color: '#ACA6B8' }}>
                                      {item.selectedSize ? `Size: ${item.selectedSize} • ` : ''}
                                      {item.selectedColor?.name ? `Color: ${item.selectedColor.name} • ` : ''}
                                      Qty: {item.quantity || 1}
                                    </div>
                                  </div>
                                </div>
                                <div style={{ fontWeight: 700, fontSize: '0.84rem', color: '#FAF9FC' }}>
                                  ₹{item.price * (item.quantity || 1)}
                                </div>
                              </div>
                            ))}
                          </div>
                        </div>
                      )}
                    </div>
                  );
                })}
              </div>
            )}
              </>
            ) : (
              <div style={{ display: 'flex', flexDirection: 'column', gap: 22 }}>
                {loadingBagWishlist ? (
                  <div style={{ textAlign: 'center', padding: 36, color: '#ACA6B8' }}>
                    <RefreshCw size={20} className="animate-spin" style={{ margin: '0 auto 8px', display: 'block' }} />
                    Loading customer cart & wishlist...
                  </div>
                ) : (
                  <>
                    {/* Saved Cart Items Section */}
                    <div>
                      <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', marginBottom: 12 }}>
                        <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
                          <ShoppingBag size={16} style={{ color: '#C4B5FD' }} />
                          <h3 style={{ fontSize: '0.92rem', fontWeight: 700, color: '#FAF9FC', margin: 0, textTransform: 'uppercase', letterSpacing: '0.06em' }}>
                            Shopping Cart ({customerBag.length})
                          </h3>
                        </div>
                        {customerBagTotal > 0 && (
                          <span style={{ fontSize: '0.84rem', fontWeight: 800, color: '#10B981', fontFamily: 'Outfit, sans-serif' }}>
                            Total: ₹{customerBagTotal.toLocaleString('en-IN')}
                          </span>
                        )}
                      </div>

                      {customerBag.length === 0 ? (
                        <div style={{ textAlign: 'center', padding: 24, color: '#ACA6B8', background: 'rgba(255, 255, 255, 0.02)', borderRadius: 12, border: '1px solid rgba(255, 255, 255, 0.06)', fontSize: '0.84rem' }}>
                          No items currently in this customer&apos;s cart.
                        </div>
                      ) : (
                        <div style={{ display: 'flex', flexDirection: 'column', gap: 10 }}>
                          {customerBag.map((item, idx) => (
                            <div
                              key={item._id || `${item.productId}-${idx}`}
                              style={{
                                display: 'flex',
                                alignItems: 'center',
                                justifyContent: 'space-between',
                                gap: 12,
                                padding: '12px 14px',
                                borderRadius: 12,
                                background: 'rgba(255, 255, 255, 0.03)',
                                border: '1px solid rgba(255, 255, 255, 0.08)',
                              }}
                            >
                              <div style={{ display: 'flex', alignItems: 'center', gap: 12, minWidth: 0 }}>
                                {item.image ? (
                                  <img
                                    src={resolveMediaSrc(item.image)}
                                    alt={item.name}
                                    style={{ width: 46, height: 46, borderRadius: 8, objectFit: 'cover', flexShrink: 0, border: '1px solid rgba(255,255,255,0.1)' }}
                                  />
                                ) : (
                                  <div style={{ width: 46, height: 46, borderRadius: 8, background: 'rgba(255,255,255,0.06)', display: 'flex', alignItems: 'center', justifyContent: 'center', flexShrink: 0 }}>
                                    <ShoppingBag size={18} style={{ color: '#ACA6B8' }} />
                                  </div>
                                )}
                                <div style={{ minWidth: 0 }}>
                                  <div style={{ fontWeight: 700, fontSize: '0.88rem', color: '#FAF9FC', overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>
                                    {item.name}
                                  </div>
                                  <div style={{ fontSize: '0.75rem', color: '#ACA6B8', marginTop: 2 }}>
                                    {[
                                      item.colorName ? `Color: ${item.colorName}` : null,
                                      item.size ? `Size: ${item.size}` : null,
                                      item.pieceCount ? `${item.pieceCount} pcs` : null,
                                      `Qty: ${item.quantity}`,
                                    ].filter(Boolean).join(' • ')}
                                  </div>
                                  {!item.inStock && (
                                    <span style={{ display: 'inline-block', marginTop: 4, fontSize: '0.68rem', fontWeight: 700, color: '#EF4444', background: 'rgba(239,68,68,0.14)', padding: '1px 7px', borderRadius: 999 }}>
                                      Out of Stock
                                    </span>
                                  )}
                                </div>
                              </div>
                              <div style={{ textAlign: 'right', flexShrink: 0 }}>
                                <div style={{ fontWeight: 800, fontSize: '0.92rem', color: '#FAF9FC', fontFamily: 'Outfit, sans-serif' }}>
                                  ₹{Number(item.lineTotal || 0).toLocaleString('en-IN')}
                                </div>
                                {item.quantity > 1 && (
                                  <div style={{ fontSize: '0.72rem', color: '#ACA6B8' }}>
                                    ₹{Number(item.price || 0).toLocaleString('en-IN')} each
                                  </div>
                                )}
                              </div>
                            </div>
                          ))}
                        </div>
                      )}
                    </div>

                    {/* Saved Wishlist Items Section */}
                    <div>
                      <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', marginBottom: 12 }}>
                        <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
                          <Heart size={16} style={{ color: '#F472B6' }} />
                          <h3 style={{ fontSize: '0.92rem', fontWeight: 700, color: '#FAF9FC', margin: 0, textTransform: 'uppercase', letterSpacing: '0.06em' }}>
                            Wishlist ({customerWishlist.length})
                          </h3>
                        </div>
                      </div>

                      {customerWishlist.length === 0 ? (
                        <div style={{ textAlign: 'center', padding: 24, color: '#ACA6B8', background: 'rgba(255, 255, 255, 0.02)', borderRadius: 12, border: '1px solid rgba(255, 255, 255, 0.06)', fontSize: '0.84rem' }}>
                          No items currently saved in this customer&apos;s wishlist.
                        </div>
                      ) : (
                        <div style={{ display: 'flex', flexDirection: 'column', gap: 10 }}>
                          {customerWishlist.map((item) => (
                            <div
                              key={item.productId}
                              style={{
                                display: 'flex',
                                alignItems: 'center',
                                justifyContent: 'space-between',
                                gap: 12,
                                padding: '12px 14px',
                                borderRadius: 12,
                                background: 'rgba(255, 255, 255, 0.03)',
                                border: '1px solid rgba(255, 255, 255, 0.08)',
                              }}
                            >
                              <div style={{ display: 'flex', alignItems: 'center', gap: 12, minWidth: 0 }}>
                                {item.image ? (
                                  <img
                                    src={resolveMediaSrc(item.image)}
                                    alt={item.name}
                                    style={{ width: 46, height: 46, borderRadius: 8, objectFit: 'cover', flexShrink: 0, border: '1px solid rgba(255,255,255,0.1)' }}
                                  />
                                ) : (
                                  <div style={{ width: 46, height: 46, borderRadius: 8, background: 'rgba(255,255,255,0.06)', display: 'flex', alignItems: 'center', justifyContent: 'center', flexShrink: 0 }}>
                                    <Heart size={18} style={{ color: '#F472B6' }} />
                                  </div>
                                )}
                                <div style={{ minWidth: 0 }}>
                                  <div style={{ fontWeight: 700, fontSize: '0.88rem', color: '#FAF9FC', overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>
                                    {item.name}
                                  </div>
                                  <div style={{ fontSize: '0.75rem', color: '#ACA6B8', marginTop: 2 }}>
                                    {item.category || 'Jewellery'}
                                  </div>
                                  <span
                                    style={{
                                      display: 'inline-block',
                                      marginTop: 4,
                                      fontSize: '0.68rem',
                                      fontWeight: 700,
                                      color: item.inStock ? '#10B981' : '#EF4444',
                                      background: item.inStock ? 'rgba(16,185,129,0.14)' : 'rgba(239,68,68,0.14)',
                                      padding: '1px 7px',
                                      borderRadius: 999,
                                    }}
                                  >
                                    {item.inStock ? 'In Stock' : 'Out of Stock'}
                                  </span>
                                </div>
                              </div>
                              <div style={{ textAlign: 'right', flexShrink: 0 }}>
                                <div style={{ fontWeight: 800, fontSize: '0.92rem', color: '#FAF9FC', fontFamily: 'Outfit, sans-serif' }}>
                                  ₹{Number(item.price || 0).toLocaleString('en-IN')}
                                </div>
                                {item.originalPrice && item.originalPrice > item.price && (
                                  <div style={{ fontSize: '0.72rem', color: '#ACA6B8', textDecoration: 'line-through' }}>
                                    ₹{Number(item.originalPrice).toLocaleString('en-IN')}
                                  </div>
                                )}
                              </div>
                            </div>
                          ))}
                        </div>
                      )}
                    </div>
                  </>
                )}
              </div>
            )}
          </div>
        </div>
      )}

      {/* Custom WhatsApp Offer Modal */}
      {offerModalOpen && (
        <div
          style={{
            position: 'fixed',
            inset: 0,
            zIndex: 99999,
            background: 'rgba(0, 0, 0, 0.78)',
            backdropFilter: 'blur(8px)',
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'center',
            padding: 20,
          }}
          onClick={() => !sendingOffer && setOfferModalOpen(false)}
        >
          <div
            style={{
              width: '100%',
              maxWidth: 580,
              maxHeight: '90vh',
              background: '#151420',
              border: '1px solid rgba(201, 168, 76, 0.35)',
              borderRadius: 20,
              boxShadow: '0 24px 60px rgba(0, 0, 0, 0.85)',
              overflowY: 'auto',
              display: 'flex',
              flexDirection: 'column',
            }}
            onClick={(e) => e.stopPropagation()}
          >
            {/* Modal Header */}
            <div
              style={{
                display: 'flex',
                alignItems: 'center',
                justifyContent: 'space-between',
                padding: '20px 24px',
                borderBottom: '1px solid rgba(255, 255, 255, 0.08)',
                background: 'linear-gradient(135deg, rgba(201, 168, 76, 0.1), rgba(236, 22, 140, 0.08))',
              }}
            >
              <div style={{ display: 'flex', alignItems: 'center', gap: 10 }}>
                <div
                  style={{
                    width: 38,
                    height: 38,
                    borderRadius: 10,
                    background: 'linear-gradient(135deg, #EC168C, #8A2BE2)',
                    display: 'flex',
                    alignItems: 'center',
                    justifyContent: 'center',
                    color: '#fff',
                  }}
                >
                  <Sparkles size={20} />
                </div>
                <div>
                  <h3 style={{ margin: 0, fontSize: '1.15rem', fontWeight: 800, color: '#FAF9FC' }}>
                    Send Custom WhatsApp Offer
                  </h3>
                  <div style={{ fontSize: '0.76rem', color: '#ACA6B8', marginTop: 2 }}>
                    Direct personalized WhatsApp broadcast to customer
                  </div>
                </div>
              </div>
              <button
                type="button"
                onClick={() => setOfferModalOpen(false)}
                style={{
                  width: 32,
                  height: 32,
                  borderRadius: '50%',
                  background: 'rgba(255, 255, 255, 0.08)',
                  border: 'none',
                  color: '#ACA6B8',
                  cursor: 'pointer',
                  display: 'flex',
                  alignItems: 'center',
                  justifyContent: 'center',
                }}
              >
                <X size={16} />
              </button>
            </div>

            {/* Modal Body */}
            <div style={{ padding: '22px 24px', display: 'flex', flexDirection: 'column', gap: 18 }}>
              {/* Recipient Selection */}
              <div>
                <label style={{ display: 'block', fontSize: '0.78rem', fontWeight: 700, color: 'var(--accent-gold, #C9A84C)', textTransform: 'uppercase', letterSpacing: '0.06em', marginBottom: 8 }}>
                  1. Target Customer
                </label>
                <div style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
                  <select
                    className="admin-input"
                    value={targetPhone}
                    onChange={(e) => {
                      const sel = customers.find((c) => c.phone === e.target.value);
                      if (sel) {
                        setTargetPhone(sel.phone);
                        setTargetName(sel.name);
                      } else {
                        setTargetPhone(e.target.value);
                      }
                    }}
                    style={{ height: 40, fontSize: '0.84rem' }}
                  >
                    <option value="">-- Choose from registered/ordering customers --</option>
                    {customers.map((c) => (
                      <option key={c.phone} value={c.phone}>
                        {c.name} (+91 {c.phone}) • {c.totalOrders} {c.totalOrders === 1 ? 'order' : 'orders'} {c.city ? `(${c.city})` : ''}
                      </option>
                    ))}
                  </select>

                  <div style={{ display: 'grid', gridTemplateColumns: '1.2fr 1fr', gap: 10 }}>
                    <div>
                      <div style={{ fontSize: '0.72rem', color: '#ACA6B8', marginBottom: 4 }}>Phone (10 digits)</div>
                      <div style={{ position: 'relative' }}>
                        <span style={{ position: 'absolute', left: 12, top: '50%', transform: 'translateY(-50%)', fontSize: '0.82rem', color: '#ACA6B8', fontWeight: 600 }}>
                          +91
                        </span>
                        <input
                          type="text"
                          maxLength={10}
                          value={targetPhone}
                          onChange={(e) => setTargetPhone(e.target.value.replace(/\D/g, '').slice(0, 10))}
                          placeholder="9876543210"
                          className="admin-input"
                          style={{ paddingLeft: 42, height: 38, fontSize: '0.84rem', width: '100%', boxSizing: 'border-box' }}
                        />
                      </div>
                    </div>
                    <div>
                      <div style={{ fontSize: '0.72rem', color: '#ACA6B8', marginBottom: 4 }}>Customer Name</div>
                      <input
                        type="text"
                        value={targetName}
                        onChange={(e) => setTargetName(e.target.value)}
                        placeholder="e.g. Priya Sharma"
                        className="admin-input"
                        style={{ height: 38, fontSize: '0.84rem', width: '100%', boxSizing: 'border-box' }}
                      />
                    </div>
                  </div>
                </div>
              </div>

              {/* Template Buttons */}
              <div>
                <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', marginBottom: 8 }}>
                  <label style={{ fontSize: '0.78rem', fontWeight: 700, color: 'var(--accent-gold, #C9A84C)', textTransform: 'uppercase', letterSpacing: '0.06em' }}>
                    2. Quick Offer Templates
                  </label>
                  <span style={{ fontSize: '0.72rem', color: '#ACA6B8' }}>Click to apply</span>
                </div>
                <div style={{ display: 'grid', gridTemplateColumns: 'repeat(2, 1fr)', gap: 8 }}>
                  {OFFER_TEMPLATES.map((tmpl, idx) => (
                    <button
                      key={idx}
                      type="button"
                      onClick={() => setOfferMessageText(tmpl.text)}
                      style={{
                        padding: '8px 12px',
                        borderRadius: 8,
                        background: 'rgba(255, 255, 255, 0.04)',
                        border: '1px solid rgba(255, 255, 255, 0.1)',
                        color: '#FAF9FC',
                        fontSize: '0.76rem',
                        fontWeight: 600,
                        textAlign: 'left',
                        cursor: 'pointer',
                        transition: 'all 0.15s ease',
                      }}
                      onMouseEnter={(e) => {
                        e.currentTarget.style.background = 'rgba(236, 22, 140, 0.15)';
                        e.currentTarget.style.borderColor = 'rgba(236, 22, 140, 0.35)';
                      }}
                      onMouseLeave={(e) => {
                        e.currentTarget.style.background = 'rgba(255, 255, 255, 0.04)';
                        e.currentTarget.style.borderColor = 'rgba(255, 255, 255, 0.1)';
                      }}
                    >
                      <div style={{ color: '#F472B6', fontWeight: 700, marginBottom: 2 }}>{tmpl.title}</div>
                      <div style={{ fontSize: '0.7rem', color: '#ACA6B8', whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis' }}>
                        {tmpl.text}
                      </div>
                    </button>
                  ))}
                </div>
              </div>

              {/* Offer Message Textarea */}
              <div>
                <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', marginBottom: 8 }}>
                  <label style={{ fontSize: '0.78rem', fontWeight: 700, color: 'var(--accent-gold, #C9A84C)', textTransform: 'uppercase', letterSpacing: '0.06em' }}>
                    3. Offer Message Text
                  </label>
                  <span style={{ fontSize: '0.72rem', color: '#ACA6B8' }}>
                    {offerMessageText.length} characters
                  </span>
                </div>
                <textarea
                  rows={4}
                  value={offerMessageText}
                  onChange={(e) => setOfferMessageText(e.target.value)}
                  placeholder="Type your exclusive customer offer or discount message..."
                  className="admin-input"
                  style={{ width: '100%', boxSizing: 'border-box', resize: 'vertical', fontSize: '0.84rem', lineHeight: '1.45', padding: '10px 12px' }}
                />
              </div>

              {/* WhatsApp Live Preview Bubble */}
              <div>
                <label style={{ display: 'block', fontSize: '0.78rem', fontWeight: 700, color: 'var(--accent-gold, #C9A84C)', textTransform: 'uppercase', letterSpacing: '0.06em', marginBottom: 8 }}>
                  4. WhatsApp Live Preview
                </label>
                <div
                  style={{
                    background: '#0B141A',
                    border: '1px solid rgba(37, 211, 102, 0.3)',
                    borderRadius: 14,
                    padding: '14px 16px',
                    position: 'relative',
                  }}
                >
                  <div
                    style={{
                      background: '#005C4B',
                      color: '#E9EDEF',
                      borderRadius: '12px 12px 12px 2px',
                      padding: '12px 14px',
                      fontSize: '0.8rem',
                      lineHeight: '1.5',
                      whiteSpace: 'pre-wrap',
                      maxWidth: '92%',
                      boxShadow: '0 2px 6px rgba(0,0,0,0.3)',
                    }}
                  >
                    <div style={{ fontWeight: 700, color: '#FFD700', marginBottom: 6 }}>
                      ✨ PrettyGlitz Special Offer ✨
                    </div>
                    {targetName ? <div>Dear <strong>{targetName}</strong>,<br /><br /></div> : null}
                    <div>{offerMessageText || 'Your customized offer text will appear here...'}</div>
                    <div style={{ marginTop: 10, fontSize: '0.72rem', color: '#A0D8D0', borderTop: '1px solid rgba(255,255,255,0.15)', paddingTop: 6 }}>
                      For support, contact: +91 70107 37706
                    </div>
                  </div>
                </div>
              </div>

              {/* Success Result Link if sent */}
              {lastSentResult && (
                <div
                  style={{
                    padding: '12px 16px',
                    borderRadius: 10,
                    background: 'rgba(37, 211, 102, 0.15)',
                    border: '1px solid rgba(37, 211, 102, 0.4)',
                    display: 'flex',
                    alignItems: 'center',
                    justifyContent: 'space-between',
                    gap: 12,
                  }}
                >
                  <div style={{ display: 'flex', alignItems: 'center', gap: 8, color: '#25D366', fontSize: '0.82rem', fontWeight: 600 }}>
                    <CheckCircle2 size={16} />
                    <span>Offer sent successfully to +91 {lastSentResult.phone}!</span>
                  </div>
                  {lastSentResult.waLink && (
                    <a
                      href={lastSentResult.waLink}
                      target="_blank"
                      rel="noopener noreferrer"
                      style={{
                        padding: '6px 12px',
                        borderRadius: 6,
                        background: '#25D366',
                        color: '#FFFFFF',
                        fontSize: '0.74rem',
                        fontWeight: 700,
                        textDecoration: 'none',
                        display: 'inline-flex',
                        alignItems: 'center',
                        gap: 4,
                      }}
                    >
                      <span>Open in WhatsApp</span>
                      <ExternalLink size={12} />
                    </a>
                  )}
                </div>
              )}
            </div>

            {/* Modal Footer */}
            <div
              style={{
                display: 'flex',
                alignItems: 'center',
                justifyContent: 'flex-end',
                gap: 12,
                padding: '16px 24px',
                borderTop: '1px solid rgba(255, 255, 255, 0.08)',
                background: 'rgba(255, 255, 255, 0.02)',
              }}
            >
              <button
                type="button"
                onClick={() => setOfferModalOpen(false)}
                style={{
                  padding: '9px 18px',
                  borderRadius: 10,
                  background: 'rgba(255, 255, 255, 0.06)',
                  border: '1px solid rgba(255, 255, 255, 0.12)',
                  color: '#FAF9FC',
                  fontSize: '0.84rem',
                  fontWeight: 600,
                  cursor: 'pointer',
                }}
              >
                Close
              </button>

              <button
                type="button"
                disabled={sendingOffer}
                onClick={() => {
                  const cleanPhone = String(targetPhone).replace(/\D/g, '').slice(-10);
                  if (!/^[6-9]\d{9}$/.test(cleanPhone)) {
                    toast.error('Please enter a valid 10-digit Indian phone number.');
                    return;
                  }
                  if (!offerMessageText.trim() || offerMessageText.trim().length < 5) {
                    toast.error('Offer message must be at least 5 characters long.');
                    return;
                  }
                  setShowOfferConfirm(true);
                }}
                style={{
                  display: 'inline-flex',
                  alignItems: 'center',
                  gap: 8,
                  padding: '9px 20px',
                  borderRadius: 10,
                  background: 'linear-gradient(135deg, #25D366, #128C7E)',
                  border: 'none',
                  color: '#FFFFFF',
                  fontSize: '0.86rem',
                  fontWeight: 700,
                  cursor: sendingOffer ? 'not-allowed' : 'pointer',
                  opacity: sendingOffer ? 0.6 : 1,
                  boxShadow: '0 4px 16px rgba(37, 211, 102, 0.35)',
                }}
              >
                <Send size={15} />
                <span>{sendingOffer ? 'Sending...' : 'Review & Send Offer'}</span>
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Confirmation Modal before Dispatching Offer */}
      <ConfirmModal
        isOpen={showOfferConfirm}
        onClose={() => setShowOfferConfirm(false)}
        onConfirm={handleSendOffer}
        title="Confirm WhatsApp Offer Dispatch"
        message={`Are you sure you want to dispatch this custom WhatsApp offer to ${targetName ? targetName : 'the customer'} (+91 ${targetPhone})? This will send a real-time message with support contact info included.`}
        confirmText={sendingOffer ? 'Sending...' : 'Dispatch Offer'}
        type="info"
        loading={sendingOffer}
      />
    </PageWrapper>
  );
};

export default Customers;
