import React, { useState, useEffect, useCallback } from 'react';
import { motion, AnimatePresence } from 'framer-motion';
import toast from 'react-hot-toast';
import {
  X,
  Download,
  Printer,
  FileText,
  Tag,
  Settings2,
  Check,
  RotateCcw,
} from 'lucide-react';
import {
  DEFAULT_SENDER_INFO,
  getSavedSenderInfo,
  saveSenderInfo,
  renderThermalInvoiceCanvas,
  renderThermalShippingLabelCanvas,
  downloadThermalInvoicePdf,
  downloadThermalShippingLabelPdf,
  printThermalCanvas80mm,
} from '../utils/thermalDocuments';

const ThermalPrintModal = ({ isOpen, initialTab = 'invoice', order, onClose }) => {
  const [activeTab, setActiveTab] = useState(initialTab);
  const [previewUrl, setPreviewUrl] = useState('');
  const [rendering, setRendering] = useState(false);
  const [downloading, setDownloading] = useState(false);
  const [printing, setPrinting] = useState(false);

  const [showSenderEditor, setShowSenderEditor] = useState(false);
  const [sender, setSender] = useState(() => getSavedSenderInfo());
  const [senderDraft, setSenderDraft] = useState(() => getSavedSenderInfo());

  useEffect(() => {
    if (isOpen) {
      setActiveTab(initialTab || 'invoice');
      const loaded = getSavedSenderInfo();
      setSender(loaded);
      setSenderDraft(loaded);
      setShowSenderEditor(false);
    }
  }, [isOpen, initialTab]);

  // Render exact 3-inch (80mm) canvas preview whenever tab, order, or sender updates
  const buildPreview = useCallback(async () => {
    if (!isOpen || !order) return;
    setRendering(true);
    try {
      const canvas =
        activeTab === 'label'
          ? await renderThermalShippingLabelCanvas(order, sender)
          : await renderThermalInvoiceCanvas(order, sender);
      setPreviewUrl(canvas.toDataURL('image/png'));
    } catch (err) {
      console.error('Failed to render thermal preview:', err);
      toast.error('Failed to generate 3" thermal preview.');
    } finally {
      setRendering(false);
    }
  }, [isOpen, order, activeTab, sender]);

  useEffect(() => {
    buildPreview();
  }, [buildPreview]);

  useEffect(() => {
    if (!isOpen) return undefined;
    const onKeyDown = (e) => {
      if (e.key === 'Escape') onClose?.();
    };
    document.addEventListener('keydown', onKeyDown);
    return () => document.removeEventListener('keydown', onKeyDown);
  }, [isOpen, onClose]);

  const handleSaveSender = (e) => {
    e.preventDefault();
    const saved = saveSenderInfo(senderDraft);
    setSender(saved);
    setShowSenderEditor(false);
    toast.success('Sender (From) address saved for future labels & invoices!');
  };

  const handleResetSender = () => {
    const reset = saveSenderInfo(DEFAULT_SENDER_INFO);
    setSender(reset);
    setSenderDraft(reset);
    toast.success('Sender details reset to PrettyGlitz defaults.');
  };

  const handleDownloadPdf = async () => {
    if (!order) return;
    setDownloading(true);
    try {
      if (activeTab === 'label') {
        await downloadThermalShippingLabelPdf(order, sender);
        toast.success(`Downloaded 3" Shipping Label PDF (${order.orderId})`);
      } else {
        await downloadThermalInvoicePdf(order, sender);
        toast.success(`Downloaded 3" Order Invoice PDF (${order.orderId})`);
      }
    } catch (err) {
      console.error('Download PDF failed:', err);
      toast.error('Failed to generate 80mm PDF download.');
    } finally {
      setDownloading(false);
    }
  };

  const handlePrintThermal = async () => {
    if (!order) return;
    setPrinting(true);
    try {
      await printThermalCanvas80mm(activeTab, order, sender);
    } catch (err) {
      console.error('Thermal print failed:', err);
      toast.error('Unable to open print dialog.');
    } finally {
      setPrinting(false);
    }
  };

  if (!isOpen || !order) return null;

  return (
    <AnimatePresence>
      <motion.div
        key="thermal-studio-backdrop"
        initial={{ opacity: 0 }}
        animate={{ opacity: 1 }}
        exit={{ opacity: 0 }}
        onClick={onClose}
        style={{
          position: 'fixed',
          inset: 0,
          zIndex: 1200,
          background: 'rgba(5, 4, 9, 0.84)',
          backdropFilter: 'blur(8px)',
          WebkitBackdropFilter: 'blur(8px)',
          display: 'flex',
          alignItems: 'center',
          justifyContent: 'center',
          padding: 16,
          overflowY: 'auto',
        }}
      >
        <motion.div
          key="thermal-studio-panel"
          initial={{ opacity: 0, scale: 0.96, y: 12 }}
          animate={{ opacity: 1, scale: 1, y: 0 }}
          exit={{ opacity: 0, scale: 0.96, y: 12 }}
          transition={{ duration: 0.18 }}
          onClick={(e) => e.stopPropagation()}
          style={{
            width: '100%',
            maxWidth: 600,
            maxHeight: '94vh',
            display: 'flex',
            flexDirection: 'column',
            background: '#14131E',
            border: '1px solid rgba(201, 168, 76, 0.3)',
            borderRadius: 20,
            boxShadow: '0 28px 80px rgba(0, 0, 0, 0.78)',
            overflow: 'hidden',
          }}
        >
          {/* Header */}
          <div
            style={{
              padding: '16px 20px',
              borderBottom: '1px solid rgba(255, 255, 255, 0.08)',
              display: 'flex',
              alignItems: 'center',
              justifyContent: 'space-between',
              gap: 12,
              background: 'rgba(255, 255, 255, 0.02)',
            }}
          >
            <div>
              <div style={{ fontWeight: 800, fontSize: '1.05rem', color: '#FAF9FC', fontFamily: 'Outfit, sans-serif' }}>
                3-Inch Thermal Roll Studio
              </div>
              <div style={{ fontSize: '0.75rem', color: '#ACA6B8', marginTop: 2 }}>
                Order #{order.orderId} • Exact 80mm × auto roll format
              </div>
            </div>

            <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
              <button
                type="button"
                onClick={() => setShowSenderEditor((prev) => !prev)}
                style={{
                  display: 'inline-flex',
                  alignItems: 'center',
                  gap: 6,
                  padding: '6px 11px',
                  borderRadius: 9,
                  background: showSenderEditor ? 'rgba(201, 168, 76, 0.2)' : 'rgba(255, 255, 255, 0.06)',
                  border: showSenderEditor ? '1px solid rgba(201, 168, 76, 0.45)' : '1px solid rgba(255, 255, 255, 0.12)',
                  color: showSenderEditor ? '#E8CE8A' : '#E4E0EE',
                  fontSize: '0.74rem',
                  fontWeight: 700,
                  cursor: 'pointer',
                }}
              >
                <Settings2 size={14} />
                <span>From Address</span>
              </button>
              <button
                type="button"
                onClick={onClose}
                aria-label="Close thermal print studio"
                style={{
                  width: 32,
                  height: 32,
                  borderRadius: '50%',
                  background: 'rgba(255, 255, 255, 0.08)',
                  border: '1px solid rgba(255, 255, 255, 0.12)',
                  color: '#FAF9FC',
                  display: 'flex',
                  alignItems: 'center',
                  justifyContent: 'center',
                  cursor: 'pointer',
                }}
              >
                <X size={16} />
              </button>
            </div>
          </div>

          {/* Document Type Tabs */}
          <div
            style={{
              padding: '12px 20px',
              display: 'flex',
              gap: 10,
              borderBottom: '1px solid rgba(255, 255, 255, 0.07)',
              background: '#100F19',
            }}
          >
            <button
              type="button"
              onClick={() => setActiveTab('invoice')}
              style={{
                flex: 1,
                display: 'flex',
                alignItems: 'center',
                justifyContent: 'center',
                gap: 7,
                padding: '9px 12px',
                borderRadius: 11,
                border: activeTab === 'invoice' ? '1px solid rgba(201, 168, 76, 0.5)' : '1px solid rgba(255, 255, 255, 0.08)',
                background: activeTab === 'invoice' ? 'rgba(201, 168, 76, 0.15)' : 'rgba(255, 255, 255, 0.03)',
                color: activeTab === 'invoice' ? '#FDE68A' : '#ACA6B8',
                fontWeight: 700,
                fontSize: '0.82rem',
                cursor: 'pointer',
              }}
            >
              <FileText size={15} />
              <span>Order Invoice (With Logo)</span>
            </button>

            <button
              type="button"
              onClick={() => setActiveTab('label')}
              style={{
                flex: 1,
                display: 'flex',
                alignItems: 'center',
                justifyContent: 'center',
                gap: 7,
                padding: '9px 12px',
                borderRadius: 11,
                border: activeTab === 'label' ? '1px solid rgba(139, 92, 246, 0.5)' : '1px solid rgba(255, 255, 255, 0.08)',
                background: activeTab === 'label' ? 'rgba(139, 92, 246, 0.16)' : 'rgba(255, 255, 255, 0.03)',
                color: activeTab === 'label' ? '#DDD6FE' : '#ACA6B8',
                fontWeight: 700,
                fontSize: '0.82rem',
                cursor: 'pointer',
              }}
            >
              <Tag size={15} />
              <span>Shipping Label (From &amp; To)</span>
            </button>
          </div>

          {/* Collapsible Sender ("From") Settings Drawer */}
          {showSenderEditor && (
            <form
              onSubmit={handleSaveSender}
              style={{
                padding: '14px 20px',
                background: 'rgba(201, 168, 76, 0.06)',
                borderBottom: '1px solid rgba(201, 168, 76, 0.2)',
                display: 'flex',
                flexDirection: 'column',
                gap: 10,
              }}
            >
              <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between' }}>
                <span style={{ fontSize: '0.76rem', fontWeight: 700, color: '#E8CE8A', textTransform: 'uppercase', letterSpacing: '0.05em' }}>
                  Dispatch / Sender (&quot;From&quot;) Details
                </span>
                <button
                  type="button"
                  onClick={handleResetSender}
                  style={{
                    display: 'inline-flex',
                    alignItems: 'center',
                    gap: 4,
                    background: 'transparent',
                    border: 'none',
                    color: '#ACA6B8',
                    fontSize: '0.72rem',
                    cursor: 'pointer',
                  }}
                >
                  <RotateCcw size={12} /> Reset Default
                </button>
              </div>

              <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 8 }}>
                <input
                  type="text"
                  className="admin-input"
                  placeholder="Sender Name (PrettyGlitz)"
                  value={senderDraft.name}
                  onChange={(e) => setSenderDraft((s) => ({ ...s, name: e.target.value }))}
                  style={{ height: 34, fontSize: '0.78rem' }}
                />
                <input
                  type="text"
                  className="admin-input"
                  placeholder="Dispatch Phone (+91 ...)"
                  value={senderDraft.phone}
                  onChange={(e) => setSenderDraft((s) => ({ ...s, phone: e.target.value }))}
                  style={{ height: 34, fontSize: '0.78rem' }}
                />
                <input
                  type="text"
                  className="admin-input"
                  placeholder="Door No, Street / Atelier Name"
                  value={senderDraft.addressLine1}
                  onChange={(e) => setSenderDraft((s) => ({ ...s, addressLine1: e.target.value }))}
                  style={{ height: 34, fontSize: '0.78rem' }}
                />
                <input
                  type="text"
                  className="admin-input"
                  placeholder="City, State - Pincode"
                  value={senderDraft.addressLine2}
                  onChange={(e) => setSenderDraft((s) => ({ ...s, addressLine2: e.target.value }))}
                  style={{ height: 34, fontSize: '0.78rem' }}
                />
                <input
                  type="text"
                  className="admin-input"
                  placeholder="GSTIN (Optional - Invoice only)"
                  value={senderDraft.gstin}
                  onChange={(e) => setSenderDraft((s) => ({ ...s, gstin: e.target.value }))}
                  style={{ height: 34, fontSize: '0.78rem', gridColumn: '1 / -1' }}
                />
              </div>

              <div style={{ display: 'flex', justifyContent: 'flex-end', gap: 8 }}>
                <button
                  type="button"
                  onClick={() => setShowSenderEditor(false)}
                  className="btn-secondary"
                  style={{ padding: '6px 12px', fontSize: '0.76rem', borderRadius: 8 }}
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  className="btn-primary"
                  style={{ padding: '6px 14px', fontSize: '0.76rem', borderRadius: 8, display: 'inline-flex', alignItems: 'center', gap: 5 }}
                >
                  <Check size={14} /> Save &amp; Update Preview
                </button>
              </div>
            </form>
          )}

          {/* Thermal 80mm Paper Roll Preview Area */}
          <div
            style={{
              flex: 1,
              overflowY: 'auto',
              padding: '22px 18px',
              background: '#0A0A0F',
              display: 'flex',
              flexDirection: 'column',
              alignItems: 'center',
            }}
          >
            <div style={{ fontSize: '0.7rem', color: '#8E889D', marginBottom: 10, letterSpacing: '0.06em', textTransform: 'uppercase' }}>
              3&quot; (80mm) Thermal Roll Preview
            </div>

            {rendering ? (
              <div style={{ padding: '60px 20px', color: '#ACA6B8', fontSize: '0.84rem' }}>
                Generating crisp 80mm roll...
              </div>
            ) : previewUrl ? (
              <div
                style={{
                  width: '100%',
                  maxWidth: 326,
                  background: '#FFFFFF',
                  borderRadius: 6,
                  boxShadow: '0 14px 40px rgba(0, 0, 0, 0.65)',
                  overflow: 'hidden',
                  border: '1px solid rgba(255, 255, 255, 0.16)',
                }}
              >
                <img
                  src={previewUrl}
                  alt={activeTab === 'label' ? '3-inch shipping label preview' : '3-inch order invoice preview'}
                  style={{ display: 'block', width: '100%', height: 'auto' }}
                />
              </div>
            ) : null}
          </div>

          {/* Sticky Footer Actions */}
          <div
            style={{
              padding: '14px 20px',
              borderTop: '1px solid rgba(255, 255, 255, 0.08)',
              background: '#14131E',
              display: 'flex',
              gap: 10,
              flexWrap: 'wrap',
            }}
          >
            <button
              type="button"
              onClick={handlePrintThermal}
              disabled={printing || rendering}
              className="btn-secondary"
              style={{
                flex: 1,
                minWidth: 150,
                display: 'inline-flex',
                alignItems: 'center',
                justifyContent: 'center',
                gap: 7,
                padding: '10px 14px',
                borderRadius: 12,
                fontSize: '0.84rem',
                fontWeight: 700,
              }}
            >
              <Printer size={16} />
              <span>{printing ? 'Opening Print...' : 'Print 3" Roll'}</span>
            </button>

            <button
              type="button"
              onClick={handleDownloadPdf}
              disabled={downloading || rendering}
              className="btn-primary"
              style={{
                flex: 1.35,
                minWidth: 185,
                display: 'inline-flex',
                alignItems: 'center',
                justifyContent: 'center',
                gap: 7,
                padding: '10px 16px',
                borderRadius: 12,
                fontSize: '0.84rem',
                fontWeight: 700,
              }}
            >
              <Download size={16} />
              <span>
                {downloading
                  ? 'Building PDF...'
                  : activeTab === 'label'
                  ? 'Download Label (80mm PDF)'
                  : 'Download Invoice (80mm PDF)'}
              </span>
            </button>
          </div>
        </motion.div>
      </motion.div>
    </AnimatePresence>
  );
};

export default ThermalPrintModal;
