import React, { useContext, useState, useRef, useEffect, useCallback } from 'react';
import { useNavigate, Navigate, Link } from 'react-router-dom';
import { CartContext, resolveCartItemPricing } from '../context/CartContext';
import { AuthContext } from '../context/AuthContext';
import { useTheme } from '../context/ThemeContext';
import { motion } from 'framer-motion';
import { optimizeImageUrl } from '../utils/cloudinary';
import logoImg from '../assets/pretty-glitz-logo.webp';
import { ShieldCheck, BellRing, Truck, AlertCircle, MapPin, Plus, CreditCard, Lock, RefreshCw, ArrowLeft, Edit2 } from 'lucide-react';
import api from '../utils/api';
import AddressModal from '../components/AddressModal';
import AddressCard from '../components/AddressCard';
import CountrySelectField from '../components/CountrySelectField';
import { goBackInApp } from '../utils/navigationHelper';
import { formatProductName } from '../utils/formatHelper';
import { isIndiaCountry, validateCheckoutPhone, toE164Plus } from '../utils/countryPhoneHelper';

const loadRazorpayScript = () =>
  new Promise((resolve) => {
    if (typeof window !== 'undefined' && window.Razorpay) {
      resolve(true);
      return;
    }
    const existing = document.querySelector('script[src="https://checkout.razorpay.com/v1/checkout.js"]');
    if (existing) {
      existing.addEventListener('load', () => resolve(Boolean(window.Razorpay)), { once: true });
      existing.addEventListener('error', () => resolve(false), { once: true });
      return;
    }
    const script = document.createElement('script');
    script.src = 'https://checkout.razorpay.com/v1/checkout.js';
    script.async = true;
    script.onload = () => resolve(Boolean(window.Razorpay));
    script.onerror = () => resolve(false);
    document.body.appendChild(script);
  });

const Checkout = () => {
  const { cartItems, getCartTotal, clearCart, validateCartStock } = useContext(CartContext);
  const { user, loading: authLoading } = useContext(AuthContext);
  const { isDark } = useTheme();
  const navigate = useNavigate();

  const [formData, setFormData] = useState({
    name: '',
    mobile: '',
    address: '',
    city: '',
    state: 'Tamil Nadu',
    country: 'India',
    pincode: '',
    notes: '',
  });
  const [intlShippingAgreed, setIntlShippingAgreed] = useState(false);

  // Saved address selection & management state
  const [addresses, setAddresses] = useState([]);
  const [loadingAddresses, setLoadingAddresses] = useState(false);
  const [selectedAddressId, setSelectedAddressId] = useState(null);
  const [isAddressModalOpen, setIsAddressModalOpen] = useState(false);
  const [editingAddress, setEditingAddress] = useState(null);
  const [saveAddressToProfile, setSaveAddressToProfile] = useState(true);

  const fetchAddresses = useCallback(async () => {
    if (!user) return;

    setLoadingAddresses(true);
    try {
      const res = await api.get('/customer/addresses');
      if (res.data?.success && Array.isArray(res.data.addresses)) {
        const list = res.data.addresses;
        setAddresses(list);
        if (list.length > 0) {
          const defaultAddr = list.find(a => a.isDefault) || list[0];
          setSelectedAddressId(defaultAddr._id);
          setFormData(prev => ({
            ...prev,
            name: defaultAddr.name || prev.name || user.name || '',
            mobile: defaultAddr.mobile || prev.mobile || user.mobile || '',
            address: defaultAddr.addressLine || defaultAddr.address || '',
            city: defaultAddr.city || '',
            state: defaultAddr.state || 'Tamil Nadu',
            country: defaultAddr.country || 'India',
            pincode: defaultAddr.pincode || '',
          }));
        } else {
          setFormData(prev => ({
            ...prev,
            name: prev.name || user.name || '',
            mobile: prev.mobile || user.mobile || '',
          }));
        }
      }
    } catch (err) {
      console.error('Error loading saved addresses:', err);
    } finally {
      setLoadingAddresses(false);
    }
  }, [user]);

  useEffect(() => {
    fetchAddresses();
  }, [fetchAddresses]);

  const handleSelectAddress = (addr) => {
    setSelectedAddressId(addr._id);
    setFormData(prev => ({
      ...prev,
      name: addr.name || user?.name || '',
      mobile: addr.mobile || user?.mobile || '',
      address: addr.addressLine || addr.address || '',
      city: addr.city || '',
      state: addr.state || 'Tamil Nadu',
      country: addr.country || 'India',
      pincode: addr.pincode || '',
    }));
    setIntlShippingAgreed(false);
  };

  const handleSetDefaultAddress = async (addr) => {
    try {
      const res = await api.put(`/customer/addresses/${addr._id}/default`);
      if (res.data?.success) {
        setAddresses(res.data.addresses || []);
      }
    } catch (err) {
      console.error('Failed to set default address', err);
    }
  };

  const handleOpenEditAddress = (addr) => {
    setEditingAddress(addr);
    setIsAddressModalOpen(true);
  };

  const handleOpenAddAddress = () => {
    setEditingAddress(null);
    setIsAddressModalOpen(true);
  };

  const handleAddressSaved = (savedAddr, updatedList) => {
    if (updatedList) {
      setAddresses(updatedList);
    } else {
      fetchAddresses();
    }
    if (savedAddr) {
      handleSelectAddress(savedAddr);
    }
  };

  const [orderConfirmed, setOrderConfirmed] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [verifyingPayment, setVerifyingPayment] = useState(false);
  const [errorMessage, setErrorMessage] = useState('');
  const [createdOrderId, setCreatedOrderId] = useState(null);
  const [confirmedPaymentId, setConfirmedPaymentId] = useState(null);
  const [confirmedAmountPaid, setConfirmedAmountPaid] = useState(0);
  const [testPaymentSession, setTestPaymentSession] = useState(null);
  const [shippingInfo, setShippingInfo] = useState({
    loading: false,
    valid: null,
    charge: 0,
    state: '',
    district: '',
    zoneLabel: '',
    isBulkTier: false,
    shippingUnits: 0,
    bulkThreshold: 20,
    error: '',
  });
  const pincodeSeqRef = useRef(0);
  const [pushStatus, setPushStatus] = useState(
    typeof window !== 'undefined' && 'Notification' in window ? Notification.permission : 'unsupported'
  );
  const [pushEnabling, setPushEnabling] = useState(false);
  const idempotencyKeyRef = useRef('pg_pay_' + Date.now() + '_' + Math.random().toString(36).slice(2, 8));
  const orderCartClearedRef = useRef(false);

  const validCartItems = React.useMemo(
    () => (cartItems || []).filter((item) => item && item.product && typeof item.product === 'object' && item.product._id),
    [cartItems]
  );

  const isInternationalOrder = !isIndiaCountry(formData.country);
  const subtotalAmount = getCartTotal();
  const effectiveShipping = !isInternationalOrder && shippingInfo.valid ? shippingInfo.charge : 0;
  const totalPayableAmount = subtotalAmount + effectiveShipping;

  const cartShippingSignature = React.useMemo(
    () =>
      validCartItems
        .map((i) => `${i.product?._id || i.product}:${i.quantity || 1}:${i.pieceCount || ''}`)
        .join('|'),
    [validCartItems]
  );

  // Lookup India Post PIN code & cart item-unit shipping rate automatically for India; bypass for international destinations
  useEffect(() => {
    if (isInternationalOrder) {
      pincodeSeqRef.current += 1;
      setShippingInfo({
        loading: false,
        valid: true,
        charge: 0,
        state: '',
        district: '',
        zoneLabel: 'International (Calculated on WhatsApp)',
        isBulkTier: false,
        shippingUnits: 0,
        bulkThreshold: 20,
        error: '',
      });
      return undefined;
    }

    const cleanPin = String(formData.pincode || '').replace(/\D/g, '').trim();
    if (cleanPin.length !== 6) {
      pincodeSeqRef.current += 1;
      setShippingInfo({
        loading: false,
        valid: null,
        charge: 0,
        state: '',
        district: '',
        zoneLabel: '',
        isBulkTier: false,
        shippingUnits: 0,
        bulkThreshold: 20,
        error: '',
      });
      return;
    }

    const seq = ++pincodeSeqRef.current;
    setShippingInfo((prev) => ({ ...prev, loading: true, error: '' }));

    const timer = setTimeout(async () => {
      try {
        const quoteItems = validCartItems.map((i) => ({
          productId: i.product?._id || i.product,
          quantity: i.quantity || 1,
          pieceCount: i.pieceCount || null,
        }));
        const { data } = await api.post('/payments/shipping-quote', {
          pincode: cleanPin,
          items: quoteItems,
        });
        if (pincodeSeqRef.current !== seq) return;
        if (data?.valid) {
          setShippingInfo({
            loading: false,
            valid: true,
            charge: Number(data.shippingCharge) || 0,
            state: data.state || '',
            district: data.district || data.city || '',
            zoneLabel: data.zoneLabel || '',
            isBulkTier: Boolean(data.isBulkTier),
            shippingUnits: Number(data.shippingUnits) || 0,
            bulkThreshold: Number(data.bulkThreshold ?? 20),
            error: '',
          });
          setFormData((prev) => ({
            ...prev,
            state: data.state || prev.state,
            city: prev.city?.trim() ? prev.city : (data.district || data.city || ''),
          }));
        } else {
          setShippingInfo({
            loading: false,
            valid: false,
            charge: 0,
            state: '',
            district: '',
            zoneLabel: '',
            isBulkTier: false,
            shippingUnits: 0,
            bulkThreshold: 20,
            error: data?.message || 'Invalid PIN code',
          });
        }
      } catch (err) {
        if (pincodeSeqRef.current !== seq) return;
        setShippingInfo({
          loading: false,
          valid: false,
          charge: 0,
          state: '',
          district: '',
          zoneLabel: '',
          isBulkTier: false,
          shippingUnits: 0,
          bulkThreshold: 20,
          error: err.response?.data?.message || 'Unable to verify this PIN code. Please check and try again.',
        });
      }
    }, 220);

    return () => clearTimeout(timer);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [formData.pincode, isInternationalOrder, cartShippingSignature]);

  const completePaidOrderUI = useCallback(
    ({ orderId, paymentId, amountPaid }) => {
      setCreatedOrderId(orderId);
      setConfirmedPaymentId(paymentId || null);
      setConfirmedAmountPaid(amountPaid || totalPayableAmount);
      setTestPaymentSession(null);
      setVerifyingPayment(false);
      setSubmitting(false);

      if (!orderCartClearedRef.current) {
        orderCartClearedRef.current = true;
        clearCart({ reason: 'order_placed', orderId });
        if (addresses.length === 0 && saveAddressToProfile && formData.address?.trim() && formData.city?.trim()) {
          api.post('/customer/addresses', {
            name: formData.name?.trim(),
            mobile: validateCheckoutPhone(formData.mobile, formData.country).formatted || formData.mobile?.trim(),
            addressLine: formData.address.trim(),
            city: formData.city.trim(),
            state: formData.state?.trim() || '',
            country: formData.country?.trim() || 'India',
            pincode: formData.pincode?.trim() || '',
            isDefault: true,
          }).catch(() => { });
        }
      }

      import('../firebase')
        .then(({ linkOrderToCustomerFcm }) => linkOrderToCustomerFcm(orderId, formData.mobile))
        .catch(() => {
          // Non-critical
        });

      setOrderConfirmed(true);
      window.scrollTo({ top: 0, behavior: 'smooth' });
    },
    [clearCart, addresses.length, saveAddressToProfile, formData, totalPayableAmount]
  );

  // Preload Razorpay script cleanly when checkout mounts
  useEffect(() => {
    loadRazorpayScript();
  }, []);

  // Validate cart stock on mount; redirect if any item is out of stock (skip once paid order is confirmed)
  useEffect(() => {
    if (!orderConfirmed && !verifyingPayment && validateCartStock && validCartItems.length > 0) {
      validateCartStock().then((res) => {
        if (res && res.isValid === false) {
          navigate('/cart');
        }
      });
    }
  }, [orderConfirmed, verifyingPayment, validateCartStock, validCartItems.length, navigate]);

  if (authLoading) {
    return (
      <div style={{ minHeight: '70vh', display: 'flex', alignItems: 'center', justifyContent: 'center' }}>
        <div className="skeleton" style={{ width: 48, height: 48, borderRadius: '50%' }} />
      </div>
    );
  }

  if (!user) {
    return <Navigate to="/login?redirect=/checkout" state={{ from: { pathname: '/checkout' }, reason: 'checkout' }} replace />;
  }

  if (validCartItems.length === 0 && !orderConfirmed) return <Navigate to="/cart" />;

  const handleChange = (e) => {
    const { name, value } = e.target;
    if (name === 'country') {
      const nextIntl = !isIndiaCountry(value);
      setIntlShippingAgreed(false);
      setFormData((prev) => ({
        ...prev,
        country: value,
        state: nextIntl ? (prev.state === 'Tamil Nadu' ? '' : prev.state) : (prev.state || 'Tamil Nadu'),
        pincode: nextIntl ? prev.pincode : prev.pincode.replace(/\D/g, '').slice(0, 6),
      }));
      return;
    }
    if (name === 'pincode') {
      setFormData((prev) => ({
        ...prev,
        pincode: isInternationalOrder ? value.slice(0, 12) : value.replace(/\D/g, '').slice(0, 6),
      }));
      return;
    }
    setFormData((prev) => ({ ...prev, [name]: value }));
  };

  const pollSessionUntilConfirmed = async (paymentSessionId) => {
    for (let attempt = 0; attempt < 4; attempt++) {
      await new Promise((r) => setTimeout(r, 1500));
      try {
        const { data } = await api.get(`/payments/status/${paymentSessionId}`);
        if (data?.status === 'PAID' && data?.orderId) {
          completePaidOrderUI({
            orderId: data.orderId,
            paymentId: data.paymentId,
            amountPaid: data.amountPaid,
          });
          return true;
        }
        if (data?.status === 'REFUNDED_STOCK_UNAVAILABLE' || data?.status === 'NEEDS_MANUAL_REFUND') {
          setErrorMessage(data.failureReason || 'Item sold out during checkout. Payment is being refunded.');
          return true;
        }
      } catch {
        // continue polling
      }
    }
    return false;
  };

  const handlePayAndPlaceOrder = async (e) => {
    e.preventDefault();
    if (!user || submitting || verifyingPayment) return;

    const activeSelectedAddress =
      addresses.length > 0 && selectedAddressId
        ? addresses.find((a) => a._id === selectedAddressId) || null
        : null;

    const effectiveCustomer = activeSelectedAddress
      ? {
          name: activeSelectedAddress.name || formData.name || user?.name || '',
          mobile: activeSelectedAddress.mobile || user?.mobile || formData.mobile || '',
          address: activeSelectedAddress.addressLine || activeSelectedAddress.address || formData.address || '',
          city: activeSelectedAddress.city || formData.city || '',
          state: activeSelectedAddress.state || formData.state || '',
          country: (activeSelectedAddress.country || formData.country || 'India').trim(),
          pincode: activeSelectedAddress.pincode || formData.pincode || '',
          notes: formData.notes || '',
        }
      : {
          ...formData,
          country: (formData.country || 'India').trim(),
        };

    const effectiveIsInternational = !isIndiaCountry(effectiveCustomer.country);

    const phoneCheck = validateCheckoutPhone(effectiveCustomer.mobile, effectiveCustomer.country);
    if (!phoneCheck.valid) {
      setErrorMessage('Please enter a valid contact WhatsApp number (include country code for international).');
      window.scrollTo({ top: 0, behavior: 'smooth' });
      return;
    }

    if (effectiveIsInternational) {
      if (!effectiveCustomer.country?.trim() || effectiveCustomer.country.trim().length < 2) {
        setErrorMessage('Please enter your destination country name.');
        window.scrollTo({ top: 0, behavior: 'smooth' });
        return;
      }
      const cleanPostal = String(effectiveCustomer.pincode || '').trim();
      if (cleanPostal && !/^[a-zA-Z0-9\s-]{2,12}$/.test(cleanPostal)) {
        setErrorMessage('Please enter a valid postal / ZIP code (2-12 characters) or leave blank.');
        window.scrollTo({ top: 0, behavior: 'smooth' });
        return;
      }
      if (!intlShippingAgreed) {
        setErrorMessage('Please agree to the international shipping terms (calculated on WhatsApp) to continue.');
        return;
      }
    } else {
      const cleanPin = String(effectiveCustomer.pincode || '').replace(/\D/g, '');
      if (!/^[1-9]\d{5}$/.test(cleanPin)) {
        setErrorMessage('Please enter a valid 6-digit Indian PIN code to calculate shipping.');
        window.scrollTo({ top: 0, behavior: 'smooth' });
        return;
      }
      if (shippingInfo.loading) {
        setErrorMessage('Please wait a moment while we verify your PIN code with India Post.');
        return;
      }
      if (shippingInfo.valid === false) {
        setErrorMessage(shippingInfo.error || 'Entered PIN code is invalid. Please update your delivery address.');
        window.scrollTo({ top: 0, behavior: 'smooth' });
        return;
      }
    }

    setSubmitting(true);
    setErrorMessage('');

    try {
      const payload = {
        customer: {
          ...effectiveCustomer,
          country: effectiveCustomer.country?.trim() || 'India',
          mobile: phoneCheck.formatted,
        },
        internationalShippingAgreed: effectiveIsInternational ? intlShippingAgreed : false,
        items: validCartItems.map((item) => ({
          productId: item.product?._id || item.product,
          name: formatProductName(item.product?.name),
          quantity: item.quantity,
          colorVariantId: item.colorVariantId || null,
          colorName: item.colorName || null,
          sizeVariantId: item.sizeVariantId || null,
          size: item.size || null,
          pieceCount: item.pieceCount || null,
          image: item.colorVariantImage || item.product?.images?.[0]?.url,
          variantKey: item.variantKey,
        })),
        idempotencyKey: idempotencyKeyRef.current,
      };

      const { data } = await api.post('/payments/create-order', payload);

      // Recover idempotently if this exact payment session was already paid
      if (data?.alreadyPaid && data?.orderId) {
        completePaidOrderUI({
          orderId: data.orderId,
          paymentId: data.order?.paymentGatewayPaymentId,
          amountPaid: data.order?.totalAmount,
        });
        return;
      }

      // Development / sandbox fallback mode when Razorpay keys are not set yet in backend .env
      if (data?.mode === 'test') {
        setTestPaymentSession(data);
        setSubmitting(false);
        return;
      }

      // Live Razorpay Standard Checkout flow
      const loaded = await loadRazorpayScript();
      if (!loaded || !window.Razorpay) {
        throw new Error('Could not load Razorpay payment gateway. Please check your internet connection and try again.');
      }

      const options = {
        key: data.keyId,
        amount: data.amount,
        currency: data.currency || 'INR',
        name: 'PrettyGlitz',
        description: `Order (${validCartItems.length} ${validCartItems.length === 1 ? 'item' : 'items'})`,
        order_id: data.razorpayOrderId,
        prefill: data.prefill || {
          name: effectiveCustomer.name,
          contact: toE164Plus(phoneCheck.formatted || effectiveCustomer.mobile),
        },
        theme: {
          color: '#C4386C',
        },
        modal: {
          ondismiss: () => {
            setSubmitting(false);
            idempotencyKeyRef.current = 'pg_pay_' + Date.now() + '_' + Math.random().toString(36).slice(2, 8);
            api.post('/payments/mark-failed', {
              paymentSessionId: data.paymentSessionId,
              reason: 'Customer closed payment window',
            }).catch(() => { });
          },
        },
        handler: async (response) => {
          setVerifyingPayment(true);
          try {
            const verifyRes = await api.post('/payments/verify', {
              paymentSessionId: data.paymentSessionId,
              razorpay_order_id: response.razorpay_order_id,
              razorpay_payment_id: response.razorpay_payment_id,
              razorpay_signature: response.razorpay_signature,
            });

            if (verifyRes.data?.success && verifyRes.data?.orderId) {
              completePaidOrderUI({
                orderId: verifyRes.data.orderId,
                paymentId: verifyRes.data.paymentId || response.razorpay_payment_id,
                amountPaid: verifyRes.data.amountPaid,
              });
            } else {
              throw new Error('Order verification returned incomplete response.');
            }
          } catch (verifyErr) {
            const status = verifyErr.response?.status;
            const serverMsg = verifyErr.response?.data?.message || '';
            const shouldPoll = !status || status >= 500 || (status === 409 && /being finalized/i.test(serverMsg));
            const handled = shouldPoll ? await pollSessionUntilConfirmed(data.paymentSessionId) : false;
            if (!handled) {
              const errMsg = serverMsg || verifyErr.message || 'Payment verification failed.';
              setErrorMessage(errMsg);
              window.scrollTo({ top: 0, behavior: 'smooth' });
            }
          } finally {
            setVerifyingPayment(false);
            setSubmitting(false);
          }
        },
      };

      const rzp = new window.Razorpay(options);
      rzp.on('payment.failed', (failEvent) => {
        const desc = failEvent?.error?.description || 'Payment failed. Please try again with another UPI app or card.';
        setSubmitting(false);
        setErrorMessage(desc);
        idempotencyKeyRef.current = 'pg_pay_' + Date.now() + '_' + Math.random().toString(36).slice(2, 8);
        api.post('/payments/mark-failed', {
          paymentSessionId: data.paymentSessionId,
          reason: desc,
        }).catch(() => { });
      });

      rzp.open();
    } catch (err) {
      console.error('[Checkout] Payment init error:', err);
      const msg = err.response?.data?.message || err.message || 'Unable to start payment. Please try again.';
      setErrorMessage(msg);
      setSubmitting(false);
      if (err.response?.status === 400 && /stock|no longer available|sold out/i.test(msg) && validateCartStock) {
        validateCartStock().catch(() => { });
      }
      window.scrollTo({ top: 0, behavior: 'smooth' });
    }
  };

  const handleTestPaymentDecision = async (simulateSuccess) => {
    if (!testPaymentSession || verifyingPayment) return;
    setVerifyingPayment(true);
    setErrorMessage('');
    try {
      const { data } = await api.post('/payments/verify', {
        paymentSessionId: testPaymentSession.paymentSessionId,
        simulateSuccess,
      });
      if (data?.success && data?.orderId) {
        completePaidOrderUI({
          orderId: data.orderId,
          paymentId: data.paymentId,
          amountPaid: data.amountPaid,
        });
      }
    } catch (err) {
      setTestPaymentSession(null);
      idempotencyKeyRef.current = 'pg_pay_' + Date.now() + '_' + Math.random().toString(36).slice(2, 8);
      setErrorMessage(err.response?.data?.message || 'Payment was declined. No order was placed.');
      window.scrollTo({ top: 0, behavior: 'smooth' });
    } finally {
      setVerifyingPayment(false);
    }
  };

  const inputStyle = {
    width: '100%', padding: '14px 16px', borderRadius: 12,
    background: 'var(--input-bg)', border: `1px solid var(--border-strong)`,
    color: 'var(--text)', fontSize: '0.9rem', outline: 'none', transition: 'border-color 0.2s',
  };

  if (orderConfirmed) {
    const sparkleDots = [
      { top: -6, left: '50%', x: 0, y: -16, delay: 0.15, color: '#D4AF37' },
      { top: '12%', right: -8, x: 14, y: -10, delay: 0.22, color: '#C4386C' },
      { top: '50%', right: -12, x: 18, y: 0, delay: 0.28, color: '#10B981' },
      { bottom: '10%', right: -6, x: 12, y: 12, delay: 0.34, color: '#D4AF37' },
      { bottom: '10%', left: -6, x: -12, y: 12, delay: 0.24, color: '#8B5CF6' },
      { top: '50%', left: -12, x: -18, y: 0, delay: 0.3, color: '#C4386C' },
      { top: '12%', left: -8, x: -14, y: -10, delay: 0.18, color: '#10B981' },
    ];

    return (
      <div
        className="checkout-page"
        style={{
          minHeight: 'calc(100dvh - 132px)',
          display: 'flex',
          alignItems: 'center',
          justifyContent: 'center',
          padding: '18px 14px 28px',
        }}
      >
        <motion.div
          initial={{ opacity: 0, y: 18, scale: 0.96 }}
          animate={{ opacity: 1, y: 0, scale: 1 }}
          transition={{ duration: 0.38, ease: [0.16, 1, 0.3, 1] }}
          style={{
            background: isDark ? 'var(--bg-card)' : '#FFFFFF',
            border: '1px solid var(--border)',
            borderRadius: 22,
            padding: '28px 22px 24px',
            maxWidth: 460,
            width: '100%',
            textAlign: 'center',
            boxShadow: isDark ? '0 14px 40px rgba(0,0,0,0.4)' : '0 12px 36px rgba(196, 56, 108, 0.08)',
          }}
        >
          {/* Animated Order Confirmation Checkmark + Radiating Sparkles */}
          <div style={{ position: 'relative', width: 78, height: 78, margin: '0 auto 16px', display: 'flex', alignItems: 'center', justifyContent: 'center' }}>
            <motion.div
              initial={{ scale: 0.6, opacity: 0.65 }}
              animate={{ scale: 1.5, opacity: 0 }}
              transition={{ duration: 1.2, ease: 'easeOut', repeat: 1, repeatDelay: 0.6 }}
              style={{
                position: 'absolute',
                inset: 0,
                borderRadius: '50%',
                border: '2px solid rgba(16, 185, 129, 0.5)',
              }}
            />
            <motion.div
              initial={{ scale: 0 }}
              animate={{ scale: 1 }}
              transition={{ type: 'spring', stiffness: 260, damping: 18 }}
              style={{
                width: 72,
                height: 72,
                borderRadius: '50%',
                background: 'linear-gradient(135deg, rgba(16, 185, 129, 0.16), rgba(5, 150, 105, 0.08))',
                border: '2px solid rgba(16, 185, 129, 0.45)',
                display: 'flex',
                alignItems: 'center',
                justifyContent: 'center',
                color: '#10B981',
              }}
            >
              <svg width="34" height="34" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.6" strokeLinecap="round" strokeLinejoin="round">
                <motion.path
                  d="M20 6L9 17l-5-5"
                  initial={{ pathLength: 0, opacity: 0 }}
                  animate={{ pathLength: 1, opacity: 1 }}
                  transition={{ duration: 0.45, delay: 0.18, ease: 'easeOut' }}
                />
              </svg>
            </motion.div>

            {sparkleDots.map((dot, idx) => (
              <motion.span
                key={idx}
                initial={{ opacity: 0, scale: 0, x: 0, y: 0 }}
                animate={{ opacity: [0, 1, 0], scale: [0, 1.2, 0.4], x: dot.x, y: dot.y }}
                transition={{ duration: 0.9, delay: dot.delay, ease: 'easeOut' }}
                aria-hidden="true"
                style={{
                  position: 'absolute',
                  top: dot.top,
                  right: dot.right,
                  bottom: dot.bottom,
                  left: dot.left,
                  width: 6,
                  height: 6,
                  borderRadius: '50%',
                  background: dot.color,
                  pointerEvents: 'none',
                }}
              />
            ))}
          </div>

          <div
            style={{
              display: 'inline-flex',
              alignItems: 'center',
              gap: 6,
              padding: '4px 12px',
              borderRadius: 999,
              background: isDark ? 'rgba(201, 168, 76, 0.14)' : '#FAF4EC',
              border: '1px solid rgba(201, 168, 76, 0.28)',
              color: isDark ? '#E5C378' : '#8A6200',
              fontWeight: 700,
              fontSize: '0.78rem',
              marginBottom: 10,
            }}
          >
            <span>#{createdOrderId}</span>
            <span>&bull;</span>
            <span>₹{confirmedAmountPaid?.toLocaleString?.('en-IN') || confirmedAmountPaid} Paid</span>
          </div>

          <h2
            style={{
              fontSize: '1.7rem',
              fontFamily: '"Cormorant Garamond", Georgia, serif',
              fontWeight: 700,
              color: 'var(--text)',
              margin: '0 0 6px',
              lineHeight: 1.15,
            }}
          >
            Order Confirmed!
          </h2>

          <p style={{ color: 'var(--text-secondary)', fontSize: '0.86rem', lineHeight: 1.5, margin: '0 0 14px' }}>
            Thank you for shopping with PrettyGlitz. Our artisans are preparing your order.
            {confirmedPaymentId && (
              <span style={{ display: 'block', marginTop: 4, fontSize: '0.74rem', color: 'var(--text-muted)' }}>
                Payment Ref: <span style={{ fontFamily: 'monospace', color: 'var(--text-secondary)' }}>{confirmedPaymentId}</span>
              </span>
            )}
          </p>

          {/* Single Combined WhatsApp & Device Alert Box */}
          <div
            style={{
              background: isDark ? 'rgba(196, 56, 108, 0.1)' : '#FDF4F7',
              border: '1px solid rgba(196, 56, 108, 0.2)',
              borderRadius: 14,
              padding: '12px 14px',
              marginBottom: 18,
              textAlign: 'left',
              display: 'flex',
              alignItems: 'center',
              gap: 12,
            }}
          >
            <div
              style={{
                width: 36,
                height: 36,
                borderRadius: 10,
                background: 'rgba(196, 56, 108, 0.14)',
                color: 'var(--accent, #C4386C)',
                display: 'flex',
                alignItems: 'center',
                justifyContent: 'center',
                flexShrink: 0,
              }}
            >
              <BellRing size={18} />
            </div>
            <div style={{ flex: 1, minWidth: 0 }}>
              <div style={{ fontSize: '0.8rem', fontWeight: 700, color: 'var(--text)' }}>
                {pushStatus === 'granted' ? 'WhatsApp & Live Alerts Active' : 'WhatsApp & Dispatch Updates'}
              </div>
              <div style={{ fontSize: '0.75rem', color: 'var(--text-secondary)', lineHeight: 1.4, marginTop: 2 }}>
                {pushStatus === 'granted'
                  ? 'Order confirmation and dispatch tracking updates will arrive on your WhatsApp and this device.'
                  : 'Confirmation is sent on WhatsApp. Enable alerts for instant dispatch tracking on this device.'}
              </div>
            </div>
            {pushStatus !== 'granted' && (
              <button
                type="button"
                onClick={async () => {
                  setPushEnabling(true);
                  try {
                    const { requestCustomerNotificationPermission } = await import('../firebase');
                    const res = await requestCustomerNotificationPermission({
                      mobile: formData.mobile,
                      orderId: createdOrderId,
                    });
                    if (res.success) {
                      setPushStatus('granted');
                    }
                  } catch (e) {
                    console.error(e);
                  } finally {
                    setPushEnabling(false);
                  }
                }}
                disabled={pushEnabling}
                style={{
                  padding: '7px 12px',
                  borderRadius: 999,
                  background: 'var(--accent-gradient, linear-gradient(135deg, #C4386C, #8A2BE2))',
                  color: '#FFFFFF',
                  fontWeight: 700,
                  fontSize: '0.74rem',
                  border: 'none',
                  cursor: pushEnabling ? 'not-allowed' : 'pointer',
                  whiteSpace: 'nowrap',
                  flexShrink: 0,
                }}
              >
                {pushEnabling ? 'Enabling...' : 'Enable'}
              </button>
            )}
          </div>

          <div style={{ display: 'flex', flexDirection: 'column', gap: 9 }}>
            <Link
              to={createdOrderId ? `/orders/${encodeURIComponent(createdOrderId)}` : '/account'}
              style={{
                width: '100%',
                padding: '12px',
                borderRadius: 999,
                background: 'var(--accent-gradient, linear-gradient(135deg, #C4386C, #8A2BE2))',
                color: '#FFFFFF',
                fontWeight: 700,
                fontSize: '0.86rem',
                textDecoration: 'none',
                display: 'flex',
                alignItems: 'center',
                justifyContent: 'center',
                gap: 8,
                boxShadow: '0 6px 20px rgba(196, 56, 108, 0.28)',
              }}
            >
              <Truck size={15} />
              <span>View Order Details</span>
            </Link>

            <button
              type="button"
              onClick={() => navigate('/collections')}
              style={{
                width: '100%',
                padding: '10px',
                borderRadius: 999,
                background: 'transparent',
                color: 'var(--text-secondary)',
                fontWeight: 600,
                fontSize: '0.82rem',
                border: '1px solid var(--border)',
                cursor: 'pointer',
              }}
            >
              Continue Shopping
            </button>
          </div>
        </motion.div>
      </div>
    );
  }

  return (
    <div className="checkout-page" style={{ paddingBottom: 22 }}>
      <div className="app-page-container" style={{ maxWidth: 1140, margin: '0 auto' }}>

        {/* Minimal Hero Header matching Cart & Order Details */}
        <div
          style={{
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'space-between',
            flexWrap: 'wrap',
            gap: 10,
            marginBottom: 14,
            borderBottom: '1px solid var(--border)',
            paddingBottom: 10,
          }}
        >
          <div style={{ display: 'flex', alignItems: 'center', gap: 10 }}>
            <button
              type="button"
              onClick={() => goBackInApp(navigate, '/cart')}
              aria-label="Go back"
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
                flexShrink: 0,
              }}
            >
              <ArrowLeft size={16} />
            </button>
            <div>
              <h1 style={{ fontSize: 'clamp(1.22rem, 3vw, 1.5rem)', fontFamily: '"Cormorant Garamond", Georgia, serif', fontWeight: 700, color: 'var(--text)', margin: 0, lineHeight: 1.15 }}>
                Secure Checkout
              </h1>
              <div style={{ fontSize: '0.74rem', color: 'var(--text-secondary)', marginTop: 1 }}>
                {validCartItems.length} item{validCartItems.length !== 1 ? 's' : ''} &bull; ₹{totalPayableAmount.toLocaleString('en-IN')}
              </div>
            </div>
          </div>

          <div
            style={{
              display: 'inline-flex',
              alignItems: 'center',
              gap: 5,
              padding: '4px 10px',
              borderRadius: 999,
              background: isDark ? 'rgba(16, 185, 129, 0.1)' : 'rgba(16, 185, 129, 0.08)',
              border: '1px solid rgba(16, 185, 129, 0.25)',
              color: '#10B981',
              fontSize: '0.72rem',
              fontWeight: 700,
            }}
          >
            <ShieldCheck size={14} />
            <span>256-bit Secure</span>
          </div>
        </div>

        {/* Compact Progress Strip */}
        <div
          style={{
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'space-between',
            maxWidth: 520,
            margin: '0 auto 14px',
            background: isDark ? 'rgba(255, 255, 255, 0.025)' : '#FAF6F2',
            border: '1px solid var(--border)',
            padding: '10px 18px',
            borderRadius: 12,
          }}
        >
          <div style={{ display: 'flex', alignItems: 'center', gap: 7 }}>
            <div style={{ width: 22, height: 22, borderRadius: '50%', background: 'var(--accent)', color: '#FFFFFF', display: 'flex', alignItems: 'center', justifyContent: 'center', fontWeight: 700, fontSize: '0.72rem' }}>1</div>
            <span style={{ fontSize: '0.72rem', fontWeight: 700, color: 'var(--text)', textTransform: 'uppercase', letterSpacing: '0.04em' }}>Details</span>
          </div>
          <div style={{ flex: 1, height: 1.5, background: 'var(--border-strong)', margin: '0 10px' }} />
          <div style={{ display: 'flex', alignItems: 'center', gap: 7 }}>
            <div style={{ width: 22, height: 22, borderRadius: '50%', background: isDark ? 'var(--bg-card)' : '#FFFFFF', border: '1.5px solid var(--border-strong)', color: 'var(--text-muted)', display: 'flex', alignItems: 'center', justifyContent: 'center', fontWeight: 700, fontSize: '0.72rem' }}>2</div>
            <span style={{ fontSize: '0.72rem', fontWeight: 600, color: 'var(--text-muted)', textTransform: 'uppercase', letterSpacing: '0.04em' }}>Payment</span>
          </div>
          <div style={{ flex: 1, height: 1.5, background: 'var(--border-strong)', margin: '0 10px' }} />
          <div style={{ display: 'flex', alignItems: 'center', gap: 7 }}>
            <div style={{ width: 22, height: 22, borderRadius: '50%', background: isDark ? 'var(--bg-card)' : '#FFFFFF', border: '1.5px solid var(--border-strong)', color: 'var(--text-muted)', display: 'flex', alignItems: 'center', justifyContent: 'center', fontWeight: 700, fontSize: '0.72rem' }}>3</div>
            <span style={{ fontSize: '0.72rem', fontWeight: 600, color: 'var(--text-muted)', textTransform: 'uppercase', letterSpacing: '0.04em' }}>Done</span>
          </div>
        </div>

        <div style={{ display: 'flex', flexWrap: 'wrap', gap: 16, alignItems: 'flex-start' }}>

          <div style={{ flex: '1 1 560px' }}>
            {errorMessage && (
              <div
                style={{
                  background: 'rgba(239, 68, 68, 0.1)',
                  border: '1px solid rgba(239, 68, 68, 0.3)',
                  borderRadius: 12,
                  padding: '12px 14px',
                  marginBottom: 14,
                  color: '#EF4444',
                  fontSize: '0.82rem',
                  lineHeight: 1.45,
                  display: 'flex',
                  alignItems: 'flex-start',
                  gap: 10,
                }}
              >
                <AlertCircle size={18} style={{ flexShrink: 0, marginTop: 2 }} />
                <div style={{ flex: 1 }}>
                  <div style={{ fontWeight: 700, marginBottom: 2 }}>Action Needed</div>
                  <div>{errorMessage}</div>
                </div>
              </div>
            )}

            <form id="checkout-form" onSubmit={handlePayAndPlaceOrder} style={{ display: 'flex', flexDirection: 'column', gap: 14 }}>

              {/* ── Scenario A: Customer has saved addresses ───────────────────────── */}
              {user && addresses.length > 0 ? (
                <div style={{ background: isDark ? 'var(--bg-card)' : '#FFFFFF', borderRadius: 16, border: `1px solid var(--border)`, padding: '16px 18px' }}>
                  <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', marginBottom: 14, flexWrap: 'wrap', gap: 10, borderBottom: `1px solid var(--border)`, paddingBottom: 12 }}>
                    <div style={{ display: 'flex', alignItems: 'center', gap: 10 }}>
                      <div
                        style={{
                          width: 32,
                          height: 32,
                          borderRadius: 9,
                          background: 'rgba(196, 56, 108, 0.12)',
                          display: 'flex',
                          alignItems: 'center',
                          justifyContent: 'center',
                          color: 'var(--accent)',
                        }}
                      >
                        <MapPin size={16} />
                      </div>
                      <div>
                        <h2 style={{ fontSize: '0.95rem', fontWeight: 700, color: 'var(--text)', margin: 0 }}>
                          Delivery Address
                        </h2>
                        <span style={{ fontSize: '0.73rem', color: 'var(--text-secondary)' }}>
                          Choose where we should ship your parcel
                        </span>
                      </div>
                    </div>

                    <button
                      type="button"
                      onClick={handleOpenAddAddress}
                      style={{
                        display: 'inline-flex',
                        alignItems: 'center',
                        gap: 5,
                        padding: '6px 12px',
                        borderRadius: 999,
                        background: 'var(--accent-gradient, linear-gradient(135deg, #C4386C, #8A2BE2))',
                        color: '#FFFFFF',
                        border: 'none',
                        fontSize: '0.76rem',
                        fontWeight: 700,
                        cursor: 'pointer',
                      }}
                    >
                      <Plus size={13} /> Add Address
                    </button>
                  </div>

                  {/* List of saved addresses with radio selection */}
                  {loadingAddresses ? (
                    <div style={{ padding: '16px', textAlign: 'center', color: 'var(--text-secondary)', fontSize: '0.84rem' }}>
                      Loading saved addresses...
                    </div>
                  ) : (
                    <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(250px, 1fr))', gap: 10 }}>
                      {addresses.map((addr) => (
                        <AddressCard
                          key={addr._id}
                          address={addr}
                          selectable={true}
                          compact={true}
                          showDefaultBadge={addresses.length > 1}
                          isSelected={selectedAddressId === addr._id}
                          onSelect={handleSelectAddress}
                          onEdit={handleOpenEditAddress}
                          onSetDefault={handleSetDefaultAddress}
                        />
                      ))}
                    </div>
                  )}

                  {/* Only show error + edit prompt when selected Indian address has an invalid PIN code */}
                  {!isInternationalOrder && selectedAddressId && !shippingInfo.loading && shippingInfo.valid === false && (
                    <div
                      style={{
                        marginTop: 12,
                        padding: '10px 14px',
                        borderRadius: 10,
                        background: 'rgba(239, 68, 68, 0.08)',
                        border: '1px solid rgba(239, 68, 68, 0.28)',
                        color: '#EF4444',
                        fontSize: '0.78rem',
                        fontWeight: 600,
                        display: 'flex',
                        alignItems: 'center',
                        justifyContent: 'space-between',
                        flexWrap: 'wrap',
                        gap: 8,
                      }}
                    >
                      <span style={{ display: 'inline-flex', alignItems: 'center', gap: 7 }}>
                        <AlertCircle size={15} style={{ flexShrink: 0 }} />
                        <span>{shippingInfo.error || 'Invalid PIN code on this address.'}</span>
                      </span>
                      <button
                        type="button"
                        onClick={() => {
                          const cur = addresses.find((a) => a._id === selectedAddressId);
                          if (cur) handleOpenEditAddress(cur);
                        }}
                        style={{
                          display: 'inline-flex',
                          alignItems: 'center',
                          gap: 4,
                          background: '#EF4444',
                          color: '#FFFFFF',
                          border: 'none',
                          borderRadius: 999,
                          padding: '4px 10px',
                          fontSize: '0.72rem',
                          fontWeight: 700,
                          cursor: 'pointer',
                        }}
                      >
                        <Edit2 size={11} /> Edit PIN Code
                      </button>
                    </div>
                  )}

                  {/* Additional Notes */}
                  <div style={{ marginTop: 14 }}>
                    <label style={{ display: 'block', fontSize: '0.72rem', fontWeight: 700, color: 'var(--text-secondary)', textTransform: 'uppercase', letterSpacing: '0.07em', marginBottom: 6 }}>
                      Delivery Notes <span style={{ textTransform: 'none', fontWeight: 400, opacity: 0.7 }}>(Optional)</span>
                    </label>
                    <input
                      type="text"
                      name="notes"
                      value={formData.notes}
                      onChange={handleChange}
                      placeholder="e.g. Ring doorbell, leave with security..."
                      style={{ ...inputStyle, padding: '11px 14px', fontSize: '0.86rem' }}
                      onFocus={(e) => (e.target.style.borderColor = 'var(--accent)')}
                      onBlur={(e) => (e.target.style.borderColor = 'var(--border-strong)')}
                    />
                  </div>
                </div>
              ) : (
                /* ── Scenario B: New customer / no saved addresses (Single unified card) ─── */
                <div style={{ background: isDark ? 'var(--bg-card)' : '#FFFFFF', borderRadius: 16, border: `1px solid var(--border)`, overflow: 'visible' }}>
                  <div style={{ padding: '16px 18px' }}>
                    <h2 style={{ fontSize: '0.94rem', fontWeight: 700, color: 'var(--text)', margin: '0 0 12px' }}>
                      Recipient Details
                    </h2>
                    <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
                      <div>
                        <label style={{ display: 'block', fontSize: '0.72rem', fontWeight: 700, color: 'var(--text-secondary)', textTransform: 'uppercase', letterSpacing: '0.06em', marginBottom: 5 }}>Recipient Name *</label>
                        <input
                          type="text"
                          name="name"
                          required
                          placeholder="e.g. Priya Lakshmi"
                          value={formData.name}
                          onChange={handleChange}
                          style={{ ...inputStyle, padding: '11px 14px', fontSize: '0.86rem' }}
                          onFocus={(e) => (e.target.style.borderColor = 'var(--accent)')}
                          onBlur={(e) => (e.target.style.borderColor = 'var(--border-strong)')}
                        />
                      </div>
                      <div>
                        <label style={{ display: 'block', fontSize: '0.72rem', fontWeight: 700, color: 'var(--text-secondary)', textTransform: 'uppercase', letterSpacing: '0.06em', marginBottom: 5 }}>Mobile Number *</label>
                        <input
                          type="tel"
                          name="mobile"
                          required
                          placeholder={isInternationalOrder ? '+1 415 555 2671' : '10-digit mobile number'}
                          value={formData.mobile}
                          onChange={handleChange}
                          style={{ ...inputStyle, padding: '11px 14px', fontSize: '0.86rem' }}
                          onFocus={(e) => (e.target.style.borderColor = 'var(--accent)')}
                          onBlur={(e) => (e.target.style.borderColor = 'var(--border-strong)')}
                        />
                      </div>
                    </div>
                  </div>

                  <div style={{ padding: '16px 18px', borderTop: '1px solid var(--border)' }}>
                    <h2 style={{ fontSize: '0.94rem', fontWeight: 700, color: 'var(--text)', margin: '0 0 12px' }}>
                      Delivery Address
                    </h2>
                    <div style={{ display: 'flex', flexDirection: 'column', gap: 12 }}>
                      <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
                        <div>
                          <label style={{ display: 'block', fontSize: '0.72rem', fontWeight: 700, color: 'var(--text-secondary)', textTransform: 'uppercase', letterSpacing: '0.06em', marginBottom: 5 }}>Country *</label>
                          <CountrySelectField
                            value={formData.country}
                            onChange={(selectedCountry) =>
                              handleChange({ target: { name: 'country', value: selectedCountry } })
                            }
                            inputStyle={{ ...inputStyle, padding: '11px 14px', fontSize: '0.86rem' }}
                          />
                        </div>
                        {isInternationalOrder && (
                          <div>
                            <label style={{ display: 'block', fontSize: '0.72rem', fontWeight: 700, color: 'var(--text-secondary)', textTransform: 'uppercase', letterSpacing: '0.06em', marginBottom: 5 }}>State / Province</label>
                            <input
                              type="text"
                              name="state"
                              placeholder="e.g. California, Dubai"
                              value={formData.state}
                              onChange={handleChange}
                              style={{ ...inputStyle, padding: '11px 14px', fontSize: '0.86rem' }}
                              onFocus={(e) => (e.target.style.borderColor = 'var(--accent)')}
                              onBlur={(e) => (e.target.style.borderColor = 'var(--border-strong)')}
                            />
                          </div>
                        )}
                      </div>

                      <div>
                        <label style={{ display: 'block', fontSize: '0.72rem', fontWeight: 700, color: 'var(--text-secondary)', textTransform: 'uppercase', letterSpacing: '0.06em', marginBottom: 5 }}>
                          House / Flat / Street / Landmark *
                        </label>
                        <textarea
                          name="address"
                          required
                          rows="2"
                          placeholder="Flat/House No, Building, Street, Landmark"
                          value={formData.address}
                          onChange={handleChange}
                          style={{ ...inputStyle, padding: '11px 14px', fontSize: '0.86rem', resize: 'vertical' }}
                          onFocus={(e) => (e.target.style.borderColor = 'var(--accent)')}
                          onBlur={(e) => (e.target.style.borderColor = 'var(--border-strong)')}
                        />
                      </div>

                      <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
                        <div>
                          <label style={{ display: 'block', fontSize: '0.72rem', fontWeight: 700, color: 'var(--text-secondary)', textTransform: 'uppercase', letterSpacing: '0.06em', marginBottom: 5 }}>City / Town *</label>
                          <input
                            type="text"
                            name="city"
                            required
                            placeholder={isInternationalOrder ? 'e.g. New York' : 'e.g. Chennai'}
                            value={formData.city}
                            onChange={handleChange}
                            style={{ ...inputStyle, padding: '11px 14px', fontSize: '0.86rem' }}
                            onFocus={(e) => (e.target.style.borderColor = 'var(--accent)')}
                            onBlur={(e) => (e.target.style.borderColor = 'var(--border-strong)')}
                          />
                        </div>
                        <div>
                          <label style={{ display: 'block', fontSize: '0.72rem', fontWeight: 700, color: 'var(--text-secondary)', textTransform: 'uppercase', letterSpacing: '0.06em', marginBottom: 5 }}>
                            {isInternationalOrder ? 'Postal / ZIP Code (Optional)' : 'PIN Code *'}
                          </label>
                          <input
                            type="text"
                            name="pincode"
                            required={!isInternationalOrder}
                            maxLength={isInternationalOrder ? 12 : 6}
                            placeholder={isInternationalOrder ? 'ZIP / Postal code (if applicable)' : '6-digit Indian PIN code'}
                            value={formData.pincode}
                            onChange={handleChange}
                            style={{
                              ...inputStyle,
                              padding: '11px 14px',
                              fontSize: '0.86rem',
                              borderColor: !isInternationalOrder && shippingInfo.valid === false ? '#EF4444' : 'var(--border-strong)',
                            }}
                            onFocus={(e) => (e.target.style.borderColor = !isInternationalOrder && shippingInfo.valid === false ? '#EF4444' : 'var(--accent)')}
                            onBlur={(e) => (e.target.style.borderColor = !isInternationalOrder && shippingInfo.valid === false ? '#EF4444' : 'var(--border-strong)')}
                          />
                        </div>
                      </div>

                      {/* Only display error notice if Indian PIN code failed India Post validation */}
                      {!isInternationalOrder && formData.pincode?.replace(/\D/g, '').length === 6 && !shippingInfo.loading && shippingInfo.valid === false && (
                        <div
                          style={{
                            padding: '9px 12px',
                            borderRadius: 9,
                            fontSize: '0.78rem',
                            fontWeight: 600,
                            display: 'flex',
                            alignItems: 'center',
                            gap: 8,
                            background: 'rgba(239, 68, 68, 0.08)',
                            border: '1px solid rgba(239, 68, 68, 0.28)',
                            color: '#EF4444',
                          }}
                        >
                          <AlertCircle size={15} style={{ flexShrink: 0 }} />
                          <span>{shippingInfo.error || 'Invalid PIN code. Please edit and enter a valid 6-digit Indian PIN code.'}</span>
                        </div>
                      )}

                      {user && (
                        <div style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
                          <label style={{ display: 'flex', alignItems: 'center', gap: 8, cursor: 'pointer', userSelect: 'none' }}>
                            <input
                              type="checkbox"
                              checked={saveAddressToProfile}
                              onChange={(e) => setSaveAddressToProfile(e.target.checked)}
                              style={{ width: 16, height: 16, accentColor: 'var(--accent)' }}
                            />
                            <span style={{ fontSize: '0.82rem', color: 'var(--text)', fontWeight: 600 }}>
                              Save this address to my profile
                            </span>
                          </label>
                        </div>
                      )}

                      <div>
                        <label style={{ display: 'block', fontSize: '0.72rem', fontWeight: 700, color: 'var(--text-secondary)', textTransform: 'uppercase', letterSpacing: '0.06em', marginBottom: 5 }}>
                          Delivery Notes <span style={{ textTransform: 'none', fontWeight: 400, opacity: 0.7 }}>(Optional)</span>
                        </label>
                        <input
                          type="text"
                          name="notes"
                          value={formData.notes}
                          onChange={handleChange}
                          placeholder="Any specific delivery instructions..."
                          style={{ ...inputStyle, padding: '11px 14px', fontSize: '0.86rem' }}
                          onFocus={(e) => (e.target.style.borderColor = 'var(--accent)')}
                          onBlur={(e) => (e.target.style.borderColor = 'var(--border-strong)')}
                        />
                      </div>
                    </div>
                  </div>
                </div>
              )}

            </form>
          </div>

          <div style={{ flex: '1 1 320px', maxWidth: 420 }}>
            <div style={{ background: isDark ? 'var(--bg-card)' : '#FFFFFF', borderRadius: 16, border: '1px solid var(--border)', padding: '16px 18px', position: 'sticky', top: 94 }}>
              <h2 style={{ fontSize: '0.9rem', fontWeight: 700, color: 'var(--text)', textTransform: 'uppercase', letterSpacing: '0.07em', margin: '0 0 10px', borderBottom: '1px solid var(--border)', paddingBottom: 8 }}>Order Summary</h2>

              <ul style={{ listStyle: 'none', padding: 0, margin: '0 0 14px', maxHeight: '35vh', overflowY: 'auto' }} className="no-scrollbar">
                {validCartItems.map((item, idx) => (
                  <li key={idx} style={{ display: 'flex', gap: 12, padding: '10px 0', alignItems: 'center', borderBottom: idx === validCartItems.length - 1 ? 'none' : '1px solid var(--border)' }}>
                    <div style={{ width: 48, height: 48, borderRadius: 6, background: 'var(--bg-secondary)', overflow: 'hidden', flexShrink: 0, display: 'flex', alignItems: 'center', justifyContent: 'center' }}>
                      <img
                        src={item.product.images?.[0] ? optimizeImageUrl(item.product.images[0].url, 400) : logoImg}
                        alt={formatProductName(item.product.name)}
                        loading="lazy"
                        onError={(e) => {
                          e.currentTarget.onerror = null;
                          e.currentTarget.src = logoImg;
                          e.currentTarget.style.objectFit = 'contain';
                          e.currentTarget.style.padding = '4px';
                        }}
                        style={{
                          width: '100%',
                          height: '100%',
                          objectFit: item.product.images?.[0] ? 'cover' : 'contain',
                          padding: item.product.images?.[0] ? 0 : '4px',
                        }}
                      />
                    </div>
                    <div style={{ flex: 1, minWidth: 0 }}>
                      <h4 style={{ fontSize: '0.94rem', fontWeight: 600, color: 'var(--text)', margin: '0 0 3px', whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis' }}>{formatProductName(item.product.name)}</h4>
                      {(item.colorName || item.size) && (
                        <p style={{ fontSize: '0.8rem', color: 'var(--text-secondary)', margin: '0 0 2px' }}>
                          {[item.colorName, item.size ? `Size: ${item.size}` : null].filter(Boolean).join(' • ')}
                        </p>
                      )}
                      <p style={{ fontSize: '0.8rem', color: 'var(--text-secondary)', margin: 0 }}>Qty: {item.quantity}</p>
                    </div>
                    <div style={{ fontSize: '0.96rem', fontWeight: 700, color: 'var(--text)', flexShrink: 0 }}>
                      ₹{(resolveCartItemPricing(item.product, item).price || item.price || item.product?.price || 0) * item.quantity}
                    </div>
                  </li>
                ))}
              </ul>

              <div style={{ borderTop: '1px solid var(--border)', paddingTop: 12, marginBottom: 8, display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
                <span style={{ fontSize: '0.84rem', fontWeight: 600, color: 'var(--text-secondary)' }}>Subtotal</span>
                <span style={{ fontSize: '0.98rem', fontWeight: 700, color: 'var(--text)', fontFamily: 'Outfit, sans-serif' }}>₹{subtotalAmount}</span>
              </div>
              <div style={{ marginBottom: 12, display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: 8 }}>
                <span style={{ fontSize: '0.84rem', fontWeight: 600, color: 'var(--text-secondary)' }}>
                  Shipping{!isInternationalOrder && shippingInfo.valid && shippingInfo.state ? ` (${shippingInfo.state})` : isInternationalOrder && formData.country?.trim() ? ` (${formData.country.trim()})` : ''}
                </span>
                {isInternationalOrder ? (
                  <span style={{ fontSize: '0.82rem', fontWeight: 700, color: isDark ? '#FBBF24' : '#B45309', textAlign: 'right' }}>
                    Calculated on WhatsApp
                  </span>
                ) : shippingInfo.loading ? (
                  <span style={{ fontSize: '0.78rem', fontWeight: 600, color: 'var(--text-secondary)' }}>Calculating...</span>
                ) : shippingInfo.valid ? (
                  <span style={{ fontSize: '0.95rem', fontWeight: 700, color: 'var(--text)', fontFamily: 'Outfit, sans-serif' }}>₹{effectiveShipping}</span>
                ) : shippingInfo.valid === false ? (
                  <span style={{ fontSize: '0.78rem', fontWeight: 700, color: '#EF4444' }}>Invalid PIN</span>
                ) : (
                  <span style={{ fontSize: '0.76rem', fontWeight: 600, color: 'var(--text-muted)' }}>Enter 6-digit PIN</span>
                )}
              </div>
              <div style={{ borderTop: '1px solid var(--border)', paddingTop: 10, marginBottom: 14, display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
                <span style={{ fontSize: '0.92rem', fontWeight: 700, color: 'var(--text)' }}>Total Payable</span>
                <span style={{ fontSize: '1.15rem', fontWeight: 800, color: 'var(--accent, #C4386C)', fontFamily: 'Outfit, sans-serif' }}>₹{totalPayableAmount}</span>
              </div>

              {isInternationalOrder && (
                <div
                  style={{
                    marginBottom: 14,
                    padding: '11px 12px',
                    borderRadius: 12,
                    background: isDark ? 'rgba(245, 158, 11, 0.08)' : '#FFFBEB',
                    border: '1px solid rgba(245, 158, 11, 0.35)',
                  }}
                >
                  <p style={{ margin: '0 0 9px', fontSize: '0.76rem', lineHeight: 1.48, color: isDark ? '#FDE68A' : '#92400E', fontWeight: 500 }}>
                    <strong>Note:</strong> International shipping charges vary according to the country, order quantity, package weight, etc., and will be calculated &amp; shared on WhatsApp after placing your order.
                  </p>
                  <label style={{ display: 'flex', alignItems: 'flex-start', gap: 8, cursor: 'pointer', userSelect: 'none' }}>
                    <input
                      type="checkbox"
                      checked={intlShippingAgreed}
                      onChange={(e) => setIntlShippingAgreed(e.target.checked)}
                      style={{ width: 16, height: 16, marginTop: 2, accentColor: 'var(--accent)', flexShrink: 0, cursor: 'pointer' }}
                    />
                    <span style={{ fontSize: '0.78rem', fontWeight: 700, color: 'var(--text)', lineHeight: 1.4 }}>
                      I acknowledge that international shipping charges will be shared separately via WhatsApp and agree to proceed with my order.
                    </span>
                  </label>
                </div>
              )}

              <button
                type="submit" form="checkout-form"
                disabled={submitting || verifyingPayment || (isInternationalOrder && !intlShippingAgreed)}
                style={{
                  width: '100%', padding: '13px 18px',
                  background: 'var(--accent-gradient, linear-gradient(135deg, #C4386C, #8A2BE2))',
                  color: 'white', border: 'none', borderRadius: 10,
                  fontSize: '0.86rem', fontWeight: 700, textTransform: 'uppercase', letterSpacing: '0.07em',
                  cursor: submitting || verifyingPayment || (isInternationalOrder && !intlShippingAgreed) ? 'not-allowed' : 'pointer',
                  opacity: submitting || verifyingPayment || shippingInfo.loading || (!isInternationalOrder && shippingInfo.valid === false) || (isInternationalOrder && !intlShippingAgreed) ? 0.62 : 1,
                  display: 'flex', alignItems: 'center', justifyContent: 'center', gap: 8, transition: 'transform 0.2s, box-shadow 0.2s',
                  boxShadow: '0 8px 24px rgba(196, 56, 108, 0.34)',
                }}
              >
                {verifyingPayment ? (
                  <>
                    <RefreshCw size={15} className="spin" />
                    <span>Verifying Payment...</span>
                  </>
                ) : submitting ? (
                  <>
                    <RefreshCw size={15} className="spin" />
                    <span>Opening Payment Gateway...</span>
                  </>
                ) : (
                  <>
                    <Lock size={15} />
                    <span>Proceed to Pay ₹{totalPayableAmount}</span>
                  </>
                )}
              </button>

              <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'center', gap: 6, marginTop: 12, fontSize: '0.73rem', color: 'var(--text-muted)' }}>
                <CreditCard size={13} />
                UPI, Cards, NetBanking &amp; Wallets supported
              </div>
            </div>
          </div>

        </div>
      </div>

      {/* Dev/Test Payment Simulator Modal (shown only when Razorpay credentials are not yet set in backend .env) */}
      {testPaymentSession && (
        <div
          style={{
            position: 'fixed',
            inset: 0,
            zIndex: 9999,
            background: 'rgba(10, 8, 14, 0.72)',
            backdropFilter: 'blur(6px)',
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'center',
            padding: 16,
          }}
        >
          <div
            style={{
              width: '100%',
              maxWidth: 420,
              background: 'var(--bg-card)',
              borderRadius: 20,
              border: '1px solid var(--border-strong)',
              padding: '26px 24px',
              boxShadow: '0 24px 60px rgba(0, 0, 0, 0.35)',
              textAlign: 'center',
            }}
          >
            <div style={{ width: 52, height: 52, borderRadius: 14, background: 'rgba(196, 56, 108, 0.12)', color: 'var(--accent)', display: 'flex', alignItems: 'center', justifyContent: 'center', margin: '0 auto 14px' }}>
              <CreditCard size={26} />
            </div>
            <h3 style={{ margin: '0 0 6px', fontSize: '1.25rem', fontFamily: '"Cormorant Garamond", Georgia, serif', fontWeight: 700, color: 'var(--text)' }}>
              Test Payment Checkout
            </h3>
            <p style={{ margin: '0 0 16px', fontSize: '0.82rem', color: 'var(--text-secondary)', lineHeight: 1.5 }}>
              Razorpay keys are not set in <code style={{ fontSize: '0.78rem' }}>backend/.env</code> yet, so payment runs in Test Simulation Mode. Amount verified by server: <strong>₹{testPaymentSession.amountRupees}</strong>
            </p>
            <div style={{ display: 'flex', flexDirection: 'column', gap: 10 }}>
              <button
                type="button"
                disabled={verifyingPayment}
                onClick={() => handleTestPaymentDecision(true)}
                style={{
                  padding: '12px 16px',
                  borderRadius: 10,
                  border: 'none',
                  background: '#10B981',
                  color: '#FFFFFF',
                  fontWeight: 700,
                  fontSize: '0.86rem',
                  cursor: 'pointer',
                }}
              >
                {verifyingPayment ? 'Confirming Order...' : 'Simulate Payment Success'}
              </button>
              <button
                type="button"
                disabled={verifyingPayment}
                onClick={() => handleTestPaymentDecision(false)}
                style={{
                  padding: '10px 16px',
                  borderRadius: 10,
                  border: '1px solid rgba(239, 68, 68, 0.35)',
                  background: 'rgba(239, 68, 68, 0.08)',
                  color: '#EF4444',
                  fontWeight: 600,
                  fontSize: '0.82rem',
                  cursor: 'pointer',
                }}
              >
                Simulate Payment Failed
              </button>
              <button
                type="button"
                disabled={verifyingPayment}
                onClick={() => setTestPaymentSession(null)}
                style={{
                  padding: '8px 14px',
                  borderRadius: 10,
                  border: '1px solid var(--border)',
                  background: 'transparent',
                  color: 'var(--text-secondary)',
                  fontWeight: 600,
                  fontSize: '0.8rem',
                  cursor: 'pointer',
                }}
              >
                Cancel
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Address Add / Edit Modal */}
      <AddressModal
        isOpen={isAddressModalOpen}
        onClose={() => setIsAddressModalOpen(false)}
        initialData={editingAddress}
        onSaved={handleAddressSaved}
        isCustomerLoggedIn={Boolean(user)}
        existingAddressCount={addresses.length}
      />
    </div>
  );
};

export default Checkout;
