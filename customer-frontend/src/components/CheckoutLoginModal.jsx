import React, { useState, useContext, useEffect } from 'react';
import { motion, AnimatePresence } from 'framer-motion';
import {
  ArrowRight,
  ShieldCheck,
  RotateCcw,
  Edit2,
  AlertCircle,
  KeyRound,
  MessageCircle,
  User,
  X,
  Lock,
} from 'lucide-react';
import { AuthContext } from '../context/AuthContext';
import { useTheme } from '../context/ThemeContext';

const CheckoutLoginModal = ({ isOpen, onClose, onSuccess }) => {
  const { sendOtp, verifyOtp, updateProfile } = useContext(AuthContext);
  const { isDark } = useTheme();

  const [step, setStep] = useState('phone'); // 'phone' | 'otp' | 'name'
  const [mobile, setMobile] = useState('');
  const [name, setName] = useState('');
  const [otp, setOtp] = useState('');
  const [pendingToken, setPendingToken] = useState(null);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState('');
  const [successMsg, setSuccessMsg] = useState('');
  const [cooldown, setCooldown] = useState(0);

  useEffect(() => {
    if (!isOpen) {
      setError('');
      setSuccessMsg('');
      return;
    }
    const onKeyDown = (e) => {
      if (e.key === 'Escape' && !loading) onClose?.();
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [isOpen, loading, onClose]);

  useEffect(() => {
    if (cooldown <= 0) return;
    const timer = setInterval(() => {
      setCooldown((prev) => (prev > 0 ? prev - 1 : 0));
    }, 1000);
    return () => clearInterval(timer);
  }, [cooldown]);

  const handleMobileSubmit = async (e) => {
    e.preventDefault();
    setError('');
    setSuccessMsg('');

    const cleanMobile = mobile.replace(/\D/g, '').slice(-10);
    if (!/^[6-9]\d{9}$/.test(cleanMobile)) {
      setError('Please enter a valid 10-digit Indian mobile number.');
      return;
    }

    setLoading(true);
    try {
      const res = await sendOtp(cleanMobile);
      if (res.success) {
        setStep('otp');
        setCooldown(30);
        setSuccessMsg(res.message || '6-digit verification OTP sent to your WhatsApp!');
      } else {
        setError(res.message || 'Failed to send OTP. Please try again.');
      }
    } catch {
      setError('Connection error. Please try again.');
    } finally {
      setLoading(false);
    }
  };

  const handleOtpSubmit = async (e) => {
    e.preventDefault();
    setError('');

    const cleanOtp = otp.trim();
    if (!/^\d{6}$/.test(cleanOtp)) {
      setError('Please enter the 6-digit OTP code.');
      return;
    }

    const cleanMobile = mobile.replace(/\D/g, '').slice(-10);
    setLoading(true);
    try {
      const res = await verifyOtp(cleanMobile, cleanOtp);
      if (res.success) {
        if (res.requiresName) {
          setPendingToken(res.token);
          setStep('name');
          setSuccessMsg('OTP verified! Enter your name to continue to checkout.');
        } else {
          onSuccess?.();
        }
      } else {
        setError(res.message || 'Invalid 6-digit OTP code. Please try again.');
      }
    } catch {
      setError('Verification error. Please try again.');
    } finally {
      setLoading(false);
    }
  };

  const handleNameSubmit = async (e) => {
    e.preventDefault();
    setError('');

    const cleanName = name.trim().replace(/\s+/g, ' ');
    if (cleanName.length < 2) {
      setError('Please enter your name (at least 2 characters).');
      return;
    }

    setLoading(true);
    try {
      const res = await updateProfile(cleanName, pendingToken);
      if (res.success) {
        onSuccess?.();
      } else {
        setError(res.message || 'Could not save your name. Please try again.');
      }
    } catch {
      setError('Failed to save profile. Please try again.');
    } finally {
      setLoading(false);
    }
  };

  const handleResendOtp = async () => {
    if (cooldown > 0 || loading) return;
    setError('');
    const cleanMobile = mobile.replace(/\D/g, '').slice(-10);
    setLoading(true);
    try {
      const res = await sendOtp(cleanMobile);
      if (res.success) {
        setCooldown(30);
        setSuccessMsg('A new 6-digit OTP has been sent to your WhatsApp number.');
      } else {
        setError(res.message || 'Could not resend OTP.');
      }
    } catch {
      setError('Error resending OTP.');
    } finally {
      setLoading(false);
    }
  };

  return (
    <AnimatePresence>
      {isOpen && (
        <motion.div
          initial={{ opacity: 0 }}
          animate={{ opacity: 1 }}
          exit={{ opacity: 0 }}
          transition={{ duration: 0.2 }}
          onClick={() => !loading && onClose?.()}
          role="dialog"
          aria-modal="true"
          aria-labelledby="checkout-login-title"
          style={{
            position: 'fixed',
            inset: 0,
            zIndex: 10000,
            background: 'rgba(12, 8, 16, 0.62)',
            backdropFilter: 'blur(6px)',
            WebkitBackdropFilter: 'blur(6px)',
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'center',
            padding: 16,
          }}
        >
          <motion.div
            initial={{ opacity: 0, y: 16, scale: 0.96 }}
            animate={{ opacity: 1, y: 0, scale: 1 }}
            exit={{ opacity: 0, y: 12, scale: 0.96 }}
            transition={{ duration: 0.22, ease: [0.16, 1, 0.3, 1] }}
            onClick={(e) => e.stopPropagation()}
            style={{
              width: '100%',
              maxWidth: 420,
              background: isDark ? '#191420' : '#FFFFFF',
              border: '1px solid var(--border)',
              borderRadius: 20,
              padding: '26px 22px 22px',
              boxShadow: '0 24px 60px rgba(0, 0, 0, 0.28)',
              position: 'relative',
            }}
          >
            <button
              type="button"
              onClick={() => !loading && onClose?.()}
              aria-label="Close login prompt"
              style={{
                position: 'absolute',
                top: 14,
                right: 14,
                width: 32,
                height: 32,
                borderRadius: 999,
                border: '1px solid var(--border)',
                background: isDark ? 'rgba(255,255,255,0.06)' : 'rgba(0,0,0,0.04)',
                color: 'var(--text-secondary)',
                display: 'flex',
                alignItems: 'center',
                justifyContent: 'center',
                cursor: 'pointer',
              }}
            >
              <X size={16} />
            </button>

            <div style={{ textAlign: 'center', marginBottom: 18 }}>
              <div
                style={{
                  width: 48,
                  height: 48,
                  borderRadius: '50%',
                  background: 'rgba(196, 56, 108, 0.12)',
                  color: 'var(--accent, #C4386C)',
                  display: 'flex',
                  alignItems: 'center',
                  justifyContent: 'center',
                  margin: '0 auto 10px',
                }}
              >
                {step === 'phone' ? <Lock size={21} /> : step === 'otp' ? <KeyRound size={21} /> : <User size={21} />}
              </div>

              <h2
                id="checkout-login-title"
                style={{
                  fontFamily: '"Cormorant Garamond", Georgia, serif',
                  fontSize: '1.58rem',
                  fontWeight: 700,
                  color: 'var(--text)',
                  margin: '0 0 4px',
                  lineHeight: 1.15,
                }}
              >
                {step === 'phone'
                  ? 'Login to Checkout'
                  : step === 'otp'
                  ? 'Verify WhatsApp OTP'
                  : 'Complete Your Profile'}
              </h2>
              <p style={{ color: 'var(--text-secondary)', fontSize: '0.82rem', margin: 0, lineHeight: 1.45 }}>
                {step === 'phone'
                  ? 'Sign in with your mobile number to proceed with delivery address & payment.'
                  : step === 'otp'
                  ? `Enter the 6-digit code sent to WhatsApp on +91 ${mobile.replace(/\D/g, '').slice(-10)}`
                  : 'Enter your name so we can personalise your order updates.'}
              </p>
            </div>

            {error && (
              <div
                style={{
                  background: 'rgba(239, 68, 68, 0.08)',
                  border: '1px solid rgba(239, 68, 68, 0.25)',
                  color: '#EF4444',
                  padding: '9px 12px',
                  borderRadius: 10,
                  fontSize: '0.8rem',
                  display: 'flex',
                  alignItems: 'center',
                  gap: 8,
                  marginBottom: 14,
                }}
              >
                <AlertCircle size={15} style={{ flexShrink: 0 }} />
                <span>{error}</span>
              </div>
            )}

            {successMsg && (
              <div
                style={{
                  background: 'rgba(16, 185, 129, 0.08)',
                  border: '1px solid rgba(16, 185, 129, 0.25)',
                  color: '#10B981',
                  padding: '9px 12px',
                  borderRadius: 10,
                  fontSize: '0.8rem',
                  display: 'flex',
                  alignItems: 'center',
                  gap: 8,
                  marginBottom: 14,
                }}
              >
                <MessageCircle size={15} style={{ flexShrink: 0 }} />
                <span>{successMsg}</span>
              </div>
            )}

            {step === 'phone' ? (
              <form onSubmit={handleMobileSubmit}>
                <label
                  style={{
                    display: 'block',
                    fontSize: '0.72rem',
                    fontWeight: 700,
                    color: 'var(--text-secondary)',
                    textTransform: 'uppercase',
                    letterSpacing: '0.07em',
                    marginBottom: 6,
                  }}
                >
                  Mobile Number (India +91)
                </label>
                <div
                  style={{
                    display: 'flex',
                    alignItems: 'center',
                    borderRadius: 12,
                    border: '1.5px solid var(--border-strong)',
                    background: 'var(--input-bg)',
                    overflow: 'hidden',
                    marginBottom: 14,
                  }}
                >
                  <span
                    style={{
                      padding: '12px 12px 12px 14px',
                      fontSize: '0.9rem',
                      fontWeight: 600,
                      color: 'var(--text-secondary)',
                      borderRight: '1px solid var(--border)',
                    }}
                  >
                    +91
                  </span>
                  <input
                    type="tel"
                    inputMode="numeric"
                    maxLength={10}
                    value={mobile}
                    onChange={(e) => setMobile(e.target.value.replace(/\D/g, '').slice(0, 10))}
                    placeholder="10-digit WhatsApp number"
                    autoFocus
                    required
                    style={{
                      flex: 1,
                      padding: '12px 14px',
                      border: 'none',
                      background: 'transparent',
                      color: 'var(--text)',
                      fontSize: '0.94rem',
                      outline: 'none',
                      letterSpacing: '0.04em',
                    }}
                  />
                </div>

                <button
                  type="submit"
                  disabled={loading}
                  style={{
                    width: '100%',
                    padding: '12px 16px',
                    borderRadius: 999,
                    background: 'var(--accent-gradient, linear-gradient(135deg, #C4386C, #8A2BE2))',
                    color: '#FFFFFF',
                    border: 'none',
                    fontSize: '0.84rem',
                    fontWeight: 700,
                    textTransform: 'uppercase',
                    letterSpacing: '0.07em',
                    cursor: loading ? 'not-allowed' : 'pointer',
                    opacity: loading ? 0.72 : 1,
                    display: 'flex',
                    alignItems: 'center',
                    justifyContent: 'center',
                    gap: 8,
                    boxShadow: '0 6px 20px rgba(196, 56, 108, 0.28)',
                  }}
                >
                  <span>{loading ? 'Sending OTP...' : 'Send WhatsApp OTP'}</span>
                  {!loading && <ArrowRight size={15} />}
                </button>
              </form>
            ) : step === 'otp' ? (
              <form onSubmit={handleOtpSubmit}>
                <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 6 }}>
                  <label
                    style={{
                      fontSize: '0.72rem',
                      fontWeight: 700,
                      color: 'var(--text-secondary)',
                      textTransform: 'uppercase',
                      letterSpacing: '0.07em',
                    }}
                  >
                    6-Digit OTP
                  </label>
                  <button
                    type="button"
                    onClick={() => {
                      setStep('phone');
                      setOtp('');
                      setError('');
                      setSuccessMsg('');
                    }}
                    style={{
                      background: 'none',
                      border: 'none',
                      padding: 0,
                      fontSize: '0.74rem',
                      color: 'var(--accent)',
                      fontWeight: 600,
                      cursor: 'pointer',
                      display: 'inline-flex',
                      alignItems: 'center',
                      gap: 4,
                    }}
                  >
                    <Edit2 size={11} /> Change number
                  </button>
                </div>

                <input
                  type="text"
                  inputMode="numeric"
                  maxLength={6}
                  value={otp}
                  onChange={(e) => setOtp(e.target.value.replace(/\D/g, '').slice(0, 6))}
                  placeholder="Enter 6-digit code"
                  autoFocus
                  required
                  style={{
                    width: '100%',
                    padding: '12px 14px',
                    borderRadius: 12,
                    border: '1.5px solid var(--border-strong)',
                    background: 'var(--input-bg)',
                    color: 'var(--text)',
                    fontSize: '1.15rem',
                    fontWeight: 700,
                    textAlign: 'center',
                    letterSpacing: '0.32em',
                    outline: 'none',
                    marginBottom: 14,
                    boxSizing: 'border-box',
                  }}
                />

                <button
                  type="submit"
                  disabled={loading}
                  style={{
                    width: '100%',
                    padding: '12px 16px',
                    borderRadius: 999,
                    background: 'var(--accent-gradient, linear-gradient(135deg, #C4386C, #8A2BE2))',
                    color: '#FFFFFF',
                    border: 'none',
                    fontSize: '0.84rem',
                    fontWeight: 700,
                    textTransform: 'uppercase',
                    letterSpacing: '0.07em',
                    cursor: loading ? 'not-allowed' : 'pointer',
                    opacity: loading ? 0.72 : 1,
                    display: 'flex',
                    alignItems: 'center',
                    justifyContent: 'center',
                    gap: 8,
                    boxShadow: '0 6px 20px rgba(196, 56, 108, 0.28)',
                  }}
                >
                  <span>{loading ? 'Verifying...' : 'Verify & Continue'}</span>
                  {!loading && <ArrowRight size={15} />}
                </button>

                <div style={{ textAlign: 'center', marginTop: 12 }}>
                  <button
                    type="button"
                    disabled={cooldown > 0 || loading}
                    onClick={handleResendOtp}
                    style={{
                      background: 'none',
                      border: 'none',
                      padding: 0,
                      fontSize: '0.78rem',
                      color: cooldown > 0 ? 'var(--text-muted)' : 'var(--accent)',
                      fontWeight: 600,
                      cursor: cooldown > 0 || loading ? 'not-allowed' : 'pointer',
                      display: 'inline-flex',
                      alignItems: 'center',
                      gap: 5,
                    }}
                  >
                    <RotateCcw size={12} />
                    <span>{cooldown > 0 ? `Resend OTP in ${cooldown}s` : 'Resend WhatsApp OTP'}</span>
                  </button>
                </div>
              </form>
            ) : (
              <form onSubmit={handleNameSubmit}>
                <label
                  style={{
                    display: 'block',
                    fontSize: '0.72rem',
                    fontWeight: 700,
                    color: 'var(--text-secondary)',
                    textTransform: 'uppercase',
                    letterSpacing: '0.07em',
                    marginBottom: 6,
                  }}
                >
                  Enter Your Name
                </label>
                <input
                  type="text"
                  value={name}
                  onChange={(e) => setName(e.target.value)}
                  placeholder="Enter your name"
                  autoFocus
                  required
                  style={{
                    width: '100%',
                    padding: '12px 14px',
                    borderRadius: 12,
                    border: '1.5px solid var(--border-strong)',
                    background: 'var(--input-bg)',
                    color: 'var(--text)',
                    fontSize: '0.94rem',
                    outline: 'none',
                    marginBottom: 14,
                    boxSizing: 'border-box',
                  }}
                />
                <button
                  type="submit"
                  disabled={loading}
                  style={{
                    width: '100%',
                    padding: '12px 16px',
                    borderRadius: 999,
                    background: 'var(--accent-gradient, linear-gradient(135deg, #C4386C, #8A2BE2))',
                    color: '#FFFFFF',
                    border: 'none',
                    fontSize: '0.84rem',
                    fontWeight: 700,
                    textTransform: 'uppercase',
                    letterSpacing: '0.07em',
                    cursor: loading ? 'not-allowed' : 'pointer',
                    opacity: loading ? 0.72 : 1,
                    display: 'flex',
                    alignItems: 'center',
                    justifyContent: 'center',
                    gap: 8,
                  }}
                >
                  <span>{loading ? 'Saving...' : 'Continue to Checkout'}</span>
                  {!loading && <ArrowRight size={15} />}
                </button>
              </form>
            )}

            <div
              style={{
                display: 'flex',
                alignItems: 'center',
                justifyContent: 'center',
                gap: 6,
                marginTop: 14,
                fontSize: '0.72rem',
                color: 'var(--text-muted)',
              }}
            >
              <ShieldCheck size={13} color="#10B981" />
              <span>Instant WhatsApp OTP Login</span>
            </div>
          </motion.div>
        </motion.div>
      )}
    </AnimatePresence>
  );
};

export default CheckoutLoginModal;
