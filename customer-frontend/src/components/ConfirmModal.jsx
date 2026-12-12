import React, { useEffect } from 'react';
import { motion, AnimatePresence } from 'framer-motion';
import { AlertTriangle, Info, X, Trash2 } from 'lucide-react';
import { useTheme } from '../context/ThemeContext';

const ConfirmModal = ({
  isOpen,
  onClose,
  onConfirm,
  title = 'Are you sure?',
  message = 'This action cannot be undone.',
  confirmText = 'Confirm',
  cancelText = 'Cancel',
  type = 'danger', // 'danger' | 'warning' | 'info'
  itemName = null,
  loading = false,
}) => {
  const { isDark } = useTheme();

  useEffect(() => {
    const handleKeyDown = (e) => {
      if (e.key === 'Escape' && isOpen && !loading) {
        onClose();
      }
    };
    if (isOpen) {
      window.addEventListener('keydown', handleKeyDown);
      document.body.style.overflow = 'hidden';
    }
    return () => {
      window.removeEventListener('keydown', handleKeyDown);
      document.body.style.overflow = 'unset';
    };
  }, [isOpen, onClose, loading]);

  const config = {
    danger: {
      accent: '#EF4444',
      glow: isDark ? 'rgba(239, 68, 68, 0.28)' : 'rgba(239, 68, 68, 0.16)',
      badgeBg: isDark ? 'rgba(239, 68, 68, 0.14)' : 'rgba(239, 68, 68, 0.1)',
      border: isDark ? 'rgba(239, 68, 68, 0.3)' : 'rgba(239, 68, 68, 0.25)',
      icon: <Trash2 size={24} color="#EF4444" />,
      btnGradient: 'linear-gradient(135deg, #EF4444, #DC2626)',
      btnShadow: '0 8px 22px rgba(239, 68, 68, 0.35)',
    },
    warning: {
      accent: '#D97706',
      glow: isDark ? 'rgba(245, 158, 11, 0.25)' : 'rgba(245, 158, 11, 0.16)',
      badgeBg: isDark ? 'rgba(245, 158, 11, 0.14)' : 'rgba(245, 158, 11, 0.1)',
      border: isDark ? 'rgba(245, 158, 11, 0.3)' : 'rgba(245, 158, 11, 0.28)',
      icon: <AlertTriangle size={24} color="#F59E0B" />,
      btnGradient: 'linear-gradient(135deg, #F59E0B, #D97706)',
      btnShadow: '0 8px 22px rgba(245, 158, 11, 0.35)',
    },
    info: {
      accent: '#C4386C',
      glow: isDark ? 'rgba(196, 56, 108, 0.28)' : 'rgba(196, 56, 108, 0.16)',
      badgeBg: isDark ? 'rgba(196, 56, 108, 0.14)' : 'rgba(196, 56, 108, 0.1)',
      border: isDark ? 'rgba(196, 56, 108, 0.3)' : 'rgba(196, 56, 108, 0.24)',
      icon: <Info size={24} color="#C4386C" />,
      btnGradient: 'var(--accent-gradient, linear-gradient(135deg, #C4386C, #8A2BE2))',
      btnShadow: '0 8px 22px rgba(196, 56, 108, 0.35)',
    },
  };

  const currentTheme = config[type] || config.danger;

  return (
    <AnimatePresence>
      {isOpen && (
        <div
          role="dialog"
          aria-modal="true"
          aria-labelledby="confirm-modal-title"
          style={{
            position: 'fixed',
            inset: 0,
            zIndex: 9999,
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'center',
            padding: '20px',
          }}
        >
          {/* Backdrop with Blur */}
          <motion.div
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0 }}
            transition={{ duration: 0.2 }}
            onClick={loading ? undefined : onClose}
            style={{
              position: 'fixed',
              inset: 0,
              background: isDark ? 'rgba(7, 6, 11, 0.78)' : 'rgba(26, 17, 24, 0.52)',
              backdropFilter: 'blur(8px)',
              WebkitBackdropFilter: 'blur(8px)',
            }}
          />

          {/* Modal Container */}
          <motion.div
            initial={{ opacity: 0, scale: 0.92, y: 16 }}
            animate={{ opacity: 1, scale: 1, y: 0 }}
            exit={{ opacity: 0, scale: 0.95, y: 8 }}
            transition={{ type: 'spring', damping: 25, stiffness: 350 }}
            style={{
              position: 'relative',
              width: '100%',
              maxWidth: 420,
              background: isDark
                ? 'linear-gradient(180deg, #181622 0%, #111018 100%)'
                : 'linear-gradient(180deg, #FFFFFF 0%, #FAF6EE 100%)',
              border: `1px solid ${currentTheme.border}`,
              borderRadius: 20,
              padding: '30px 24px 22px',
              boxShadow: isDark
                ? `0 24px 60px rgba(0, 0, 0, 0.65), 0 0 32px ${currentTheme.glow}`
                : `0 24px 54px rgba(26, 17, 24, 0.18), 0 0 28px ${currentTheme.glow}`,
              zIndex: 10000,
              overflow: 'hidden',
            }}
          >
            {/* Top Glowing Ambient Orb */}
            <div
              style={{
                position: 'absolute',
                top: -60,
                left: '50%',
                transform: 'translateX(-50%)',
                width: 220,
                height: 120,
                background: `radial-gradient(circle, ${currentTheme.glow} 0%, transparent 70%)`,
                filter: 'blur(20px)',
                pointerEvents: 'none',
              }}
            />

            {/* Close Button */}
            <button
              type="button"
              onClick={onClose}
              disabled={loading}
              aria-label="Close dialog"
              style={{
                position: 'absolute',
                top: 16,
                right: 16,
                background: isDark ? 'rgba(255, 255, 255, 0.06)' : 'rgba(26, 17, 24, 0.05)',
                border: '1px solid var(--border)',
                color: 'var(--text-secondary)',
                cursor: loading ? 'not-allowed' : 'pointer',
                width: 32,
                height: 32,
                borderRadius: 10,
                display: 'flex',
                alignItems: 'center',
                justifyContent: 'center',
                transition: 'all 0.15s ease',
              }}
            >
              <X size={16} />
            </button>

            {/* Header Content */}
            <div style={{ display: 'flex', flexDirection: 'column', alignItems: 'center', textAlign: 'center', marginBottom: 18 }}>
              <motion.div
                initial={{ scale: 0.6, rotate: -10 }}
                animate={{ scale: 1, rotate: 0 }}
                transition={{ type: 'spring', damping: 15, stiffness: 300, delay: 0.05 }}
                style={{
                  width: 58,
                  height: 58,
                  borderRadius: 18,
                  background: currentTheme.badgeBg,
                  border: `1px solid ${currentTheme.border}`,
                  display: 'flex',
                  alignItems: 'center',
                  justifyContent: 'center',
                  marginBottom: 14,
                  boxShadow: `0 0 18px ${currentTheme.glow}`,
                }}
              >
                {currentTheme.icon}
              </motion.div>

              <h3
                id="confirm-modal-title"
                style={{
                  margin: '0 0 8px',
                  fontFamily: '"Cormorant Garamond", Georgia, serif',
                  color: 'var(--text)',
                  fontSize: '1.5rem',
                  fontWeight: 700,
                  letterSpacing: '0.01em',
                  lineHeight: 1.2,
                }}
              >
                {title}
              </h3>

              <p
                style={{
                  margin: 0,
                  color: 'var(--text-secondary)',
                  fontSize: '0.88rem',
                  lineHeight: 1.55,
                  maxWidth: 340,
                }}
              >
                {message}
              </p>

              {itemName && (
                <div
                  style={{
                    marginTop: 12,
                    padding: '6px 14px',
                    background: isDark ? 'rgba(255, 255, 255, 0.04)' : 'rgba(26, 17, 24, 0.04)',
                    border: '1px solid var(--border)',
                    borderRadius: 10,
                    fontSize: '0.82rem',
                    fontWeight: 600,
                    color: 'var(--text)',
                    maxWidth: '100%',
                    overflow: 'hidden',
                    textOverflow: 'ellipsis',
                    whiteSpace: 'nowrap',
                  }}
                >
                  {itemName}
                </div>
              )}
            </div>

            {/* Action Buttons */}
            <div style={{ display: 'flex', gap: 10, marginTop: 24 }}>
              <button
                type="button"
                onClick={onClose}
                disabled={loading}
                style={{
                  flex: 1,
                  padding: '11px 16px',
                  background: isDark ? 'rgba(255, 255, 255, 0.06)' : 'rgba(26, 17, 24, 0.05)',
                  border: '1px solid var(--border-strong)',
                  borderRadius: 12,
                  color: 'var(--text)',
                  fontSize: '0.88rem',
                  fontWeight: 600,
                  cursor: loading ? 'not-allowed' : 'pointer',
                  transition: 'all 0.15s ease',
                  fontFamily: 'Inter, sans-serif',
                }}
              >
                {cancelText}
              </button>

              <button
                type="button"
                onClick={async () => {
                  await onConfirm();
                }}
                disabled={loading}
                style={{
                  flex: 1.2,
                  padding: '11px 16px',
                  background: currentTheme.btnGradient,
                  border: 'none',
                  borderRadius: 12,
                  color: '#FFFFFF',
                  fontSize: '0.88rem',
                  fontWeight: 600,
                  cursor: loading ? 'not-allowed' : 'pointer',
                  boxShadow: currentTheme.btnShadow,
                  transition: 'all 0.15s ease',
                  fontFamily: 'Inter, sans-serif',
                  display: 'flex',
                  alignItems: 'center',
                  justifyContent: 'center',
                  gap: 8,
                  opacity: loading ? 0.7 : 1,
                }}
              >
                {loading ? 'Processing...' : confirmText}
              </button>
            </div>
          </motion.div>
        </div>
      )}
    </AnimatePresence>
  );
};

export default ConfirmModal;
