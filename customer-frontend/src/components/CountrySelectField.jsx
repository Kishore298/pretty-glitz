import React, { useState, useEffect, useRef, useMemo } from 'react';
import { ChevronDown, Search, Check, Globe } from 'lucide-react';
import { motion, AnimatePresence } from 'framer-motion';
import { COUNTRY_DIAL_CODES } from '../utils/countryPhoneHelper';
import { useTheme } from '../context/ThemeContext';

const CountrySelectField = ({
  value = 'India',
  onChange,
  inputStyle = {},
  placeholder = 'Select country',
}) => {
  const { isDark } = useTheme();
  const [open, setOpen] = useState(false);
  const [search, setSearch] = useState('');
  const containerRef = useRef(null);
  const searchInputRef = useRef(null);

  const filteredCountries = useMemo(() => {
    const q = search.trim().toLowerCase();
    if (!q) return COUNTRY_DIAL_CODES;
    return COUNTRY_DIAL_CODES.filter(
      (c) =>
        c.name.toLowerCase().includes(q) ||
        c.iso.toLowerCase().includes(q)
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

  const handleSelect = (countryName) => {
    onChange?.(countryName);
    setOpen(false);
    setSearch('');
  };

  const matchedItem = useMemo(
    () => COUNTRY_DIAL_CODES.find((c) => c.name.toLowerCase() === String(value || '').trim().toLowerCase()),
    [value]
  );

  return (
    <div ref={containerRef} style={{ position: 'relative', width: '100%' }}>
      <button
        type="button"
        onClick={() => setOpen((prev) => !prev)}
        aria-haspopup="listbox"
        aria-expanded={open}
        style={{
          ...inputStyle,
          display: 'flex',
          alignItems: 'center',
          justifyContent: 'space-between',
          gap: 10,
          textAlign: 'left',
          cursor: 'pointer',
          borderColor: open ? 'var(--accent)' : (inputStyle.borderColor || 'var(--border)'),
          boxShadow: open ? '0 0 0 3px rgba(196, 56, 108, 0.12)' : 'none',
        }}
      >
        <span style={{ display: 'flex', alignItems: 'center', gap: 8, minWidth: 0, overflow: 'hidden' }}>
          <Globe size={15} style={{ color: 'var(--accent)', flexShrink: 0, opacity: 0.9 }} />
          <span style={{ overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>
            {value || placeholder}
          </span>
          {matchedItem && (
            <span style={{ fontSize: '0.72rem', fontWeight: 700, color: 'var(--text-muted)', flexShrink: 0 }}>
              ({matchedItem.iso})
            </span>
          )}
        </span>
        <ChevronDown
          size={16}
          style={{
            flexShrink: 0,
            color: open ? 'var(--accent)' : 'var(--text-secondary)',
            transform: open ? 'rotate(180deg)' : 'rotate(0deg)',
            transition: 'transform 0.2s ease, color 0.2s ease',
          }}
        />
      </button>

      <AnimatePresence>
        {open && (
          <motion.div
            initial={{ opacity: 0, y: -5, scale: 0.99 }}
            animate={{ opacity: 1, y: 0, scale: 1 }}
            exit={{ opacity: 0, y: -5, scale: 0.99 }}
            transition={{ duration: 0.15 }}
            style={{
              position: 'absolute',
              left: 0,
              right: 0,
              top: 'calc(100% + 6px)',
              zIndex: 80,
              background: isDark ? '#1A1A26' : '#FFFFFF',
              border: '1.5px solid var(--border-strong)',
              borderRadius: 12,
              boxShadow: isDark
                ? '0 18px 40px rgba(0, 0, 0, 0.58)'
                : '0 16px 36px rgba(26, 17, 24, 0.14)',
              overflow: 'hidden',
            }}
          >
            {/* Search Box */}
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
                placeholder="Search country (e.g. India, UAE, USA)..."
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

            {/* Country List */}
            <div
              role="listbox"
              aria-label="Countries"
              style={{
                maxHeight: 220,
                overflowY: 'auto',
                padding: 6,
              }}
            >
              {filteredCountries.length > 0 ? (
                filteredCountries.map((c) => {
                  const isSelected = String(value || '').trim().toLowerCase() === c.name.toLowerCase();
                  return (
                    <button
                      key={`${c.iso}-${c.name}`}
                      type="button"
                      role="option"
                      aria-selected={isSelected}
                      onClick={() => handleSelect(c.name)}
                      style={{
                        width: '100%',
                        display: 'flex',
                        alignItems: 'center',
                        justifyContent: 'space-between',
                        gap: 8,
                        padding: '8px 10px',
                        borderRadius: 8,
                        border: 'none',
                        background: isSelected
                          ? isDark
                            ? 'rgba(196, 56, 108, 0.22)'
                            : 'rgba(196, 56, 108, 0.1)'
                          : 'transparent',
                        color: isSelected ? 'var(--accent)' : 'var(--text)',
                        fontSize: '0.86rem',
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
                      <span style={{ display: 'flex', alignItems: 'center', gap: 8, minWidth: 0 }}>
                        <span style={{ fontSize: '0.7rem', fontWeight: 700, color: 'var(--text-muted)', width: 22, flexShrink: 0 }}>
                          {c.iso}
                        </span>
                        <span style={{ overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>
                          {c.name}
                        </span>
                      </span>
                      {isSelected && <Check size={14} style={{ flexShrink: 0, color: 'var(--accent)' }} />}
                    </button>
                  );
                })
              ) : search.trim() ? (
                <button
                  type="button"
                  onClick={() => handleSelect(search.trim())}
                  style={{
                    width: '100%',
                    padding: '9px 10px',
                    borderRadius: 8,
                    border: 'none',
                    background: isDark ? 'rgba(196, 56, 108, 0.14)' : 'rgba(196, 56, 108, 0.08)',
                    color: 'var(--accent)',
                    fontSize: '0.84rem',
                    fontWeight: 600,
                    textAlign: 'left',
                    cursor: 'pointer',
                  }}
                >
                  Use &ldquo;{search.trim()}&rdquo;
                </button>
              ) : (
                <div style={{ padding: '12px', textAlign: 'center', fontSize: '0.8rem', color: 'var(--text-secondary)' }}>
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

export default CountrySelectField;
