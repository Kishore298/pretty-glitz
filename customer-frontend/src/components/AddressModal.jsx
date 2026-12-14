import React, { useState, useEffect, useRef } from 'react';
import { motion, AnimatePresence } from 'framer-motion';
import { X, MapPin, Check, AlertCircle, ChevronDown } from 'lucide-react';
import { useTheme } from '../context/ThemeContext';
import api from '../utils/api';
import { isIndiaCountry, validateCheckoutPhone } from '../utils/countryPhoneHelper';
import CountrySelectField from './CountrySelectField';

const INDIAN_STATES = [
  'Andaman and Nicobar Islands',
  'Andhra Pradesh',
  'Arunachal Pradesh',
  'Assam',
  'Bihar',
  'Chandigarh',
  'Chhattisgarh',
  'Dadra and Nagar Haveli and Daman and Diu',
  'Delhi',
  'Goa',
  'Gujarat',
  'Haryana',
  'Himachal Pradesh',
  'Jammu and Kashmir',
  'Jharkhand',
  'Karnataka',
  'Kerala',
  'Ladakh',
  'Lakshadweep',
  'Madhya Pradesh',
  'Maharashtra',
  'Manipur',
  'Meghalaya',
  'Mizoram',
  'Nagaland',
  'Odisha',
  'Puducherry',
  'Punjab',
  'Rajasthan',
  'Sikkim',
  'Tamil Nadu',
  'Telangana',
  'Tripura',
  'Uttar Pradesh',
  'Uttarakhand',
  'West Bengal',
];

const AddressModal = ({
  isOpen,
  onClose,
  initialData = null,
  onSaved,
  isCustomerLoggedIn = true,
  existingAddressCount = 0,
}) => {
  const { isDark } = useTheme();

  const [formData, setFormData] = useState({
    name: '',
    mobile: '',
    addressLine: '',
    city: '',
    state: 'Tamil Nadu',
    country: 'India',
    pincode: '',
    isDefault: false,
  });

  const [loading, setLoading] = useState(false);
  const [error, setError] = useState('');
  const [stateOpen, setStateOpen] = useState(false);
  const stateDropdownRef = useRef(null);

  useEffect(() => {
    if (!stateOpen) return undefined;
    const handleOutsideClick = (e) => {
      if (stateDropdownRef.current && !stateDropdownRef.current.contains(e.target)) {
        setStateOpen(false);
      }
    };
    const handleEsc = (e) => {
      if (e.key === 'Escape') setStateOpen(false);
    };
    document.addEventListener('mousedown', handleOutsideClick);
    document.addEventListener('touchstart', handleOutsideClick);
    document.addEventListener('keydown', handleEsc);
    return () => {
      document.removeEventListener('mousedown', handleOutsideClick);
      document.removeEventListener('touchstart', handleOutsideClick);
      document.removeEventListener('keydown', handleEsc);
    };
  }, [stateOpen]);

  useEffect(() => {
    setStateOpen(false);
    if (initialData) {
      const initCountry = (initialData.country || 'India').trim();
      const initIsIndia = isIndiaCountry(initCountry);
      const normalizedState = initIsIndia
        ? (INDIAN_STATES.includes(initialData.state) ? initialData.state : 'Tamil Nadu')
        : (initialData.state || '');
      setFormData({
        name: initialData.name || '',
        mobile: initialData.mobile || '',
        addressLine: initialData.addressLine || initialData.address || '',
        city: initialData.city || '',
        state: normalizedState,
        country: initCountry,
        pincode: initialData.pincode || '',
        isDefault: Boolean(initialData.isDefault),
      });
    } else {
      setFormData({
        name: '',
        mobile: '',
        addressLine: '',
        city: '',
        state: 'Tamil Nadu',
        country: 'India',
        pincode: '',
        isDefault: false,
      });
    }
    setError('');
  }, [initialData, isOpen]);

  if (!isOpen) return null;

  const isEditing = Boolean(initialData && initialData._id);
  const isIndia = isIndiaCountry(formData.country);
  const showDefaultCheckbox = isEditing ? existingAddressCount > 1 : existingAddressCount > 0;

  const handleChange = (e) => {
    const { name, value, type, checked } = e.target;
    if (name === 'country') {
      const nextIsIndia = isIndiaCountry(value);
      setFormData((prev) => ({
        ...prev,
        country: value,
        state: nextIsIndia
          ? (INDIAN_STATES.includes(prev.state) ? prev.state : 'Tamil Nadu')
          : (prev.state === 'Tamil Nadu' ? '' : prev.state),
      }));
      return;
    }
    setFormData((prev) => ({
      ...prev,
      [name]: type === 'checkbox' ? checked : value,
    }));
  };

  const handleSubmit = async (e) => {
    e.preventDefault();
    setError('');

    // Validations
    if (!formData.name.trim()) {
      setError('Please enter recipient full name');
      return;
    }
    const mobileCheck = validateCheckoutPhone(formData.mobile, formData.country);
    if (!mobileCheck.valid) {
      setError('Please enter a valid contact phone number (include country code for international)');
      return;
    }
    if (!formData.country.trim()) {
      setError('Please enter destination country');
      return;
    }
    if (!formData.addressLine.trim() || formData.addressLine.trim().length < 5) {
      setError('Please provide a complete street address (house/flat no, street, landmark)');
      return;
    }
    if (!formData.city.trim()) {
      setError('Please enter city / town');
      return;
    }
    const cleanPin = isIndia ? formData.pincode.replace(/\D/g, '') : formData.pincode.trim();
    if (isIndia) {
      if (!/^\d{6}$/.test(cleanPin)) {
        setError('Please enter a valid 6-digit Indian PIN code');
        return;
      }
    } else if (cleanPin && !/^[a-zA-Z0-9\s-]{2,12}$/.test(cleanPin)) {
      setError('Please enter a valid postal / ZIP code (2-12 characters) or leave blank');
      return;
    }

    setLoading(true);

    const payload = {
      name: formData.name.trim(),
      mobile: mobileCheck.formatted,
      addressLine: formData.addressLine.trim(),
      city: formData.city.trim(),
      state: formData.state.trim() || (isIndia ? 'Tamil Nadu' : ''),
      country: formData.country.trim() || 'India',
      pincode: cleanPin,
      isDefault: showDefaultCheckbox ? formData.isDefault : (existingAddressCount === 0 ? true : formData.isDefault),
    };

    try {
      if (isCustomerLoggedIn) {
        let res;
        if (isEditing) {
          res = await api.put(`/customer/addresses/${initialData._id}`, payload);
        } else {
          res = await api.post('/customer/addresses', payload);
        }

        if (res.data?.success) {
          if (onSaved) onSaved(res.data.address || payload, res.data.addresses);
          onClose();
        }
      } else {
        // Guest mode fallback (saved locally in storage)
        const localId = isEditing ? initialData._id : 'guest_addr_' + Date.now();
        const savedGuestAddr = { ...payload, _id: localId };
        if (onSaved) onSaved(savedGuestAddr);
        onClose();
      }
    } catch (err) {
      console.error('Error saving address:', err);
      setError(err.response?.data?.message || 'Failed to save address. Please try again.');
    } finally {
      setLoading(false);
    }
  };

  const inputStyle = {
    width: '100%',
    padding: '12px 14px',
    borderRadius: 10,
    background: isDark ? 'rgba(255, 255, 255, 0.05)' : '#FAF8F5',
    border: `1.5px solid var(--border)`,
    color: 'var(--text)',
    fontSize: '0.9rem',
    outline: 'none',
    boxSizing: 'border-box',
    fontFamily: 'inherit',
    transition: 'border-color 0.2s',
  };

  const labelStyle = {
    display: 'block',
    fontSize: '0.74rem',
    fontWeight: 700,
    color: 'var(--text-secondary)',
    textTransform: 'uppercase',
    letterSpacing: '0.06em',
    marginBottom: 6,
  };

  return (
    <AnimatePresence>
      <div
        style={{
          position: 'fixed',
          inset: 0,
          background: 'rgba(0, 0, 0, 0.65)',
          backdropFilter: 'blur(5px)',
          display: 'flex',
          alignItems: 'center',
          justifyContent: 'center',
          zIndex: 1000,
          padding: 10,
        }}
        onClick={onClose}
      >
        <motion.div
          initial={{ opacity: 0, scale: 0.94, y: 16 }}
          animate={{ opacity: 1, scale: 1, y: 0 }}
          exit={{ opacity: 0, scale: 0.94, y: 16 }}
          transition={{ duration: 0.22, ease: 'easeOut' }}
          style={{
            background: isDark ? '#14141E' : '#FFFFFF',
            border: '1px solid var(--border)',
            borderRadius: 20,
            width: '100%',
            maxWidth: 520,
            maxHeight: '92vh',
            overflowY: 'auto',
            boxShadow: '0 24px 60px rgba(0, 0, 0, 0.4)',
            position: 'relative',
          }}
          onClick={(e) => e.stopPropagation()}
        >
          {/* Header */}
          <div
            style={{
              padding: '20px 24px',
              borderBottom: '1px solid var(--border)',
              display: 'flex',
              alignItems: 'center',
              justifyContent: 'space-between',
              position: 'sticky',
              top: 0,
              background: isDark ? '#14141E' : '#FFFFFF',
              zIndex: 2,
            }}
          >
            <div style={{ display: 'flex', alignItems: 'center', gap: 10 }}>
              <div
                style={{
                  width: 36,
                  height: 36,
                  borderRadius: 10,
                  background: 'rgba(196, 56, 108, 0.12)',
                  display: 'flex',
                  alignItems: 'center',
                  justifyContent: 'center',
                  color: 'var(--accent)',
                }}
              >
                <MapPin size={18} />
              </div>
              <div>
                <h3 style={{ margin: 0, fontSize: '1.1rem', fontWeight: 700, color: 'var(--text)' }}>
                  {isEditing ? 'Edit Delivery Address' : 'Add New Delivery Address'}
                </h3>
                <span style={{ fontSize: '0.78rem', color: 'var(--text-secondary)' }}>
                  Accurate details ensure prompt doorstep dispatch
                </span>
              </div>
            </div>

            <button
              type="button"
              onClick={onClose}
              style={{
                background: 'none',
                border: 'none',
                color: 'var(--text-secondary)',
                cursor: 'pointer',
                padding: 6,
                borderRadius: 8,
                display: 'flex',
                alignItems: 'center',
                justifyContent: 'center',
              }}
            >
              <X size={20} />
            </button>
          </div>

          {/* Form */}
          <form onSubmit={handleSubmit} style={{ padding: '20px 18px 24px' }}>
            {error && (
              <div
                style={{
                  background: 'rgba(239, 68, 68, 0.1)',
                  border: '1px solid rgba(239, 68, 68, 0.3)',
                  borderRadius: 10,
                  padding: '10px 14px',
                  color: '#EF4444',
                  fontSize: '0.84rem',
                  display: 'flex',
                  alignItems: 'center',
                  gap: 8,
                  marginBottom: 18,
                }}
              >
                <AlertCircle size={16} style={{ flexShrink: 0 }} />
                <span>{error}</span>
              </div>
            )}

            <div style={{ display: 'flex', flexDirection: 'column', gap: 16 }}>
              {/* Recipient Name & Phone */}
              <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(200px, 1fr))', gap: 14 }}>
                <div>
                  <label style={labelStyle}>Recipient Name *</label>
                  <input
                    type="text"
                    name="name"
                    required
                    placeholder="e.g. Priya Lakshmi"
                    value={formData.name}
                    onChange={handleChange}
                    style={inputStyle}
                  />
                </div>
                <div>
                  <label style={labelStyle}>Contact Mobile *</label>
                  <input
                    type="tel"
                    name="mobile"
                    required
                    placeholder={isIndia ? '10-digit mobile number' : '+1 415 555 2671'}
                    value={formData.mobile}
                    onChange={handleChange}
                    style={inputStyle}
                  />
                </div>
              </div>

              {/* Country Searchable Dropdown */}
              <div>
                <label style={labelStyle}>Country *</label>
                <CountrySelectField
                  value={formData.country}
                  onChange={(selectedCountry) =>
                    handleChange({ target: { name: 'country', value: selectedCountry, type: 'text' } })
                  }
                  inputStyle={inputStyle}
                />
                {!isIndia && (
                  <p style={{ margin: '5px 0 0', fontSize: '0.73rem', color: 'var(--text-secondary)' }}>
                    International shipping charges will be calculated and shared on WhatsApp.
                  </p>
                )}
              </div>

              {/* Complete Address */}
              <div>
                <label style={labelStyle}>House / Flat / Street / Landmark *</label>
                <textarea
                  name="addressLine"
                  required
                  rows="3"
                  placeholder="e.g. Flat 302, Sai Vihar Apartments, 12th Cross, Near Temple"
                  value={formData.addressLine}
                  onChange={handleChange}
                  style={{ ...inputStyle, resize: 'vertical' }}
                />
              </div>

              {/* City & PIN / Postal Code */}
              <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(200px, 1fr))', gap: 14 }}>
                <div>
                  <label style={labelStyle}>City / Town *</label>
                  <input
                    type="text"
                    name="city"
                    required
                    placeholder={isIndia ? 'e.g. Chennai' : 'e.g. New York / Dubai'}
                    value={formData.city}
                    onChange={handleChange}
                    style={inputStyle}
                  />
                </div>
                <div>
                  <label style={labelStyle}>{isIndia ? 'PIN Code *' : 'Postal / ZIP Code (Optional)'}</label>
                  <input
                    type="text"
                    name="pincode"
                    required={isIndia}
                    maxLength={isIndia ? 6 : 12}
                    placeholder={isIndia ? '6 digits' : 'ZIP / Postal code (optional for Gulf)'}
                    value={formData.pincode}
                    onChange={handleChange}
                    style={inputStyle}
                  />
                </div>
              </div>

              {/* State: Indian Dropdown or International Text Input */}
              {isIndia ? (
                <div ref={stateDropdownRef} style={{ position: 'relative' }}>
                  <label style={labelStyle}>State / Union Territory *</label>
                <button
                  type="button"
                  onClick={() => setStateOpen((prev) => !prev)}
                  aria-haspopup="listbox"
                  aria-expanded={stateOpen}
                  style={{
                    ...inputStyle,
                    display: 'flex',
                    alignItems: 'center',
                    justifyContent: 'space-between',
                    gap: 10,
                    textAlign: 'left',
                    cursor: 'pointer',
                    borderColor: stateOpen ? 'var(--accent)' : 'var(--border)',
                    boxShadow: stateOpen ? '0 0 0 3px rgba(196, 56, 108, 0.12)' : 'none',
                  }}
                >
                  <span style={{ overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>
                    {formData.state || 'Select State'}
                  </span>
                  <ChevronDown
                    size={16}
                    style={{
                      flexShrink: 0,
                      color: stateOpen ? 'var(--accent)' : 'var(--text-secondary)',
                      transform: stateOpen ? 'rotate(180deg)' : 'rotate(0deg)',
                      transition: 'transform 0.2s ease, color 0.2s ease',
                    }}
                  />
                </button>

                <AnimatePresence>
                  {stateOpen && (
                    <motion.div
                      role="listbox"
                      initial={{ opacity: 0, y: -6, scale: 0.98 }}
                      animate={{ opacity: 1, y: 0, scale: 1 }}
                      exit={{ opacity: 0, y: -6, scale: 0.98 }}
                      transition={{ duration: 0.15 }}
                      style={{
                        position: 'absolute',
                        left: 0,
                        right: 0,
                        top: 'calc(100% + 6px)',
                        zIndex: 30,
                        background: isDark ? '#1A1A26' : '#FFFFFF',
                        border: '1.5px solid var(--border)',
                        borderRadius: 12,
                        boxShadow: isDark
                          ? '0 18px 40px rgba(0, 0, 0, 0.55)'
                          : '0 16px 36px rgba(26, 17, 24, 0.14)',
                        maxHeight: 220,
                        overflowY: 'auto',
                        padding: 6,
                      }}
                    >
                      {INDIAN_STATES.map((st) => {
                        const isSelected = formData.state === st;
                        return (
                          <button
                            key={st}
                            type="button"
                            role="option"
                            aria-selected={isSelected}
                            onClick={() => {
                              setFormData((prev) => ({ ...prev, state: st }));
                              setStateOpen(false);
                            }}
                            style={{
                              width: '100%',
                              display: 'flex',
                              alignItems: 'center',
                              justifyContent: 'space-between',
                              gap: 8,
                              padding: '9px 12px',
                              borderRadius: 8,
                              border: 'none',
                              background: isSelected
                                ? isDark
                                  ? 'rgba(196, 56, 108, 0.22)'
                                  : 'rgba(196, 56, 108, 0.1)'
                                : 'transparent',
                              color: isSelected ? 'var(--accent)' : 'var(--text)',
                              fontSize: '0.88rem',
                              fontWeight: isSelected ? 700 : 500,
                              textAlign: 'left',
                              cursor: 'pointer',
                              transition: 'background 0.15s ease',
                            }}
                            onMouseEnter={(e) => {
                              if (!isSelected) {
                                e.currentTarget.style.background = isDark
                                  ? 'rgba(255, 255, 255, 0.06)'
                                  : '#FAF5F7';
                              }
                            }}
                            onMouseLeave={(e) => {
                              if (!isSelected) {
                                e.currentTarget.style.background = 'transparent';
                              }
                            }}
                          >
                            <span>{st}</span>
                            {isSelected && <Check size={14} style={{ flexShrink: 0, color: 'var(--accent)' }} />}
                          </button>
                        );
                      })}
                    </motion.div>
                  )}
                </AnimatePresence>
              </div>
              ) : (
                <div>
                  <label style={labelStyle}>State / Province / Region</label>
                  <input
                    type="text"
                    name="state"
                    placeholder="e.g. California, Ontario, Dubai"
                    value={formData.state}
                    onChange={handleChange}
                    style={inputStyle}
                  />
                </div>
              )}

              {/* Default Address Checkbox (shown only when 2+ addresses or another address already exists) */}
              {showDefaultCheckbox && (
                <label
                  style={{
                    display: 'flex',
                    alignItems: 'center',
                    gap: 10,
                    marginTop: 6,
                    cursor: 'pointer',
                    userSelect: 'none',
                  }}
                >
                  <input
                    type="checkbox"
                    name="isDefault"
                    checked={formData.isDefault}
                    onChange={handleChange}
                    style={{
                      width: 18,
                      height: 18,
                      accentColor: 'var(--accent)',
                      cursor: 'pointer',
                    }}
                  />
                  <span style={{ fontSize: '0.86rem', color: 'var(--text)', fontWeight: 600 }}>
                    Make this my default delivery address
                  </span>
                </label>
              )}
            </div>

            {/* Actions */}
            <div
              style={{
                display: 'flex',
                alignItems: 'center',
                justifyContent: 'flex-end',
                gap: 12,
                marginTop: 24,
                borderTop: '1px solid var(--border)',
                paddingTop: 18,
              }}
            >
              <button
                type="button"
                onClick={onClose}
                disabled={loading}
                style={{
                  padding: '10px 18px',
                  borderRadius: 10,
                  background: 'transparent',
                  border: '1px solid var(--border)',
                  color: 'var(--text-secondary)',
                  fontSize: '0.88rem',
                  fontWeight: 600,
                  cursor: 'pointer',
                }}
              >
                Cancel
              </button>
              <button
                type="submit"
                disabled={loading}
                style={{
                  padding: '10px 22px',
                  borderRadius: 10,
                  background: 'var(--accent-gradient)',
                  border: 'none',
                  color: '#FFFFFF',
                  fontSize: '0.88rem',
                  fontWeight: 700,
                  cursor: loading ? 'not-allowed' : 'pointer',
                  display: 'inline-flex',
                  alignItems: 'center',
                  gap: 8,
                  boxShadow: '0 4px 16px rgba(196, 56, 108, 0.35)',
                }}
              >
                {loading ? 'Saving...' : (
                  <>
                    <Check size={16} />
                    {isEditing ? 'Update Address' : 'Save Address'}
                  </>
                )}
              </button>
            </div>
          </form>
        </motion.div>
      </div>
    </AnimatePresence>
  );
};

export default AddressModal;
