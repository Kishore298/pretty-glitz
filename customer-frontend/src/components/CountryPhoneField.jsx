import React, { useState, useEffect, useRef, useMemo } from 'react';
import { ChevronDown, Search, Check } from 'lucide-react';
import { motion, AnimatePresence } from 'framer-motion';
import { COUNTRY_DIAL_CODES } from '../utils/countryPhoneHelper';
import { useTheme } from '../context/ThemeContext';

const CountryPhoneField = ({
  countryCode = '+91',
  onCountryCodeChange,
  phone = '',
  onPhoneChange,
  autoFocus = false,
  height = 46,
}) => {
  const { isDark } = useTheme();
  const [open, setOpen] = useState(false);
  const [search, setSearch] = useState('');
  const [selectedIso, setSelectedIso] = useState(() => {
    const match = COUNTRY_DIAL_CODES.find((c) => c.code === countryCode);
    return match ? match.iso : 'IN';
  });

  const containerRef = useRef(null);
  const searchInputRef = useRef(null);

  const selectedCountry = useMemo(() => {
    return (
      COUNTRY_DIAL_CODES.find((c) => c.iso === selectedIso && c.code === countryCode) ||
      COUNTRY_DIAL_CODES.find((c) => c.code === countryCode) ||
      COUNTRY_DIAL_CODES[0]
    );
  }, [selectedIso, countryCode]);

  const filteredCountries = useMemo(() => {
    const q = search.trim().toLowerCase();
    if (!q) return COUNTRY_DIAL_CODES;
    const qNoPlus = q.replace(/^\+/, '');
    return COUNTRY_DIAL_CODES.filter(
      (c) =>
        c.name.toLowerCase().includes(q) ||
        c.iso.toLowerCase().includes(q) ||
        c.code.toLowerCase().includes(q) ||
        c.code.slice(1).startsWith(qNoPlus) ||
        (Array.isArray(c.aliases) && c.aliases.some((a) => a.toLowerCase().includes(q)))
    );
  }, [search]);

  useEffect(() => {
    if (!open) return undefined;
    const focusTimer = setTimeout(() => {
      searchInputRef.current?.focus();
    }, 30);

    const handleOutside = (e) => {
      if (containerRef.current && !containerRef.current.contains(e.target)) {
        setOpen(false);
      }
    };
    const handleEsc = (e) => {
      if (e.key === 'Escape') setOpen(false);
    };

    document.addEventListener('mousedown', handleOutside);
    document.addEventListener('touchstart', handleOutside);
    document.addEventListener('keydown', handleEsc);
    return () => {
      clearTimeout(focusTimer);
      document.removeEventListener('mousedown', handleOutside);
      document.removeEventListener('touchstart', handleOutside);
      document.removeEventListener('keydown', handleEsc);
    };
  }, [open]);

  const handleSelectCountry = (country) => {
    setSelectedIso(country.iso);
    onCountryCodeChange?.(country.code);
    setOpen(false);
    setSearch('');
  };

  return (
    <div ref={containerRef} style={{ position: 'relative', width: '100%' }}>
      {/* Unified Phone Input Box */}
      <div
        style={{
          display: 'flex',
          alignItems: 'center',
          background: 'var(--bg-main)',
          border: `1.5px solid ${open ? 'var(--accent, #C4386C)' : 'var(--border-strong)'}`,
          borderRadius: 12,
          overflow: 'hidden',
          height,
          boxShadow: open ? '0 0 0 3px rgba(196, 56, 108, 0.12)' : 'none',
          transition: 'border-color 0.2s, box-shadow 0.2s',
        }}
      >
        <button
          type="button"
          onClick={() => setOpen((prev) => !prev)}
          aria-haspopup="listbox"
          aria-expanded={open}
          aria-label="Select country dial code"
          style={{
            height: '100%',
            padding: '0 10px 0 12px',
            border: 'none',
            borderRight: '1px solid var(--border)',
            background: 'transparent',
            color: 'var(--accent, #C4386C)',
            fontSize: '0.84rem',
            fontWeight: 700,
            cursor: 'pointer',
            display: 'inline-flex',
            alignItems: 'center',
            gap: 5,
            flexShrink: 0,
            whiteSpace: 'nowrap',
          }}
        >
          <span>{selectedCountry.iso}</span>
          <span>{countryCode}</span>
          <ChevronDown
            size={14}
            style={{
              transform: open ? 'rotate(180deg)' : 'rotate(0deg)',
              transition: 'transform 0.2s ease',
              opacity: 0.85,
            }}
          />
        </button>

        <input
          type="tel"
          inputMode="numeric"
          required
          autoFocus={autoFocus}
          maxLength={15}
          value={phone}
          onChange={(e) => onPhoneChange?.(e.target.value.replace(/\D/g, '').slice(0, 15))}
          placeholder={countryCode === '+91' ? '98765 43210' : 'WhatsApp number'}
          style={{
            flex: 1,
            minWidth: 0,
            height: '100%',
            background: 'transparent',
            border: 'none',
            outline: 'none',
            color: 'var(--text)',
            fontSize: '0.96rem',
            fontWeight: 600,
            padding: '0 12px',
            letterSpacing: '0.03em',
          }}
        />
      </div>

      {/* Aligned Full-Width Searchable Country Dropdown (Directly Below Input) */}
      <AnimatePresence>
        {open && (
          <motion.div
            initial={{ opacity: 0, y: -4, scale: 0.99 }}
            animate={{ opacity: 1, y: 0, scale: 1 }}
            exit={{ opacity: 0, y: -4, scale: 0.99 }}
            transition={{ duration: 0.15 }}
            style={{
              position: 'absolute',
              left: 0,
              right: 0,
              top: 'calc(100% + 6px)',
              zIndex: 120,
              background: isDark ? '#1A1724' : '#FFFFFF',
              border: '1.5px solid var(--border-strong)',
              borderRadius: 14,
              boxShadow: isDark
                ? '0 18px 44px rgba(0, 0, 0, 0.6)'
                : '0 16px 38px rgba(26, 17, 24, 0.16)',
              overflow: 'hidden',
            }}
          >
            {/* Search Bar */}
            <div
              style={{
                display: 'flex',
                alignItems: 'center',
                gap: 8,
                padding: '9px 12px',
                borderBottom: '1px solid var(--border)',
                background: isDark ? 'rgba(255, 255, 255, 0.03)' : '#FAF7F4',
              }}
            >
              <Search size={14} style={{ color: 'var(--text-secondary)', flexShrink: 0 }} />
              <input
                ref={searchInputRef}
                type="text"
                value={search}
                onChange={(e) => setSearch(e.target.value)}
                placeholder="Search country or code (e.g. UAE, +44)..."
                style={{
                  flex: 1,
                  minWidth: 0,
                  border: 'none',
                  outline: 'none',
                  background: 'transparent',
                  color: 'var(--text)',
                  fontSize: '0.84rem',
                  fontWeight: 500,
                }}
              />
            </div>

            {/* Country Options List */}
            <div
              role="listbox"
              aria-label="Country dial codes"
              style={{
                maxHeight: 230,
                overflowY: 'auto',
                padding: 5,
              }}
            >
              {filteredCountries.length > 0 ? (
                filteredCountries.map((c) => {
                  const isSelected = c.iso === selectedCountry.iso && c.code === countryCode;
                  return (
                    <button
                      key={`${c.iso}-${c.code}`}
                      type="button"
                      role="option"
                      aria-selected={isSelected}
                      onClick={() => handleSelectCountry(c)}
                      style={{
                        width: '100%',
                        display: 'flex',
                        alignItems: 'center',
                        justifyContent: 'space-between',
                        gap: 10,
                        padding: '8px 10px',
                        borderRadius: 9,
                        border: 'none',
                        background: isSelected
                          ? isDark
                            ? 'rgba(196, 56, 108, 0.2)'
                            : 'rgba(196, 56, 108, 0.09)'
                          : 'transparent',
                        color: isSelected ? 'var(--accent, #C4386C)' : 'var(--text)',
                        fontSize: '0.84rem',
                        fontWeight: isSelected ? 700 : 500,
                        textAlign: 'left',
                        cursor: 'pointer',
                        transition: 'background 0.14s ease',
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
                      <span
                        style={{
                          display: 'flex',
                          alignItems: 'center',
                          gap: 8,
                          minWidth: 0,
                          flex: 1,
                        }}
                      >
                        <span
                          style={{
                            fontSize: '0.7rem',
                            fontWeight: 700,
                            color: 'var(--text-muted)',
                            width: 22,
                            flexShrink: 0,
                          }}
                        >
                          {c.iso}
                        </span>
                        <span
                          style={{
                            overflow: 'hidden',
                            textOverflow: 'ellipsis',
                            whiteSpace: 'nowrap',
                          }}
                        >
                          {c.name}
                        </span>
                      </span>
                      <span
                        style={{
                          display: 'inline-flex',
                          alignItems: 'center',
                          gap: 6,
                          fontWeight: 700,
                          fontSize: '0.82rem',
                          color: isSelected ? 'var(--accent, #C4386C)' : 'var(--text-secondary)',
                          flexShrink: 0,
                        }}
                      >
                        <span>{c.code}</span>
                        {isSelected && <Check size={13} />}
                      </span>
                    </button>
                  );
                })
              ) : (
                <div
                  style={{
                    padding: '14px 12px',
                    textAlign: 'center',
                    fontSize: '0.8rem',
                    color: 'var(--text-secondary)',
                  }}
                >
                  No matching country found.
                </div>
              )}
            </div>
          </motion.div>
        )}
      </AnimatePresence>
    </div>
  );
};

export default CountryPhoneField;
