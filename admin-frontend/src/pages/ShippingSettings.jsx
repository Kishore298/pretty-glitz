import React, { useState, useEffect, useMemo } from 'react';
import toast from 'react-hot-toast';
import {
  Truck,
  Save,
  RotateCcw,
  RefreshCw,
  Calculator,
  Plus,
  Trash2,
  Info,
  CheckCircle2,
  Package,
} from 'lucide-react';
import api from '../utils/api';
import PageHeader from '../components/PageHeader';
import PageWrapper from '../components/PageWrapper';
import ConfirmModal from '../components/ConfirmModal';

const ZONE_ROWS = [
  { key: 'tamilNadu', label: 'Tamil Nadu & Puducherry', hint: 'Zone 1 (Home state & Puducherry)' },
  { key: 'kerala', label: 'Kerala', hint: 'South India neighbour state' },
  { key: 'andhraPradesh', label: 'Andhra Pradesh', hint: 'South India neighbour state' },
  { key: 'karnataka', label: 'Karnataka', hint: 'South India neighbour state' },
  { key: 'telangana', label: 'Telangana', hint: 'South India neighbour state' },
  { key: 'restOfIndia', label: 'Rest of India', hint: 'All other Indian States & UTs' },
];

const SIMULATOR_STATES = [
  'Tamil Nadu',
  'Puducherry',
  'Kerala',
  'Andhra Pradesh',
  'Karnataka',
  'Telangana',
  'Maharashtra',
  'Delhi',
];

const DEFAULT_CONFIG = {
  bulkTierEnabled: true,
  bulkThreshold: 20,
  piecesPerDozen: 12,
  standardRates: {
    tamilNadu: 90,
    kerala: 150,
    andhraPradesh: 150,
    karnataka: 150,
    telangana: 150,
    restOfIndia: 250,
  },
  bulkRates: {
    tamilNadu: 120,
    kerala: 240,
    andhraPradesh: 240,
    karnataka: 240,
    telangana: 240,
    restOfIndia: 340,
  },
};

const ShippingSettings = () => {
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [resetting, setResetting] = useState(false);
  const [showResetConfirm, setShowResetConfirm] = useState(false);
  const [config, setConfig] = useState(DEFAULT_CONFIG);
  const [meta, setMeta] = useState({ updatedAt: null, updatedBy: '' });

  // Live Simulator state
  const [simState, setSimState] = useState('Tamil Nadu');
  const [simItems, setSimItems] = useState([
    { name: 'Designer Glass Bangles (1 Dozen)', packagingType: 'Dozen', packagingQuantity: 1, quantity: 2 },
    { name: 'Babyshower Combo (32 Pieces)', packagingType: 'Pieces', packagingQuantity: 32, quantity: 1 },
    { name: 'Traditional Jumkha (1 Set)', packagingType: 'Set', packagingQuantity: 1, quantity: 2 },
  ]);

  const fetchConfig = async () => {
    setLoading(true);
    try {
      const res = await api.get('/shipping-config');
      if (res.data?.success && res.data?.config) {
        const c = res.data.config;
        setConfig({
          bulkTierEnabled: c.bulkTierEnabled !== undefined ? Boolean(c.bulkTierEnabled) : true,
          bulkThreshold: c.bulkThreshold ?? 20,
          piecesPerDozen: c.piecesPerDozen ?? 12,
          standardRates: { ...DEFAULT_CONFIG.standardRates, ...(c.standardRates || {}) },
          bulkRates: { ...DEFAULT_CONFIG.bulkRates, ...(c.bulkRates || {}) },
        });
        setMeta({ updatedAt: c.updatedAt || null, updatedBy: c.updatedBy || '' });
      }
    } catch (err) {
      console.error('Failed to load shipping settings:', err);
      toast.error('Failed to load shipping configuration');
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    fetchConfig();
  }, []);

  const handleRateChange = (tierKey, zoneKey, rawVal) => {
    const clean = rawVal === '' ? '' : Math.max(0, Number(rawVal) || 0);
    setConfig((prev) => ({
      ...prev,
      [tierKey]: {
        ...prev[tierKey],
        [zoneKey]: clean,
      },
    }));
  };

  const handleSave = async (e) => {
    e?.preventDefault();
    setSaving(true);
    try {
      const payload = {
        bulkTierEnabled: Boolean(config.bulkTierEnabled),
        bulkThreshold: Number(config.bulkThreshold) || 0,
        piecesPerDozen: Math.max(1, Number(config.piecesPerDozen) || 12),
        standardRates: Object.fromEntries(
          Object.entries(config.standardRates).map(([k, v]) => [k, Number(v) || 0])
        ),
        bulkRates: Object.fromEntries(
          Object.entries(config.bulkRates).map(([k, v]) => [k, Number(v) || 0])
        ),
      };

      const res = await api.put('/shipping-config', payload);
      if (res.data?.success && res.data?.config) {
        const c = res.data.config;
        setConfig({
          bulkTierEnabled: c.bulkTierEnabled !== undefined ? Boolean(c.bulkTierEnabled) : true,
          bulkThreshold: c.bulkThreshold ?? 20,
          piecesPerDozen: c.piecesPerDozen ?? 12,
          standardRates: { ...DEFAULT_CONFIG.standardRates, ...(c.standardRates || {}) },
          bulkRates: { ...DEFAULT_CONFIG.bulkRates, ...(c.bulkRates || {}) },
        });
        setMeta({ updatedAt: c.updatedAt || null, updatedBy: c.updatedBy || '' });
        toast.success('Shipping rules saved and applied immediately to checkout!');
      }
    } catch (err) {
      toast.error(err.response?.data?.message || 'Failed to save shipping configuration');
    } finally {
      setSaving(false);
    }
  };

  const handleResetDefaults = async () => {
    setResetting(true);
    try {
      const res = await api.post('/shipping-config/reset');
      if (res.data?.success && res.data?.config) {
        const c = res.data.config;
        setConfig({
          bulkTierEnabled: c.bulkTierEnabled !== undefined ? Boolean(c.bulkTierEnabled) : true,
          bulkThreshold: c.bulkThreshold ?? 20,
          piecesPerDozen: c.piecesPerDozen ?? 12,
          standardRates: { ...DEFAULT_CONFIG.standardRates, ...(c.standardRates || {}) },
          bulkRates: { ...DEFAULT_CONFIG.bulkRates, ...(c.bulkRates || {}) },
        });
        setMeta({ updatedAt: c.updatedAt || null, updatedBy: c.updatedBy || '' });
        toast.success('Shipping rates restored to defaults');
      }
    } catch (err) {
      toast.error(err.response?.data?.message || 'Failed to reset shipping rates');
    } finally {
      setResetting(false);
      setShowResetConfirm(false);
    }
  };

  // Client-side instant preview mirroring backend computeItemShippingUnits
  const simulationResult = useMemo(() => {
    const divisor = Math.max(1, Number(config.piecesPerDozen) || 12);
    const threshold = Math.max(0, Number(config.bulkThreshold) || 0);
    const rows = simItems.map((it) => {
      const packQty = Math.max(1, Number(it.packagingQuantity) || 1);
      const cartQty = Math.max(1, Number(it.quantity) || 1);
      const t = String(it.packagingType || '').toLowerCase();
      let perItemUnits = packQty;
      if (t === 'pieces' || t === 'piece') {
        perItemUnits = Math.max(1, Math.round(packQty / divisor));
      } else if (t === 'dozen' || t === 'dozens') {
        perItemUnits = packQty;
      } else {
        perItemUnits = packQty;
      }
      return {
        ...it,
        perItemUnits,
        lineUnits: perItemUnits * cartQty,
      };
    });

    const totalUnits = rows.reduce((s, r) => s + r.lineUnits, 0);
    const isBulk = Boolean(config.bulkTierEnabled) && totalUnits > threshold;
    const rateMap = isBulk ? config.bulkRates : config.standardRates;

    const norm = simState.toLowerCase();
    let zoneKey = 'restOfIndia';
    if (norm.includes('tamil') || norm.includes('puducherry')) zoneKey = 'tamilNadu';
    else if (norm.includes('kerala')) zoneKey = 'kerala';
    else if (norm.includes('andhra')) zoneKey = 'andhraPradesh';
    else if (norm.includes('karnataka')) zoneKey = 'karnataka';
    else if (norm.includes('telangana')) zoneKey = 'telangana';

    const shippingFee = Number(rateMap?.[zoneKey] ?? 0);
    return { rows, totalUnits, threshold, isBulk, shippingFee };
  }, [config, simItems, simState]);

  return (
    <PageWrapper>
      <PageHeader
        title="Shipping Rates & Bulk Tiers"
        subtitle="Manage state-wise domestic shipping charges, packaging unit conversion rules, and above-20 bulk item rates."
        icon={Truck}
      >
        <div style={{ display: 'flex', alignItems: 'center', gap: 10, flexWrap: 'wrap' }}>
          <button
            type="button"
            onClick={() => setShowResetConfirm(true)}
            disabled={loading || saving || resetting}
            style={{
              display: 'inline-flex',
              alignItems: 'center',
              gap: 7,
              padding: '9px 16px',
              borderRadius: 10,
              background: 'rgba(255, 255, 255, 0.05)',
              border: '1px solid rgba(255, 255, 255, 0.14)',
              color: '#FAF9FC',
              fontSize: '0.84rem',
              fontWeight: 600,
              cursor: 'pointer',
            }}
          >
            <RotateCcw size={15} />
            <span>Reset Defaults</span>
          </button>

          <button
            type="button"
            onClick={handleSave}
            disabled={loading || saving}
            style={{
              display: 'inline-flex',
              alignItems: 'center',
              gap: 8,
              padding: '9px 20px',
              borderRadius: 10,
              background: 'linear-gradient(135deg, var(--accent-pink, #EC168C), var(--accent-purple, #9B3DFF))',
              border: 'none',
              color: '#FFFFFF',
              fontSize: '0.86rem',
              fontWeight: 700,
              cursor: loading || saving ? 'not-allowed' : 'pointer',
              opacity: loading || saving ? 0.65 : 1,
              boxShadow: '0 4px 16px rgba(236, 22, 140, 0.35)',
            }}
          >
            {saving ? <RefreshCw size={15} className="animate-spin" /> : <Save size={15} />}
            <span>{saving ? 'Saving...' : 'Save Shipping Rules'}</span>
          </button>
        </div>
      </PageHeader>

      {loading ? (
        <div style={{ padding: 60, textAlign: 'center', color: '#ACA6B8' }}>
          <RefreshCw size={26} className="animate-spin" style={{ margin: '0 auto 10px', display: 'block' }} />
          Loading shipping configuration...
        </div>
      ) : (
        <form onSubmit={handleSave} style={{ display: 'flex', flexDirection: 'column', gap: 20 }}>
          {/* Threshold & Unit Rules */}
          <div
            style={{
              display: 'grid',
              gridTemplateColumns: 'repeat(auto-fit, minmax(310px, 1fr))',
              gap: 16,
            }}
          >
            <div
              style={{
                background: 'var(--card-bg, #151420)',
                border: '1px solid rgba(255, 255, 255, 0.08)',
                borderRadius: 16,
                padding: '20px 22px',
                boxShadow: '0 8px 28px rgba(0, 0, 0, 0.25)',
              }}
            >
              <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', marginBottom: 16 }}>
                <h2 style={{ margin: 0, fontSize: '1.02rem', fontWeight: 700, color: '#FAF9FC' }}>
                  Bulk Tier &amp; Threshold Controls
                </h2>
                <label style={{ display: 'inline-flex', alignItems: 'center', gap: 8, cursor: 'pointer', fontSize: '0.82rem', fontWeight: 600, color: config.bulkTierEnabled ? '#10B981' : '#ACA6B8' }}>
                  <input
                    type="checkbox"
                    checked={config.bulkTierEnabled}
                    onChange={(e) => setConfig((prev) => ({ ...prev, bulkTierEnabled: e.target.checked }))}
                    style={{ width: 16, height: 16, accentColor: '#EC168C' }}
                  />
                  <span>{config.bulkTierEnabled ? 'Bulk Tier Active' : 'Disabled'}</span>
                </label>
              </div>

              <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 14 }}>
                <div>
                  <label style={{ display: 'block', fontSize: '0.74rem', fontWeight: 700, color: '#C9A84C', textTransform: 'uppercase', letterSpacing: '0.06em', marginBottom: 6 }}>
                    Bulk Threshold (Above Items)
                  </label>
                  <input
                    type="number"
                    min="0"
                    max="10000"
                    value={config.bulkThreshold}
                    onChange={(e) => setConfig((prev) => ({ ...prev, bulkThreshold: e.target.value === '' ? '' : Math.max(0, Number(e.target.value)) }))}
                    className="admin-input"
                    style={{ width: '100%', boxSizing: 'border-box' }}
                  />
                  <div style={{ fontSize: '0.73rem', color: '#ACA6B8', marginTop: 5 }}>
                    Orders strictly above <strong>{config.bulkThreshold || 0}</strong> effective units use Bulk Rates.
                  </div>
                </div>

                <div>
                  <label style={{ display: 'block', fontSize: '0.74rem', fontWeight: 700, color: '#C9A84C', textTransform: 'uppercase', letterSpacing: '0.06em', marginBottom: 6 }}>
                    Pieces Per Dozen
                  </label>
                  <input
                    type="number"
                    min="1"
                    max="100"
                    value={config.piecesPerDozen}
                    onChange={(e) => setConfig((prev) => ({ ...prev, piecesPerDozen: e.target.value === '' ? '' : Math.max(1, Number(e.target.value)) }))}
                    className="admin-input"
                    style={{ width: '100%', boxSizing: 'border-box' }}
                  />
                  <div style={{ fontSize: '0.73rem', color: '#ACA6B8', marginTop: 5 }}>
                    Used to convert piece-packaged bangles into dozens (e.g. 32 ÷ 12 = 3).
                  </div>
                </div>
              </div>

              {meta.updatedAt && (
                <div style={{ marginTop: 14, paddingTop: 12, borderTop: '1px solid rgba(255, 255, 255, 0.06)', fontSize: '0.75rem', color: '#8E889D', display: 'flex', alignItems: 'center', gap: 6 }}>
                  <CheckCircle2 size={13} style={{ color: '#10B981' }} />
                  <span>
                    Last updated {new Date(meta.updatedAt).toLocaleString('en-IN')} {meta.updatedBy ? `by ${meta.updatedBy}` : ''}
                  </span>
                </div>
              )}
            </div>

            {/* Calculation Rule Guide */}
            <div
              style={{
                background: 'linear-gradient(135deg, rgba(201, 168, 76, 0.08), rgba(196, 56, 108, 0.06))',
                border: '1px solid rgba(201, 168, 76, 0.25)',
                borderRadius: 16,
                padding: '20px 22px',
              }}
            >
              <div style={{ display: 'flex', alignItems: 'center', gap: 8, marginBottom: 10 }}>
                <Info size={16} style={{ color: '#C9A84C' }} />
                <h2 style={{ margin: 0, fontSize: '1rem', fontWeight: 700, color: '#FAF9FC' }}>
                  How Effective Item Units Are Calculated
                </h2>
              </div>
              <ul style={{ margin: 0, paddingLeft: 18, fontSize: '0.82rem', color: '#DCD7E8', lineHeight: 1.65 }}>
                <li>
                  <strong>Dozen Bangles:</strong> 1 Dozen = <strong>1 item</strong>, 2 Dozens = <strong>2 items</strong>, 5 Dozens = <strong>5 items</strong> (scaled by product&apos;s Dozen quantity &times; cart qty).
                </li>
                <li>
                  <strong>Piece-based Bangles:</strong> Pieces are converted to dozens and rounded off (min 1) &mdash; e.g., <code>32 Pieces &divide; {config.piecesPerDozen || 12} = {(32 / (config.piecesPerDozen || 12)).toFixed(2)} &rarr; {Math.max(1, Math.round(32 / (config.piecesPerDozen || 12)))} dozens</code>.
                </li>
                <li>
                  <strong>Sets, Pairs &amp; Jumkhas:</strong> Counted as <strong>1 item per set/pair</strong> (or by Packaging Qty if a product has multiple sets, e.g. 2 Sets = 2 items).
                </li>
                <li>
                  <strong>International Orders:</strong> Shipping remains <em>Calculated separately on WhatsApp</em>.
                </li>
              </ul>
            </div>
          </div>

          {/* Zone Rate Table */}
          <div
            style={{
              background: 'var(--card-bg, #151420)',
              border: '1px solid rgba(255, 255, 255, 0.08)',
              borderRadius: 16,
              overflow: 'hidden',
              boxShadow: '0 8px 28px rgba(0, 0, 0, 0.25)',
            }}
          >
            <div style={{ padding: '18px 22px', borderBottom: '1px solid rgba(255, 255, 255, 0.08)', display: 'flex', alignItems: 'center', justifyContent: 'space-between', flexWrap: 'wrap', gap: 10 }}>
              <div>
                <h2 style={{ margin: 0, fontSize: '1.05rem', fontWeight: 700, color: '#FAF9FC' }}>
                  State &amp; Zone Shipping Charges (₹)
                </h2>
                <div style={{ fontSize: '0.78rem', color: '#ACA6B8', marginTop: 2 }}>
                  India Post API resolves destination state automatically from the customer&apos;s 6-digit PIN code.
                </div>
              </div>
            </div>

            <div style={{ overflowX: 'auto' }}>
              <table style={{ width: '100%', borderCollapse: 'collapse', minWidth: 620 }}>
                <thead>
                  <tr style={{ background: 'rgba(255, 255, 255, 0.03)', borderBottom: '1px solid rgba(255, 255, 255, 0.08)' }}>
                    <th style={{ padding: '13px 20px', textAlign: 'left', fontSize: '0.75rem', fontWeight: 700, color: '#ACA6B8', textTransform: 'uppercase', letterSpacing: '0.06em' }}>
                      State / Delivery Zone
                    </th>
                    <th style={{ padding: '13px 20px', textAlign: 'left', fontSize: '0.75rem', fontWeight: 700, color: '#10B981', textTransform: 'uppercase', letterSpacing: '0.06em' }}>
                      Standard (&le; {config.bulkThreshold || 0} items) ₹
                    </th>
                    <th style={{ padding: '13px 20px', textAlign: 'left', fontSize: '0.75rem', fontWeight: 700, color: '#F472B6', textTransform: 'uppercase', letterSpacing: '0.06em' }}>
                      Above {config.bulkThreshold || 0} Items (&gt; {config.bulkThreshold || 0}) ₹
                    </th>
                  </tr>
                </thead>
                <tbody>
                  {ZONE_ROWS.map((row) => (
                    <tr key={row.key} style={{ borderBottom: '1px solid rgba(255, 255, 255, 0.05)' }}>
                      <td style={{ padding: '14px 20px' }}>
                        <div style={{ fontWeight: 700, fontSize: '0.92rem', color: '#FAF9FC' }}>{row.label}</div>
                        <div style={{ fontSize: '0.74rem', color: '#8E889D', marginTop: 2 }}>{row.hint}</div>
                      </td>
                      <td style={{ padding: '14px 20px' }}>
                        <div style={{ position: 'relative', maxWidth: 160 }}>
                          <span style={{ position: 'absolute', left: 12, top: '50%', transform: 'translateY(-50%)', color: '#ACA6B8', fontWeight: 700 }}>₹</span>
                          <input
                            type="number"
                            min="0"
                            value={config.standardRates[row.key]}
                            onChange={(e) => handleRateChange('standardRates', row.key, e.target.value)}
                            className="admin-input"
                            style={{ paddingLeft: 28, width: '100%', boxSizing: 'border-box', fontWeight: 700 }}
                          />
                        </div>
                      </td>
                      <td style={{ padding: '14px 20px' }}>
                        <div style={{ position: 'relative', maxWidth: 160 }}>
                          <span style={{ position: 'absolute', left: 12, top: '50%', transform: 'translateY(-50%)', color: '#F472B6', fontWeight: 700 }}>₹</span>
                          <input
                            type="number"
                            min="0"
                            value={config.bulkRates[row.key]}
                            onChange={(e) => handleRateChange('bulkRates', row.key, e.target.value)}
                            disabled={!config.bulkTierEnabled}
                            className="admin-input"
                            style={{
                              paddingLeft: 28,
                              width: '100%',
                              boxSizing: 'border-box',
                              fontWeight: 700,
                              opacity: config.bulkTierEnabled ? 1 : 0.45,
                            }}
                          />
                        </div>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </div>

          {/* Live Rate Simulator */}
          <div
            style={{
              background: 'var(--card-bg, #151420)',
              border: '1px solid rgba(255, 255, 255, 0.08)',
              borderRadius: 16,
              padding: '20px 22px',
              boxShadow: '0 8px 28px rgba(0, 0, 0, 0.25)',
            }}
          >
            <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', flexWrap: 'wrap', gap: 12, marginBottom: 16 }}>
              <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
                <Calculator size={18} style={{ color: '#EC4899' }} />
                <div>
                  <h2 style={{ margin: 0, fontSize: '1.02rem', fontWeight: 700, color: '#FAF9FC' }}>
                    Live Rate Calculator Preview
                  </h2>
                  <div style={{ fontSize: '0.76rem', color: '#ACA6B8' }}>
                    Test mixed dozens, pieces, sets &amp; states against your current settings
                  </div>
                </div>
              </div>

              <div style={{ display: 'flex', alignItems: 'center', gap: 10 }}>
                <select
                  value={simState}
                  onChange={(e) => setSimState(e.target.value)}
                  className="admin-input"
                  style={{ height: 38, fontSize: '0.84rem' }}
                >
                  {SIMULATOR_STATES.map((s) => (
                    <option key={s} value={s}>{s}</option>
                  ))}
                </select>
                <button
                  type="button"
                  onClick={() =>
                    setSimItems((prev) => [
                      ...prev,
                      { name: 'Sample Item', packagingType: 'Dozen', packagingQuantity: 5, quantity: 1 },
                    ])
                  }
                  style={{
                    display: 'inline-flex',
                    alignItems: 'center',
                    gap: 5,
                    padding: '8px 12px',
                    borderRadius: 9,
                    background: 'rgba(255, 255, 255, 0.06)',
                    border: '1px solid rgba(255, 255, 255, 0.14)',
                    color: '#FAF9FC',
                    fontSize: '0.78rem',
                    fontWeight: 600,
                    cursor: 'pointer',
                  }}
                >
                  <Plus size={14} /> Add Line
                </button>
              </div>
            </div>

            <div style={{ display: 'flex', flexDirection: 'column', gap: 8, marginBottom: 16 }}>
              {simulationResult.rows.map((row, idx) => (
                <div
                  key={idx}
                  style={{
                    display: 'grid',
                    gridTemplateColumns: '1.5fr 120px 100px 90px 120px 36px',
                    gap: 10,
                    alignItems: 'center',
                    padding: '10px 12px',
                    borderRadius: 10,
                    background: 'rgba(255, 255, 255, 0.03)',
                    border: '1px solid rgba(255, 255, 255, 0.06)',
                  }}
                >
                  <input
                    type="text"
                    value={row.name}
                    onChange={(e) => {
                      const val = e.target.value;
                      setSimItems((prev) => prev.map((it, i) => (i === idx ? { ...it, name: val } : it)));
                    }}
                    className="admin-input"
                    style={{ height: 34, fontSize: '0.82rem' }}
                  />
                  <select
                    value={row.packagingType}
                    onChange={(e) => {
                      const val = e.target.value;
                      setSimItems((prev) => prev.map((it, i) => (i === idx ? { ...it, packagingType: val } : it)));
                    }}
                    className="admin-input"
                    style={{ height: 34, fontSize: '0.8rem' }}
                  >
                    <option value="Dozen">Dozen</option>
                    <option value="Pieces">Pieces</option>
                    <option value="Set">Set</option>
                    <option value="Pair">Pair</option>
                  </select>
                  <input
                    type="number"
                    min="1"
                    value={row.packagingQuantity}
                    onChange={(e) => {
                      const val = Math.max(1, Number(e.target.value) || 1);
                      setSimItems((prev) => prev.map((it, i) => (i === idx ? { ...it, packagingQuantity: val } : it)));
                    }}
                    title="Packaging Quantity (e.g. 5 Dozen, 32 Pieces, 1 Set)"
                    className="admin-input"
                    style={{ height: 34, fontSize: '0.82rem' }}
                  />
                  <input
                    type="number"
                    min="1"
                    value={row.quantity}
                    onChange={(e) => {
                      const val = Math.max(1, Number(e.target.value) || 1);
                      setSimItems((prev) => prev.map((it, i) => (i === idx ? { ...it, quantity: val } : it)));
                    }}
                    title="Cart Order Qty"
                    className="admin-input"
                    style={{ height: 34, fontSize: '0.82rem' }}
                  />
                  <div style={{ fontSize: '0.8rem', fontWeight: 700, color: '#C4B5FD', textAlign: 'right' }}>
                    {row.lineUnits} {row.lineUnits === 1 ? 'unit' : 'units'}
                  </div>
                  <button
                    type="button"
                    onClick={() => setSimItems((prev) => prev.filter((_, i) => i !== idx))}
                    disabled={simItems.length <= 1}
                    style={{
                      width: 30,
                      height: 30,
                      borderRadius: 8,
                      border: 'none',
                      background: 'rgba(239, 68, 68, 0.12)',
                      color: '#EF4444',
                      cursor: simItems.length <= 1 ? 'not-allowed' : 'pointer',
                      opacity: simItems.length <= 1 ? 0.35 : 1,
                      display: 'flex',
                      alignItems: 'center',
                      justifyContent: 'center',
                    }}
                  >
                    <Trash2 size={14} />
                  </button>
                </div>
              ))}
            </div>

            <div
              style={{
                display: 'flex',
                alignItems: 'center',
                justifyContent: 'space-between',
                flexWrap: 'wrap',
                gap: 12,
                padding: '14px 18px',
                borderRadius: 12,
                background: simulationResult.isBulk
                  ? 'rgba(236, 22, 140, 0.12)'
                  : 'rgba(16, 185, 129, 0.1)',
                border: simulationResult.isBulk
                  ? '1px solid rgba(236, 22, 140, 0.35)'
                  : '1px solid rgba(16, 185, 129, 0.3)',
              }}
            >
              <div style={{ display: 'flex', alignItems: 'center', gap: 10 }}>
                <Package size={18} style={{ color: simulationResult.isBulk ? '#F472B6' : '#10B981' }} />
                <div>
                  <div style={{ fontSize: '0.86rem', fontWeight: 700, color: '#FAF9FC' }}>
                    Total Effective Items: <strong>{simulationResult.totalUnits}</strong> &bull;{' '}
                    {simulationResult.isBulk
                      ? `Bulk Tier Applied (> ${simulationResult.threshold} items)`
                      : `Standard Tier (≤ ${simulationResult.threshold} items)`}
                  </div>
                  <div style={{ fontSize: '0.75rem', color: '#ACA6B8' }}>
                    Destination: {simState}
                  </div>
                </div>
              </div>
              <div style={{ fontSize: '1.35rem', fontWeight: 800, color: '#FAF9FC', fontFamily: 'Outfit, sans-serif' }}>
                ₹{simulationResult.shippingFee}
              </div>
            </div>
          </div>
        </form>
      )}

      <ConfirmModal
        isOpen={showResetConfirm}
        onClose={() => setShowResetConfirm(false)}
        onConfirm={handleResetDefaults}
        title="Reset Shipping Rates to Defaults?"
        message="This will restore Standard rates (₹90 / ₹150 / ₹250), Bulk >20 items rates (₹120 / ₹240 / ₹340), threshold 20, and 12 pieces/dozen."
        confirmText={resetting ? 'Resetting...' : 'Reset Defaults'}
        type="warning"
        loading={resetting}
      />
    </PageWrapper>
  );
};

export default ShippingSettings;
