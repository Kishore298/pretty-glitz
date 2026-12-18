import React, { useContext } from 'react';
import { NavLink, useLocation } from 'react-router-dom';
import { AuthContext } from '../context/AuthContext';
import { getStorefrontUrl } from '../config/constants';
import {
  LayoutDashboard,
  BarChart3,
  Gem,
  Layers,
  LogOut,
  Tag,
  MessageSquareQuote,
  ExternalLink,
  ShieldCheck,
  ShoppingBag,
  Image,
  Boxes,
  BellRing,
  Users,
  Activity,
  Send,
  Truck
} from 'lucide-react';

const navGroups = [
  {
    label: 'Overview & Insights',
    items: [
      { to: '/dashboard', label: 'Dashboard', Icon: LayoutDashboard },
      { to: '/orders', label: 'Orders & Requests', Icon: ShoppingBag },
      { to: '/customers', label: 'Customers & LTV', Icon: Users },
      { to: '/traffic', label: 'Page & Visit Traffic', Icon: Activity },
      { to: '/analytics', label: 'Product Analytics', Icon: BarChart3 },
    ]
  },
  {
    label: 'Catalog & Inventory',
    items: [
      { to: '/categories', label: 'Categories', Icon: Layers },
      { to: '/subcategories', label: 'Collection Subcategories', Icon: Layers },
      { to: '/products', label: 'Products & Sequencing', Icon: Gem },
      { to: '/inventory', label: 'Inventory Hub', Icon: Boxes },
    ]
  },
  {
    label: 'Marketing & Storefront',
    items: [
      { to: '/campaigns', label: 'Campaign Manager', Icon: Send },
      { to: '/push-notifications', label: 'Push Notifications', Icon: BellRing },
      { to: '/banners', label: 'Hero Banners', Icon: Image },
      { to: '/offers', label: 'Special Offers', Icon: Tag },
      { to: '/testimonials', label: 'Testimonials', Icon: MessageSquareQuote },
      { to: '/shipping-settings', label: 'Shipping Rates', Icon: Truck },
    ]
  }
];

const Sidebar = ({ isOpen, setIsOpen }) => {
  const { logout, admin } = useContext(AuthContext);
  const location = useLocation();

  const username = admin?.username || 'Admin';
  const initial = username.charAt(0).toUpperCase();

  return (
    <aside
      className={`admin-sidebar ${isOpen ? 'open' : ''}`}
      style={{
        width: '284px',
        height: '100vh',
        maxHeight: '100vh',
        background: 'var(--sidebar-bg, #0F0E17)',
        borderRight: '1px solid var(--card-border, rgba(201, 168, 76, 0.12))',
        display: 'flex',
        flexDirection: 'column',
        flexShrink: 0,
        overflow: 'hidden',
        zIndex: isOpen ? 1050 : 50,
      }}
    >
      {/* Brand Header */}
      <div style={{ padding: '22px 18px 16px', flexShrink: 0 }}>
        <div style={{ display: 'flex', alignItems: 'center', gap: 10 }}>
          <img
            src="/pretty-glitz-logo.png"
            alt="PrettyGlitz Logo"
            style={{
              height: 38,
              width: 'auto',
              objectFit: 'contain',
              display: 'block',
              flexShrink: 0,
            }}
          />
          <div style={{ minWidth: 0 }}>
            <div
              style={{
                fontFamily: 'Outfit, sans-serif',
                fontWeight: 800,
                fontSize: '1.45rem',
                letterSpacing: '0.04em',
                background: 'linear-gradient(90deg, #C4386C, #8A2BE2, #C9A84C)',
                WebkitBackgroundClip: 'text',
                WebkitTextFillColor: 'transparent',
                backgroundClip: 'text',
                lineHeight: 1.15,
                whiteSpace: 'nowrap',
                display: 'inline-block',
              }}
            >
              PrettyGlitz
            </div>
            <div
              style={{
                fontSize: '0.68rem',
                color: 'var(--accent-gold, #C9A84C)',
                letterSpacing: '0.08em',
                textTransform: 'uppercase',
                fontWeight: 700,
                marginTop: 3,
                display: 'flex',
                alignItems: 'center',
                gap: 4,
              }}
            >
              <ShieldCheck size={12} /> Management Atelier
            </div>
          </div>
        </div>

        {/* View Storefront Quick Link */}
        <a
          href={getStorefrontUrl()}
          target="_blank"
          rel="noopener noreferrer"
          style={{
            marginTop: 18,
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'space-between',
            padding: '9px 14px',
            background: 'rgba(201, 168, 76, 0.05)',
            border: '1px solid rgba(201, 168, 76, 0.16)',
            borderRadius: 12,
            color: 'var(--text-secondary, #ACA6B8)',
            fontSize: '0.8rem',
            textDecoration: 'none',
            fontWeight: 500,
            transition: 'all 0.2s ease',
          }}
          onMouseEnter={(e) => {
            e.currentTarget.style.background = 'rgba(201, 168, 76, 0.12)';
            e.currentTarget.style.color = '#FFFFFF';
            e.currentTarget.style.borderColor = 'rgba(201, 168, 76, 0.35)';
          }}
          onMouseLeave={(e) => {
            e.currentTarget.style.background = 'rgba(201, 168, 76, 0.05)';
            e.currentTarget.style.color = 'var(--text-secondary, #ACA6B8)';
            e.currentTarget.style.borderColor = 'rgba(201, 168, 76, 0.16)';
          }}
        >
          <span style={{ display: 'flex', alignItems: 'center', gap: 7 }}>
            <ShoppingBag size={14} color="var(--accent-gold)" />
            <span>View Customer Store</span>
          </span>
          <ExternalLink size={13} />
        </a>
      </div>

      {/* Navigation Groups */}
      <nav style={{ flex: 1, minHeight: 0, padding: '10px 14px', overflowY: 'auto' }}>
        {navGroups.map((group) => (
          <div key={group.label} style={{ marginBottom: 20 }}>
            <p
              style={{
                fontSize: '0.67rem',
                fontWeight: 700,
                color: 'var(--text-muted, #6E687A)',
                letterSpacing: '0.1em',
                textTransform: 'uppercase',
                paddingLeft: 12,
                marginBottom: 6,
              }}
            >
              {group.label}
            </p>
            {group.items.map(({ to, label, Icon }) => {
              const isActive =
                location.pathname === to ||
                (to !== '/dashboard' && location.pathname.startsWith(to)) ||
                (to === '/orders' && location.pathname.startsWith('/order/'));
              return (
                <NavLink
                  key={to}
                  to={to}
                  onClick={() => setIsOpen && setIsOpen(false)}
                  className={`sidebar-link ${isActive ? 'active' : ''}`}
                  style={{
                    display: 'flex',
                    alignItems: 'center',
                    gap: 12,
                    padding: '10px 14px',
                    borderRadius: 12,
                    textDecoration: 'none',
                    fontSize: '0.88rem',
                    fontWeight: isActive ? 600 : 500,
                    color: isActive ? '#FAF9FC' : 'var(--text-secondary)',
                    background: isActive
                      ? 'linear-gradient(90deg, rgba(196, 56, 108, 0.18), rgba(138, 43, 226, 0.12))'
                      : 'transparent',
                    borderLeft: isActive ? '3px solid var(--accent-gold)' : '3px solid transparent',
                    borderTop: isActive ? '1px solid rgba(201, 168, 76, 0.2)' : '1px solid transparent',
                    borderRight: isActive ? '1px solid rgba(201, 168, 76, 0.2)' : '1px solid transparent',
                    borderBottom: isActive ? '1px solid rgba(201, 168, 76, 0.2)' : '1px solid transparent',
                    marginBottom: 4,
                    transition: 'all 0.18s ease',
                  }}
                  onMouseEnter={(e) => {
                    if (!isActive) {
                      e.currentTarget.style.background = 'rgba(255, 255, 255, 0.04)';
                      e.currentTarget.style.color = '#FFFFFF';
                    }
                  }}
                  onMouseLeave={(e) => {
                    if (!isActive) {
                      e.currentTarget.style.background = 'transparent';
                      e.currentTarget.style.color = 'var(--text-secondary)';
                    }
                  }}
                >
                  <Icon
                    className="link-icon"
                    size={18}
                    style={{
                      color: isActive ? 'var(--accent-gold)' : 'var(--text-muted)',
                      transition: 'transform 0.15s ease',
                    }}
                  />
                  <span>{label}</span>
                </NavLink>
              );
            })}
          </div>
        ))}
      </nav>

      {/* User Profile & Logout Footer */}
      <div
        style={{
          padding: '16px',
          borderTop: '1px solid var(--card-border, rgba(201, 168, 76, 0.12))',
          background: 'rgba(0, 0, 0, 0.2)',
          flexShrink: 0,
        }}
      >
        <div
          style={{
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'space-between',
            gap: 10,
            padding: '10px 12px',
            background: 'var(--surface-primary, #14131E)',
            border: '1px solid var(--card-border, rgba(201, 168, 76, 0.12))',
            borderRadius: 14,
          }}
        >
          <div style={{ display: 'flex', alignItems: 'center', gap: 10, minWidth: 0 }}>
            <div
              style={{
                width: 34,
                height: 34,
                borderRadius: '50%',
                background: 'linear-gradient(135deg, var(--accent-pink), var(--accent-purple))',
                display: 'flex',
                alignItems: 'center',
                justifyContent: 'center',
                fontWeight: 700,
                fontSize: '0.88rem',
                color: '#FFFFFF',
                flexShrink: 0,
                boxShadow: '0 2px 8px rgba(196, 56, 108, 0.35)',
              }}
            >
              {initial}
            </div>
            <div style={{ minWidth: 0 }}>
              <div
                style={{
                  fontSize: '0.85rem',
                  fontWeight: 600,
                  color: 'var(--text-primary)',
                  whiteSpace: 'nowrap',
                  overflow: 'hidden',
                  textOverflow: 'ellipsis',
                }}
              >
                {username}
              </div>
              <div
                style={{
                  fontSize: '0.68rem',
                  color: 'var(--accent-gold)',
                  fontWeight: 500,
                }}
              >
                Store Administrator
              </div>
            </div>
          </div>

          <button
            onClick={logout}
            title="Log Out"
            style={{
              background: 'transparent',
              border: 'none',
              color: 'var(--text-muted)',
              cursor: 'pointer',
              padding: '6px',
              borderRadius: '8px',
              display: 'flex',
              alignItems: 'center',
              justifyContent: 'center',
              transition: 'all 0.15s ease',
            }}
            onMouseEnter={(e) => {
              e.currentTarget.style.color = '#EF4444';
              e.currentTarget.style.background = 'rgba(239, 68, 68, 0.1)';
            }}
            onMouseLeave={(e) => {
              e.currentTarget.style.color = 'var(--text-muted)';
              e.currentTarget.style.background = 'transparent';
            }}
          >
            <LogOut size={16} />
          </button>
        </div>
      </div>
    </aside>
  );
};

export default Sidebar;
