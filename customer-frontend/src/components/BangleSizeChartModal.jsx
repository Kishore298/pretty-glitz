import React, { useEffect } from 'react';
import { motion, AnimatePresence } from 'framer-motion';
import { X, Ruler, Sparkles } from 'lucide-react';
import { useTheme } from '../context/ThemeContext';

const BANGLE_SIZES = [
  { size: '2.2', cm: '5.4 to 5.6 cm', inches: '2.125" (2-2/16)', circ: '17.0 – 17.6 cm', fit: 'Extra Small' },
  { size: '2.4', cm: '5.7 to 6.0 cm', inches: '2.250" (2-4/16)', circ: '17.9 – 18.8 cm', fit: 'Small' },
  { size: '2.6', cm: '6.1 to 6.3 cm', inches: '2.375" (2-6/16)', circ: '19.2 – 19.8 cm', fit: 'Medium (Most Popular)' },
  { size: '2.8', cm: '6.4 to 6.6 cm', inches: '2.500" (2-8/16)', circ: '20.1 – 20.7 cm', fit: 'Large' },
  { size: '2.10', cm: '6.7 to 6.8 cm', inches: '2.625" (2-10/16)', circ: '21.0 – 21.4 cm', fit: 'Extra Large' },
];

// Set custom reference measurement image URL here when available
const BANGLE_MEASUREMENT_IMAGE_URL = null;

const BangleSizeChartModal = ({
  isOpen,
  onClose,
  measurementImageUrl = BANGLE_MEASUREMENT_IMAGE_URL,
  hideSizeChart = false,
}) => {
  const { isDark } = useTheme();

  // Close on Escape key
  useEffect(() => {
    const handleKeyDown = (e) => {
      if (e.key === 'Escape') onClose();
    };
    if (isOpen) {
      document.addEventListener('keydown', handleKeyDown);
      document.body.style.overflow = 'hidden';
    }
    return () => {
      document.removeEventListener('keydown', handleKeyDown);
      document.body.style.overflow = 'auto';
    };
  }, [isOpen, onClose]);

  return (
    <AnimatePresence>
      {isOpen && (
        <div
          style={{
            position: 'fixed',
            inset: 0,
            zIndex: 9999,
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'center',
            padding: 16,
          }}
        >
          {/* Backdrop blur */}
          <motion.div
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0 }}
            onClick={onClose}
            style={{
              position: 'absolute',
              inset: 0,
              background: 'rgba(10, 8, 14, 0.72)',
              backdropFilter: 'blur(8px)',
              WebkitBackdropFilter: 'blur(8px)',
            }}
          />

          {/* Modal Card */}
          <motion.div
            initial={{ opacity: 0, scale: 0.94, y: 16 }}
            animate={{ opacity: 1, scale: 1, y: 0 }}
            exit={{ opacity: 0, scale: 0.94, y: 16 }}
            transition={{ type: 'spring', damping: 25, stiffness: 320 }}
            style={{
              position: 'relative',
              width: '100%',
              maxWidth: 620,
              maxHeight: '90vh',
              overflowY: 'auto',
              background: isDark ? '#14131F' : '#FFFFFF',
              borderRadius: 22,
              border: `1px solid ${isDark ? 'rgba(201, 168, 76, 0.25)' : 'rgba(196, 56, 108, 0.18)'}`,
              boxShadow: isDark
                ? '0 24px 60px rgba(0, 0, 0, 0.7), 0 0 0 1px rgba(201, 168, 76, 0.15)'
                : '0 24px 60px rgba(196, 56, 108, 0.18)',
              padding: '28px 24px 32px',
              zIndex: 10,
            }}
          >
            {/* Header */}
            <div style={{ display: 'flex', alignItems: 'flex-start', justifyContent: 'space-between', marginBottom: 18 }}>
              <div>
                <div style={{ display: 'inline-flex', alignItems: 'center', gap: 6, color: 'var(--accent, #C4386C)', fontSize: '0.78rem', fontWeight: 700, letterSpacing: '0.08em', textTransform: 'uppercase', marginBottom: 4 }}>
                  <Ruler size={15} />
                  <span>Atelier Fit Guide</span>
                </div>
                <h2
                  style={{
                    fontFamily: '"Cormorant Garamond", Georgia, serif',
                    fontSize: 'clamp(1.5rem, 3vw, 1.85rem)',
                    fontWeight: 700,
                    margin: 0,
                    color: 'var(--text)',
                    lineHeight: 1.2,
                  }}
                >
                  {hideSizeChart ? 'Kids Bangle Measurement Guide' : 'Bangle Size Guide & Sizing Chart'}
                </h2>
                <p style={{ margin: '6px 0 0', fontSize: '0.84rem', color: 'var(--text-secondary)' }}>
                  {hideSizeChart
                    ? 'How to measure your child’s bangle inner diameter or wrist circumference at home.'
                    : 'Accurate dimensions to find your perfect, comfortable bangle fit.'}
                </p>
              </div>

              <button
                type="button"
                onClick={onClose}
                aria-label="Close size chart"
                style={{
                  background: isDark ? 'rgba(255, 255, 255, 0.08)' : 'rgba(26, 17, 24, 0.06)',
                  border: 'none',
                  borderRadius: '50%',
                  width: 36,
                  height: 36,
                  display: 'flex',
                  alignItems: 'center',
                  justifyContent: 'center',
                  color: 'var(--text)',
                  cursor: 'pointer',
                  flexShrink: 0,
                  transition: 'background 0.2s, transform 0.2s',
                }}
                onMouseEnter={(e) => (e.currentTarget.style.transform = 'scale(1.08)')}
                onMouseLeave={(e) => (e.currentTarget.style.transform = 'scale(1)')}
              >
                <X size={18} />
              </button>
            </div>

            {/* Sizing Chart Table (hidden for Kids Collections bangles) */}
            {!hideSizeChart && (
              <div
                style={{
                  overflowX: 'auto',
                  borderRadius: 14,
                  border: `1px solid var(--border)`,
                  marginBottom: 22,
                  background: isDark ? 'rgba(255, 255, 255, 0.02)' : 'rgba(26, 17, 24, 0.015)',
                }}
              >
                <table style={{ width: '100%', borderCollapse: 'collapse', textAlign: 'left', fontSize: '0.82rem' }}>
                  <thead>
                    <tr style={{ background: isDark ? 'rgba(255, 255, 255, 0.05)' : 'rgba(196, 56, 108, 0.06)', borderBottom: '1px solid var(--border)' }}>
                      <th style={{ padding: '12px 14px', fontWeight: 700, color: 'var(--accent, #C4386C)', whiteSpace: 'nowrap' }}>Size</th>
                      <th style={{ padding: '12px 14px', fontWeight: 700, color: 'var(--text)', whiteSpace: 'nowrap' }}>Inner Diameter (cm)</th>
                      <th style={{ padding: '12px 14px', fontWeight: 700, color: 'var(--text)', whiteSpace: 'nowrap' }}>Inner Diameter (in)</th>
                      <th style={{ padding: '12px 14px', fontWeight: 700, color: 'var(--text)', whiteSpace: 'nowrap' }}>Hand Circumference</th>
                      <th style={{ padding: '12px 14px', fontWeight: 700, color: 'var(--text)', whiteSpace: 'nowrap' }}>Recommended Fit</th>
                    </tr>
                  </thead>
                  <tbody>
                    {BANGLE_SIZES.map((row, idx) => (
                      <tr
                        key={row.size}
                        style={{
                          borderBottom: idx < BANGLE_SIZES.length - 1 ? '1px solid var(--border)' : 'none',
                          background: idx % 2 === 1 ? (isDark ? 'rgba(255, 255, 255, 0.015)' : 'rgba(0, 0, 0, 0.015)') : 'transparent',
                        }}
                      >
                        <td style={{ padding: '10px 14px', fontWeight: 800, color: 'var(--accent-gold, #C9A84C)', fontSize: '0.9rem' }}>
                          {row.size}
                        </td>
                        <td style={{ padding: '10px 14px', color: 'var(--text)', fontWeight: 600, whiteSpace: 'nowrap' }}>{row.cm}</td>
                        <td style={{ padding: '10px 14px', color: 'var(--text-secondary)', whiteSpace: 'nowrap' }}>{row.inches}</td>
                        <td style={{ padding: '10px 14px', color: 'var(--text-secondary)', whiteSpace: 'nowrap' }}>{row.circ}</td>
                        <td style={{ padding: '10px 14px', color: 'var(--text-secondary)', whiteSpace: 'nowrap' }}>
                          {row.fit.includes('Popular') ? (
                            <span style={{ color: 'var(--accent, #C4386C)', fontWeight: 700, display: 'inline-flex', alignItems: 'center', gap: 4 }}>
                              <Sparkles size={12} /> {row.fit}
                            </span>
                          ) : (
                            row.fit
                          )}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}

            {/* Visual Measurement Illustration Guide */}
            <div
              style={{
                marginBottom: 18,
                padding: '14px 16px',
                borderRadius: 14,
                border: '1px solid var(--border)',
                background: isDark ? 'rgba(255, 255, 255, 0.025)' : 'rgba(196, 56, 108, 0.03)',
              }}
            >
              <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', marginBottom: 10 }}>
                <span
                  style={{
                    fontSize: '0.76rem',
                    fontWeight: 700,
                    letterSpacing: '0.07em',
                    textTransform: 'uppercase',
                    color: 'var(--accent, #C4386C)',
                  }}
                >
                  Visual Measurement Guide
                </span>
                <span style={{ fontSize: '0.72rem', color: 'var(--text-secondary)' }}>
                  Measure inner edge to inner edge
                </span>
              </div>

              {measurementImageUrl ? (
                <div
                  style={{
                    width: '100%',
                    borderRadius: 10,
                    overflow: 'hidden',
                    background: isDark ? 'rgba(255,255,255,0.03)' : '#FFFFFF',
                    border: '1px solid var(--border)',
                  }}
                >
                  <img
                    src={measurementImageUrl}
                    alt="How to measure your bangle inner diameter and wrist knuckle circumference"
                    style={{
                      width: '100%',
                      maxHeight: 240,
                      objectFit: 'contain',
                      display: 'block',
                      margin: '0 auto',
                    }}
                  />
                </div>
              ) : (
                <div
                  style={{
                    display: 'grid',
                    gridTemplateColumns: 'repeat(auto-fit, minmax(210px, 1fr))',
                    gap: 12,
                  }}
                >
                  {/* Illustration 1: Inner Diameter */}
                  <div
                    style={{
                      borderRadius: 12,
                      padding: '12px 10px 10px',
                      background: isDark ? 'rgba(20, 19, 31, 0.7)' : '#FFFFFF',
                      border: '1px solid var(--border)',
                      display: 'flex',
                      flexDirection: 'column',
                      alignItems: 'center',
                      textAlign: 'center',
                    }}
                  >
                    <svg
                      viewBox="0 0 220 118"
                      role="img"
                      aria-label="Illustration showing inner diameter measured straight across inside edges of a bangle"
                      style={{ width: '100%', maxWidth: 210, height: 'auto', display: 'block', marginBottom: 6 }}
                    >
                      <circle cx="110" cy="54" r="40" fill="none" stroke="#C9A84C" strokeWidth="9" opacity="0.28" />
                      <circle cx="110" cy="54" r="40" fill="none" stroke="#C4386C" strokeWidth="3.5" />
                      <circle cx="110" cy="54" r="35.5" fill="none" stroke={isDark ? 'rgba(255,255,255,0.35)' : 'rgba(26,17,24,0.22)'} strokeWidth="1" strokeDasharray="3 3" />
                      {/* Inner Diameter measurement arrow */}
                      <line x1="76" y1="54" x2="144" y2="54" stroke="#C4386C" strokeWidth="2" />
                      <polygon points="75,54 82,50 82,58" fill="#C4386C" />
                      <polygon points="145,54 138,50 138,58" fill="#C4386C" />
                      {/* Ruler tick bar below */}
                      <line x1="74" y1="68" x2="146" y2="68" stroke={isDark ? '#E4DEE6' : '#4A3D49'} strokeWidth="1.2" opacity="0.7" />
                      <line x1="74" y1="64" x2="74" y2="72" stroke={isDark ? '#E4DEE6' : '#4A3D49'} strokeWidth="1.4" />
                      <line x1="110" y1="65" x2="110" y2="71" stroke={isDark ? '#E4DEE6' : '#4A3D49'} strokeWidth="1.2" />
                      <line x1="146" y1="64" x2="146" y2="72" stroke={isDark ? '#E4DEE6' : '#4A3D49'} strokeWidth="1.4" />
                      <text x="110" y="109" textAnchor="middle" fill={isDark ? '#F5F0F5' : '#1A1118'} fontSize="11" fontWeight="700" fontFamily="Outfit, sans-serif">
                        Inner Diameter (cm / in)
                      </text>
                    </svg>
                    <span style={{ fontSize: '0.73rem', color: 'var(--text-secondary)', lineHeight: 1.4 }}>
                      Place ruler across center; measure inside edge to inside edge.
                    </span>
                  </div>

                  {/* Illustration 2: Hand Circumference */}
                  <div
                    style={{
                      borderRadius: 12,
                      padding: '12px 10px 10px',
                      background: isDark ? 'rgba(20, 19, 31, 0.7)' : '#FFFFFF',
                      border: '1px solid var(--border)',
                      display: 'flex',
                      flexDirection: 'column',
                      alignItems: 'center',
                      textAlign: 'center',
                    }}
                  >
                    <svg
                      viewBox="0 0 220 118"
                      role="img"
                      aria-label="Illustration showing measuring tape wrapped around widest part of folded hand knuckles"
                      style={{ width: '100%', maxWidth: 210, height: 'auto', display: 'block', marginBottom: 6 }}
                    >
                      {/* Stylized cupped hand silhouette */}
                      <path
                        d="M72 86 C68 68, 70 46, 82 32 C90 22, 108 18, 122 25 C135 32, 144 46, 145 64 C146 76, 141 86, 134 92"
                        fill={isDark ? 'rgba(201,168,76,0.12)' : 'rgba(196,56,108,0.08)'}
                        stroke={isDark ? '#D4C8D8' : '#6B5E6F'}
                        strokeWidth="2.2"
                        strokeLinecap="round"
                      />
                      {/* Thumb-to-pinky tucked arc */}
                      <path
                        d="M84 52 C98 44, 118 44, 132 54"
                        fill="none"
                        stroke={isDark ? '#D4C8D8' : '#6B5E6F'}
                        strokeWidth="1.6"
                        strokeDasharray="3 3"
                      />
                      {/* Measuring tape loop around knuckles */}
                      <ellipse cx="109" cy="58" rx="40" ry="12" fill="none" stroke="#C4386C" strokeWidth="3.2" />
                      <polygon points="145,53 151,58 143,62" fill="#C9A84C" />
                      <text x="110" y="109" textAnchor="middle" fill={isDark ? '#F5F0F5' : '#1A1118'} fontSize="11" fontWeight="700" fontFamily="Outfit, sans-serif">
                        Knuckle Circumference (cm)
                      </text>
                    </svg>
                    <span style={{ fontSize: '0.73rem', color: 'var(--text-secondary)', lineHeight: 1.4 }}>
                      Bring thumb &amp; little finger together; wrap tape around widest knuckle.
                    </span>
                  </div>
                </div>
              )}
            </div>

            {/* How to Measure Methods */}
            <div style={{ marginBottom: 20 }}>
              <h3
                style={{
                  fontFamily: '"Cormorant Garamond", Georgia, serif',
                  fontSize: '1.2rem',
                  fontWeight: 700,
                  margin: '0 0 12px',
                  color: 'var(--text)',
                }}
              >
                How to Measure Your Size at Home
              </h3>

              <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(240px, 1fr))', gap: 14 }}>
                {/* Method 1: Existing Bangle */}
                <div
                  style={{
                    padding: '14px 16px',
                    borderRadius: 14,
                    background: isDark ? 'rgba(255, 255, 255, 0.03)' : 'rgba(26, 17, 24, 0.02)',
                    border: '1px solid var(--border)',
                  }}
                >
                  <div style={{ display: 'flex', alignItems: 'center', gap: 8, marginBottom: 6 }}>
                    <span style={{ fontSize: '1.1rem' }}>📐</span>
                    <strong style={{ fontSize: '0.85rem', color: 'var(--text)' }}>Method 1: Existing Bangle</strong>
                  </div>
                  <p style={{ margin: 0, fontSize: '0.78rem', color: 'var(--text-secondary)', lineHeight: 1.55 }}>
                    Take any bangle that fits comfortably. Measure straight across the <strong>inner diameter</strong> in centimetres (cm) using a ruler. {hideSizeChart ? 'Select the matching size option available on the product.' : 'Match that measurement to our chart.'}
                  </p>
                </div>

                {/* Method 2: Hand Measurement */}
                <div
                  style={{
                    padding: '14px 16px',
                    borderRadius: 14,
                    background: isDark ? 'rgba(255, 255, 255, 0.03)' : 'rgba(26, 17, 24, 0.02)',
                    border: '1px solid var(--border)',
                  }}
                >
                  <div style={{ display: 'flex', alignItems: 'center', gap: 8, marginBottom: 6 }}>
                    <span style={{ fontSize: '1.1rem' }}>🖐️</span>
                    <strong style={{ fontSize: '0.85rem', color: 'var(--text)' }}>Method 2: Hand Knuckles</strong>
                  </div>
                  <p style={{ margin: 0, fontSize: '0.78rem', color: 'var(--text-secondary)', lineHeight: 1.55 }}>
                    Bring thumb and pinky finger together as if sliding on a bangle. Wrap a measuring tape tightly around the widest part (knuckles). {hideSizeChart ? 'Use this circumference with the listed kids’ bangle sizes.' : 'Check the circumference column.'}
                  </p>
                </div>
              </div>
            </div>

            {/* Sizing Advice / Pro Tip */}
            <div
              style={{
                display: 'flex',
                alignItems: 'flex-start',
                gap: 12,
                padding: '12px 16px',
                borderRadius: 12,
                background: 'linear-gradient(135deg, rgba(196, 56, 108, 0.08), rgba(201, 168, 76, 0.08))',
                border: '1px solid rgba(201, 168, 76, 0.25)',
              }}
            >
              <Sparkles size={18} style={{ color: 'var(--accent-gold, #C9A84C)', flexShrink: 0, marginTop: 2 }} />
              <p style={{ margin: 0, fontSize: '0.78rem', color: 'var(--text)', lineHeight: 1.5 }}>
                <strong>PrettyGlitz Styling Tip:</strong> If the measurement falls between two sizes, or if you are purchasing rigid, stone-studded bangles with zero flexibility, we recommend <strong>sizing up</strong>{hideSizeChart ? ' to the next available size' : ' (e.g. choose 2.6 instead of 2.4)'} for smooth sliding over knuckles.
              </p>
            </div>

            {/* Bottom Done Button */}
            <div style={{ marginTop: 20, textAlign: 'right' }}>
              <button
                type="button"
                onClick={onClose}
                style={{
                  padding: '9px 24px',
                  borderRadius: 10,
                  background: 'var(--accent-gradient, linear-gradient(135deg, #C4386C, #8A2BE2))',
                  color: '#FFFFFF',
                  border: 'none',
                  fontSize: '0.85rem',
                  fontWeight: 700,
                  cursor: 'pointer',
                  boxShadow: '0 4px 14px rgba(196, 56, 108, 0.3)',
                }}
              >
                Got It
              </button>
            </div>
          </motion.div>
        </div>
      )}
    </AnimatePresence>
  );
};

export default BangleSizeChartModal;
