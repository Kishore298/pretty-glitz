import React from 'react';
import { motion, AnimatePresence } from 'framer-motion';
import { ChevronDown, Calendar } from 'lucide-react';
import { useTheme } from '../context/ThemeContext';

const MiniHeaderTruckIcon = () => (
  <svg width="20" height="16" viewBox="0 0 28 22" fill="none" aria-hidden="true" style={{ flexShrink: 0 }}>
    <rect x="2" y="4" width="15" height="12" rx="2" fill="#E11D74" />
    <path d="M17 8H22.5L26 12V16H17V8Z" fill="#BE185D" />
    <rect x="19" y="9.5" width="4" height="3" rx="0.6" fill="#FCE7F3" />
    <rect x="6" y="7" width="6" height="5" rx="0.8" fill="#F6C885" />
    <circle cx="8" cy="17" r="2.3" fill="#1F2937" stroke="#FFFFFF" strokeWidth="1" />
    <circle cx="21.5" cy="17" r="2.3" fill="#1F2937" stroke="#FFFFFF" strokeWidth="1" />
  </svg>
);

const SafePackagingIcon = () => (
  <svg width="58" height="50" viewBox="0 0 64 56" fill="none" aria-hidden="true">
    {/* Sparkles */}
    <path d="M23 5L24.3 8.2L27.5 9.5L24.3 10.8L23 14L21.7 10.8L18.5 9.5L21.7 8.2L23 5Z" fill="#FBBF24" />
    <path d="M38 3L39.6 7L43.5 8.5L39.6 10L38 14L36.4 10L32.5 8.5L36.4 7L38 3Z" fill="#F59E0B" />
    <path d="M46 11L46.9 13.1L49 14L46.9 14.9L46 17L45.1 14.9L43 14L45.1 13.1L46 11Z" fill="#FBBF24" />
    {/* Open Flaps */}
    <path d="M17 24L10 17L28 14L32 21L17 24Z" fill="#F6D59D" stroke="#78350F" strokeWidth="1.4" strokeLinejoin="round" />
    <path d="M47 24L54 17L36 14L32 21L47 24Z" fill="#F6D59D" stroke="#78350F" strokeWidth="1.4" strokeLinejoin="round" />
    <path d="M17 24L32 20L47 24L32 29L17 24Z" fill="#B45309" stroke="#78350F" strokeWidth="1.3" strokeLinejoin="round" />
    {/* Left & Right Box Body */}
    <path d="M17 24L32 29V50L17 44V24Z" fill="#F2B863" stroke="#78350F" strokeWidth="1.5" strokeLinejoin="round" />
    <path d="M47 24L32 29V50L47 44V24Z" fill="#E39B43" stroke="#78350F" strokeWidth="1.5" strokeLinejoin="round" />
    {/* Front Flaps */}
    <path d="M17 24L11 30L26 35L32 29L17 24Z" fill="#FBE4B9" stroke="#78350F" strokeWidth="1.4" strokeLinejoin="round" />
    <path d="M47 24L53 30L38 35L32 29L47 24Z" fill="#F7D394" stroke="#78350F" strokeWidth="1.4" strokeLinejoin="round" />
    {/* Heart Safety Badge */}
    <circle cx="32" cy="40" r="8" fill="#FFFDF9" stroke="#F6D59D" strokeWidth="1" />
    <path
      d="M32 44.3C32 44.3 27.3 41.2 27.3 38.2C27.3 36.8 28.4 35.8 29.7 35.8C30.6 35.8 31.5 36.3 32 37.1C32.5 36.3 33.4 35.8 34.3 35.8C35.6 35.8 36.7 36.8 36.7 38.2C36.7 41.2 32 44.3 32 44.3Z"
      fill="#C4386C"
    />
  </svg>
);

const FasterDispatchIcon = () => (
  <svg width="58" height="50" viewBox="0 0 64 56" fill="none" aria-hidden="true">
    {/* Speed Streaks */}
    <line x1="6" y1="20" x2="18" y2="20" stroke="#F59E0B" strokeWidth="2.5" strokeLinecap="round" />
    <line x1="9" y1="27" x2="17" y2="27" stroke="#FBBF24" strokeWidth="2.5" strokeLinecap="round" />
    <line x1="5" y1="34" x2="18" y2="34" stroke="#F59E0B" strokeWidth="2.5" strokeLinecap="round" />
    {/* Top Stopwatch Button */}
    <rect x="31" y="7" width="10" height="4" rx="1.8" fill="#9D174D" />
    <rect x="34.5" y="10.5" width="3" height="3.5" fill="#9D174D" />
    {/* Diagonal Spark / Bolt Accent */}
    <path d="M47.5 13L50.5 16L48 18.5" stroke="#F59E0B" strokeWidth="2.3" strokeLinecap="round" strokeLinejoin="round" />
    {/* Outer Express Clock Circle */}
    <circle cx="36" cy="30" r="16.5" fill="#EC4899" stroke="#9D174D" strokeWidth="1.6" />
    <circle cx="36" cy="30" r="12.5" fill="#FFFDF9" />
    {/* Clock Hands & Gold Express Lightning */}
    <path d="M36 22.5V30.5L41.5 33.5" stroke="#9D174D" strokeWidth="2.4" strokeLinecap="round" strokeLinejoin="round" />
    <circle cx="36" cy="30.5" r="2" fill="#C4386C" />
    {/* Small Express Parcel Tag */}
    <rect x="44" y="34" width="14" height="12" rx="2.5" fill="#F2B863" stroke="#78350F" strokeWidth="1.4" />
    <path d="M48.5 34V38.5H53.5V34" fill="#FDE68A" stroke="#78350F" strokeWidth="1.1" />
  </svg>
);

const AllIndiaDeliveryIcon = () => (
  <svg width="64" height="50" viewBox="0 0 72 54" fill="none" aria-hidden="true">
    {/* Speed Lines */}
    <line x1="6" y1="17" x2="18" y2="17" stroke="#EC4899" strokeWidth="2.3" strokeLinecap="round" />
    <line x1="4" y1="23" x2="15" y2="23" stroke="#F59E0B" strokeWidth="2.5" strokeLinecap="round" />
    <line x1="7" y1="29" x2="17" y2="29" stroke="#EC4899" strokeWidth="2.3" strokeLinecap="round" />
    <line x1="11" y1="35" x2="18" y2="35" stroke="#FBBF24" strokeWidth="2.2" strokeLinecap="round" />
    {/* Truck Cargo Box */}
    <rect x="19" y="13" width="27" height="24" rx="3" fill="#EC4899" stroke="#831843" strokeWidth="1.6" />
    {/* Parcel Inside Cargo Window */}
    <rect x="26" y="18" width="12" height="11" rx="1.6" fill="#F6D59D" stroke="#78350F" strokeWidth="1.2" />
    <path d="M30.5 18V22.5H33.5V18" fill="#FDE68A" stroke="#78350F" strokeWidth="1" />
    {/* Truck Cabin */}
    <path
      d="M46 19H56.5C58.1 19 59.6 19.9 60.4 21.3L63.4 26.5C63.8 27.2 64 28 64 28.8V37H46V19Z"
      fill="#F472B6"
      stroke="#831843"
      strokeWidth="1.6"
      strokeLinejoin="round"
    />
    <path d="M49.5 22H56L59.5 27.5H49.5V22Z" fill="#FFFDF9" stroke="#831843" strokeWidth="1.2" strokeLinejoin="round" />
    {/* Bottom Chassis & Wheels */}
    <line x1="17" y1="37" x2="65" y2="37" stroke="#831843" strokeWidth="2" strokeLinecap="round" />
    <circle cx="28" cy="39.5" r="5" fill="#FFFFFF" stroke="#831843" strokeWidth="2.2" />
    <circle cx="28" cy="39.5" r="2" fill="#831843" />
    <circle cx="55.5" cy="39.5" r="5" fill="#FFFFFF" stroke="#831843" strokeWidth="2.2" />
    <circle cx="55.5" cy="39.5" r="2" fill="#831843" />
  </svg>
);

const FEATURES = [
  {
    key: 'packaging',
    icon: SafePackagingIcon,
    line1: 'Safe & Secure',
    line2: 'Packaging',
  },
  {
    key: 'dispatch',
    icon: FasterDispatchIcon,
    line1: 'Faster',
    line2: 'Dispatch',
  },
  {
    key: 'delivery',
    icon: AllIndiaDeliveryIcon,
    line1: 'All-India',
    line2: 'Delivery',
  },
];

const ShippingReturnsAccordion = ({ isOpen, onToggle }) => {
  const { isDark } = useTheme();

  const accordionSurface = isDark ? 'rgba(255, 255, 255, 0.03)' : '#FAF5F0';

  return (
    <div
      style={{
        border: '1px solid var(--border)',
        borderRadius: 14,
        overflow: 'hidden',
        background: accordionSurface,
      }}
    >
      <button
        type="button"
        className="product-accordion-btn"
        onClick={onToggle}
        aria-expanded={isOpen}
        style={{
          width: '100%',
          padding: '15px 18px',
          background: accordionSurface,
          border: 'none',
          cursor: 'pointer',
          display: 'flex',
          alignItems: 'center',
          justifyContent: 'space-between',
          color: 'var(--text)',
          fontWeight: 700,
          fontSize: '0.96rem',
        }}
      >
        <span style={{ display: 'inline-flex', alignItems: 'center', gap: 9 }}>
          <MiniHeaderTruckIcon />
          <span>Shipping &amp; Returns</span>
        </span>
        <motion.div
          animate={{ rotate: isOpen ? 180 : 0 }}
          transition={{ duration: 0.2 }}
          style={{ display: 'flex', alignItems: 'center', color: 'var(--text)' }}
        >
          <ChevronDown size={18} />
        </motion.div>
      </button>

      <AnimatePresence initial={false}>
        {isOpen && (
          <motion.div
            key="shipping-returns-content"
            initial={{ height: 0, opacity: 0 }}
            animate={{ height: 'auto', opacity: 1 }}
            exit={{ height: 0, opacity: 0 }}
            transition={{ duration: 0.25, ease: 'easeInOut' }}
            style={{ overflow: 'hidden' }}
          >
            <div
              style={{
                padding: '18px 14px 16px',
                borderTop: '1px solid var(--border)',
              }}
            >
              {/* 3 Highlight Pillars: Safe & Secure Packaging | Faster Dispatch | All-India Delivery */}
              <div
                style={{
                  display: 'grid',
                  gridTemplateColumns: 'repeat(3, minmax(0, 1fr))',
                  alignItems: 'start',
                }}
              >
                {FEATURES.map((feat, idx) => {
                  const IconComp = feat.icon;
                  return (
                    <div
                      key={feat.key}
                      style={{
                        display: 'flex',
                        flexDirection: 'column',
                        alignItems: 'center',
                        justifyContent: 'center',
                        textAlign: 'center',
                        padding: '2px 6px',
                        borderRight: idx < FEATURES.length - 1 ? '1px solid var(--border)' : 'none',
                      }}
                    >
                      <div style={{ marginBottom: 6, height: 50, display: 'flex', alignItems: 'center', justifyContent: 'center' }}>
                        <IconComp />
                      </div>
                      <span
                        style={{
                          fontSize: '0.79rem',
                          fontWeight: 700,
                          lineHeight: 1.28,
                          color: 'var(--text)',
                        }}
                      >
                        {feat.line1}
                        <br />
                        {feat.line2}
                      </span>
                    </div>
                  );
                })}
              </div>

              {/* Dispatch Timeline Note Pill */}
              <div
                style={{
                  marginTop: 16,
                  padding: '9px 14px',
                  borderRadius: 999,
                  background: isDark ? 'rgba(196, 56, 108, 0.14)' : '#FDF0F4',
                  border: '1px solid rgba(196, 56, 108, 0.18)',
                  display: 'flex',
                  alignItems: 'center',
                  justifyContent: 'center',
                  gap: 8,
                  color: isDark ? '#F472B6' : '#C4386C',
                  fontSize: '0.83rem',
                  fontWeight: 700,
                  textAlign: 'center',
                }}
              >
                <Calendar size={15} strokeWidth={2.2} style={{ flexShrink: 0 }} />
                <span>Dispatch within 1–2 Business Days</span>
              </div>
            </div>
          </motion.div>
        )}
      </AnimatePresence>
    </div>
  );
};

export default React.memo(ShippingReturnsAccordion);
