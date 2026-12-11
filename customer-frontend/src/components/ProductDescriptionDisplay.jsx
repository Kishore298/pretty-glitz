import React from 'react';
import { useTheme } from '../context/ThemeContext';

/**
 * Parses raw description text into individual bullet points or specification items.
 * Handles newlines, bullets, semicolons, and multi-sentence paragraphs automatically.
 */
export function parseDescriptionPoints(text) {
  if (!text || typeof text !== 'string') return [];
  const trimmed = text.trim();
  if (!trimmed) return [];

  let items = [];

  // 1. If multi-line (newlines exist), split on newlines
  if (trimmed.includes('\n')) {
    items = trimmed.split(/\r?\n+/);
  }
  // 2. If bullets or semicolons or pipes are used inline
  else if (/[•▪▫◆|;]/.test(trimmed)) {
    items = trimmed.split(/[•▪▫◆|;]+/);
  }
  // 3. If dash-separated points (e.g. " - Item 1 - Item 2")
  else if (/(?:^|\s)-+\s+/.test(trimmed)) {
    items = trimmed.split(/(?:^|\s)-+\s+/);
  }
  // 4. If a continuous paragraph with multiple complete sentences
  else {
    const sentences = trimmed.split(/(?<=[.!?])\s+(?=[A-Z0-9])/);
    if (sentences.length > 1) {
      items = sentences;
    } else {
      items = [trimmed];
    }
  }

  return items
    .map((item) => {
      // Strip leading bullet marks, dashes, numbers like "1.", "1)"
      const cleaned = item.trim().replace(/^[\s•*▪▫◆\->–—\d.)]+/, '').trim();
      return cleaned;
    })
    .filter((item) => item.length > 0);
}

const ProductDescriptionDisplay = ({ description, className = '' }) => {
  const { isDark } = useTheme();
  const points = parseDescriptionPoints(description);

  if (!points || points.length === 0) {
    return (
      <p
        className="product-details-body"
        style={{
          margin: 0,
          fontFamily: '"Inter", sans-serif',
          fontSize: '0.88rem',
          fontWeight: 400,
          fontStyle: 'normal',
          lineHeight: 1.58,
          color: 'var(--text-secondary)',
        }}
      >
        Artisanal jewellery handcrafted with precision and premium finishes.
      </p>
    );
  }

  // Single short narrative line (not key:value) -> clean normal sans-serif prose
  if (points.length === 1 && !points[0].includes(':')) {
    return (
      <p
        className="product-details-body"
        style={{
          margin: 0,
          fontFamily: '"Inter", sans-serif',
          fontSize: '0.88rem',
          fontWeight: 400,
          fontStyle: 'normal',
          lineHeight: 1.58,
          color: 'var(--text-secondary)',
          letterSpacing: 'normal',
        }}
      >
        {points[0]}
      </p>
    );
  }

  const parsedEntries = points.map((pt) => {
    const colonMatch = pt.match(/^([^:\n]{2,36}):\s*(.+)$/);
    if (colonMatch) {
      return {
        type: 'kv',
        key: colonMatch[1].trim(),
        val: colonMatch[2].trim(),
      };
    }
    return { type: 'bullet', text: pt };
  });

  const hasKvRows = parsedEntries.some((e) => e.type === 'kv');
  const kvEntries = parsedEntries.filter((e) => e.type === 'kv');
  const bulletEntries = parsedEntries.filter((e) => e.type === 'bullet');

  return (
    <div className={`product-description-bullets ${className}`} style={{ display: 'flex', flexDirection: 'column', gap: 12 }}>
      {/* Key-Value Specification Table */}
      {hasKvRows && (
        <div
          style={{
            borderRadius: 12,
            border: '1px solid var(--border)',
            background: isDark ? 'rgba(255, 255, 255, 0.025)' : '#FFFFFF',
            overflow: 'hidden',
          }}
        >
          {kvEntries.map((entry, idx) => {
            const isLast = idx === kvEntries.length - 1;
            return (
              <div
                key={`kv-${idx}`}
                style={{
                  display: 'grid',
                  gridTemplateColumns: 'minmax(108px, 38%) 1fr',
                  gap: 10,
                  alignItems: 'baseline',
                  padding: '9px 12px',
                  borderBottom: isLast ? 'none' : '1px solid var(--border)',
                }}
              >
                <span
                  style={{
                    fontFamily: '"Inter", sans-serif',
                    fontSize: '0.84rem',
                    fontWeight: 600,
                    fontStyle: 'normal',
                    textTransform: 'none',
                    letterSpacing: 'normal',
                    color: 'var(--text)',
                  }}
                >
                  {entry.key}
                </span>
                <span
                  style={{
                    fontFamily: '"Inter", sans-serif',
                    fontSize: '0.86rem',
                    fontWeight: 400,
                    fontStyle: 'normal',
                    lineHeight: 1.48,
                    color: 'var(--text-secondary)',
                    wordBreak: 'break-word',
                  }}
                >
                  {entry.val}
                </span>
              </div>
            );
          })}
        </div>
      )}

      {/* Feature / Craftsmanship Highlights */}
      {bulletEntries.length > 0 && (
        <ul
          style={{
            listStyle: 'none',
            padding: 0,
            margin: 0,
            display: 'flex',
            flexDirection: 'column',
            gap: 8,
          }}
        >
          {bulletEntries.map((entry, idx) => (
            <li
              key={`b-${idx}`}
              style={{
                display: 'flex',
                alignItems: 'flex-start',
                gap: 10,
                fontFamily: '"Inter", sans-serif',
                fontSize: '0.88rem',
                lineHeight: 1.58,
                color: 'var(--text-secondary)',
                wordBreak: 'break-word',
              }}
            >
              <span
                aria-hidden="true"
                style={{
                  width: 6,
                  height: 6,
                  borderRadius: '50%',
                  background: 'linear-gradient(135deg, #C4386C, #D4AF37)',
                  marginTop: 7,
                  flexShrink: 0,
                }}
              />
              <span style={{ flex: 1 }}>{entry.text}</span>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
};

export default ProductDescriptionDisplay;
