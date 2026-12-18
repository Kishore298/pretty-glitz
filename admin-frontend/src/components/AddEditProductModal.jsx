import React, { useState, useEffect } from 'react';
import {
  X,
  Plus,
  Trash2,
  Gem,
  Tag,
  Star,
  Eye,
  CheckCircle2,
  Upload,
  AlertCircle
} from 'lucide-react';
import { motion, AnimatePresence } from 'framer-motion';
import toast from 'react-hot-toast';
import api from '../utils/api';
import BangleVariationManager from './BangleVariationManager';
import AdminDropdown from './AdminDropdown';
import ConfirmModal from './ConfirmModal';
import { fastPrepareImageForUpload } from '../utils/imageDimensionHelper';

const field = (label, children, hint) => (
  <div style={{ minWidth: 0 }}>
    <label style={{ display: 'block', fontSize: '0.78rem', color: 'var(--text-secondary)', fontWeight: 600, marginBottom: 7, letterSpacing: '0.04em', textTransform: 'uppercase' }}>
      {label}
    </label>
    {children}
    {hint && <p className="form-note-hint" style={{ fontSize: '0.74rem', color: 'var(--text-muted)', marginTop: 4, marginBottom: 0 }}>{hint}</p>}
  </div>
);

const AddEditProductModal = ({ isOpen, onClose, productId, onSuccess, isOfferPreset = false }) => {
  const isEdit = Boolean(productId);

  const [formData, setFormData] = useState({
    name: '',
    description: '',
    price: '',
    originalPrice: '',
    category: '',
    subcategoryId: '',
    isBestseller: false,
    isFlagship: false,
    isOffer: isOfferPreset,
    isActive: true,
    inStock: true,
    inStockCount: null,
    sizes: [],
    colorVariants: [],
    images: [],
    giftBoxDetails: '',
    packagingType: '',
    packagingQuantity: 1,
  });
  const [categories, setCategories] = useState([]);
  const [subcategories, setSubcategories] = useState([]);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState('');
  const [uploadingImage, setUploadingImage] = useState(false);
  const [missingImagesConfirm, setMissingImagesConfirm] = useState({ open: false, names: '', count: 0 });

  useEffect(() => {
    if (isOpen) {
      fetchCategories();
      fetchSubcategories();
      if (isEdit) fetchProduct();
      else {
        setFormData({
          name: '',
          description: '',
          price: '',
          originalPrice: '',
          category: categories.length > 0 ? categories[0].name : '',
          subcategoryId: '',
          isBestseller: false,
          isFlagship: false,
          isOffer: isOfferPreset,
          isActive: true,
          inStock: true,
          inStockCount: null,
          sizes: [],
          colorVariants: [],
          images: [],
          giftBoxDetails: '',
          packagingType: '',
          packagingQuantity: 1,
        });
      }
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [productId, isOpen]);

  const fetchCategories = async () => {
    const { data } = await api.get('/categories');
    setCategories(data);
    if (!isEdit && data.length > 0 && !formData.category) {
      setFormData((prev) => ({ ...prev, category: data[0].name }));
    }
  };

  const fetchSubcategories = async () => {
    try {
      const { data } = await api.get('/subcategories');
      setSubcategories(data);
    } catch (err) {
      console.error(err);
    }
  };

  const fetchProduct = async () => {
    try {
      const { data } = await api.get(`/products/${productId}`);
      setFormData({
        ...data,
        subcategoryId: typeof data.subcategoryId === 'object' && data.subcategoryId?._id
          ? data.subcategoryId._id
          : (data.subcategoryId || ''),
        colorVariants: data.colorVariants || [],
        sizes: Array.isArray(data.sizes)
          ? data.sizes.map((s, idx) => ({
              ...(s && s._id ? { _id: s._id } : {}),
              size: typeof s === 'string' ? s : (s.size || ''),
              order: s.order !== undefined ? s.order : idx,
              inStock: s.inStock !== undefined ? Boolean(s.inStock) : true,
              stockCount: s.stockCount !== undefined ? s.stockCount : 15,
              price: s.price !== undefined && s.price !== null ? s.price : '',
              originalPrice: s.originalPrice !== undefined && s.originalPrice !== null ? s.originalPrice : '',
            }))
          : [],
        isBestseller: Boolean(data.isBestseller || data.isFlagship),
        packagingType: data.packagingType || '',
        packagingQuantity: data.packagingQuantity !== undefined && data.packagingQuantity !== null ? data.packagingQuantity : 1,
      });
    } catch (err) {
      console.error(err);
      setError('Failed to fetch product details.');
    }
  };

  const handleChange = (e) => {
    const { name, value, type, checked } = e.target;
    setFormData((prev) => ({ ...prev, [name]: type === 'checkbox' ? checked : value }));
  };

  const handleAddSize = () =>
    setFormData((prev) => ({
      ...prev,
      sizes: [
        ...(prev.sizes || []),
        { size: '', order: (prev.sizes || []).length, inStock: true, stockCount: 15, price: '', originalPrice: '' },
      ],
    }));

  const handleSizeChange = (index, fieldName, value) => {
    const s = [...(formData.sizes || [])];
    s[index] = { ...s[index], [fieldName]: value };
    setFormData((prev) => ({ ...prev, sizes: s }));
  };

  const handleRemoveSize = (index) =>
    setFormData((prev) => ({
      ...prev,
      sizes: (prev.sizes || []).filter((_, i) => i !== index),
    }));

  const handleColorImageUpload = async (cIdx, e) => {
    const rawFile = e.target.files[0];
    if (!rawFile) return;

    try {
      const { file, dim } = await fastPrepareImageForUpload(rawFile);
      const form = new FormData();
      form.append('image', file);

      const { data } = await api.post('/upload', form, {
        headers: { 'Content-Type': 'multipart/form-data' },
      });
      setFormData((prev) => {
        const cv = [...(prev.colorVariants || [])];
        cv[cIdx] = {
          ...cv[cIdx],
          images: [...(cv[cIdx].images || []), { url: data.url }],
        };
        return { ...prev, colorVariants: cv };
      });
      if (dim?.isStandard) {
        toast.success(`Variant photo: ${dim.width}×${dim.height}px (${dim.label})`);
      } else if (dim) {
        toast(`Photo: ${dim.width}×${dim.height}px. Studio standard is 1080×1350 (4:5) or 1200×1200.`, {
          icon: '📐',
          duration: 3500,
        });
      }
    } catch (err) {
      setError('Failed to upload image for colour variant.');
      toast.error('Failed to upload image for colour variant.');
    } finally {
      e.target.value = null;
    }
  };

  const handleImageUpload = async (e) => {
    const rawFile = e.target.files[0];
    if (!rawFile) return;

    setUploadingImage(true);
    try {
      const { file, dim } = await fastPrepareImageForUpload(rawFile);
      const form = new FormData();
      form.append('image', file);

      const { data } = await api.post('/upload', form, {
        headers: { 'Content-Type': 'multipart/form-data' },
      });
      setFormData((prev) => ({
        ...prev,
        images: [...(prev.images || []), { url: data.url }],
      }));
      if (dim?.isStandard) {
        toast.success(`Photo: ${dim.width}×${dim.height}px (${dim.label})`);
      } else if (dim) {
        toast(`Photo: ${dim.width}×${dim.height}px. Studio standard is 1080×1350 (4:5) or 1200×1200.`, {
          icon: '📐',
          duration: 3500,
        });
      }
    } catch (err) {
      setError('Failed to upload image. Please try again.');
      toast.error('Failed to upload image. Please try again.');
    } finally {
      setUploadingImage(false);
      e.target.value = null;
    }
  };

  const handleSubmit = async (e) => {
    e.preventDefault();
    setSaving(true);
    setError('');

    const trimmedCat = (formData.category || '').trim();
    const isDesignerGlassBangles = /^(designer\s+)?glass\s+bangles$/i.test(trimmedCat);
    const isJumkhas = /jh?umkh?as?/i.test(trimmedCat);
    const isArtificialFlowers = /^artificial\s+flowers$/i.test(trimmedCat);

    // Mandatory subcategory check for Designer Glass Bangles and Artificial Flowers
    if ((isDesignerGlassBangles || isArtificialFlowers) && !String(formData.subcategoryId || '').trim()) {
      const msg = `Please select a Subcategory / Type for ${isDesignerGlassBangles ? 'Designer Glass Bangles' : 'Artificial Flowers'}.`;
      setError(msg);
      toast.error(msg);
      setSaving(false);
      return;
    }

    // Validate per-size labels, stock & prices for Artificial Flowers (Strings / Center Clip String)
    const pickedSubObj = subcategories.find((s) => String(s._id) === String(formData.subcategoryId || ''));
    const isFlowerSizeSub =
      isArtificialFlowers && /^(strings?|center\s*clip\s*strings?)$/i.test((pickedSubObj?.name || '').trim());
    if (isFlowerSizeSub && Array.isArray(formData.sizes) && formData.sizes.length > 0) {
      const baseNumPrice = Number(formData.price);
      for (const s of formData.sizes) {
        if (!s.size || !String(s.size).trim()) {
          setError('Please enter a size label (e.g. 12 inch) for every size row.');
          setSaving(false);
          return;
        }
        if ((Number(s.stockCount) || 0) < 0) {
          setError(`Stock quantity cannot be negative for size "${s.size}".`);
          setSaving(false);
          return;
        }
        const rowPrice = s.price !== '' && s.price !== null && s.price !== undefined ? Number(s.price) : NaN;
        if ((!Number.isFinite(rowPrice) || rowPrice <= 0) && (!Number.isFinite(baseNumPrice) || baseNumPrice <= 0)) {
          setError(`Please enter a selling price (₹) for size "${s.size}".`);
          setSaving(false);
          return;
        }
        const rowOrig = s.originalPrice !== '' && s.originalPrice !== null && s.originalPrice !== undefined ? Number(s.originalPrice) : NaN;
        if (Number.isFinite(rowOrig) && rowOrig > 0 && Number.isFinite(rowPrice) && rowPrice > 0 && rowOrig < rowPrice) {
          setError(`Original MRP (₹${rowOrig}) cannot be less than selling price (₹${rowPrice}) for size "${s.size}".`);
          setSaving(false);
          return;
        }
      }
    }

    // Perform comprehensive colour variation validation (Designer Glass Bangles & Jumkhas with colors)
    if (isDesignerGlassBangles || isJumkhas) {
      const variants = formData.colorVariants || [];
      if (variants.length > 0) {
        // 1. Check for empty colour names
        const hasEmptyName = variants.some((c) => !c.colorName || !c.colorName.trim());
        if (hasEmptyName) {
          setError('Please provide a colour name for every colour variation.');
          setSaving(false);
          return;
        }

        // 2. Prevent duplicate colour names
        const nameSet = new Set();
        for (const c of variants) {
          const lower = c.colorName.trim().toLowerCase();
          if (nameSet.has(lower)) {
            setError(`Duplicate colour detected: "${c.colorName}". Each colour variation must have a unique name.`);
            setSaving(false);
            return;
          }
          nameSet.add(lower);
        }

        // 3. Validate size labels & stock quantities (Bangles only; Jumkhas has no size variants)
        if (isDesignerGlassBangles) {
          for (const c of variants) {
            for (const s of c.sizes || []) {
              if (!s.size || !s.size.trim()) {
                setError(`Please provide a size label for all sizes in "${c.colorName}".`);
                setSaving(false);
                return;
              }
              if ((s.stockCount ?? 0) < 0) {
                setError(`Stock quantity cannot be negative for size "${s.size}" in "${c.colorName}".`);
                setSaving(false);
                return;
              }
            }
          }
        }

        // 4. Missing images warning confirmation
        const missingImageVariants = variants.filter(
          (c) => !c.images || c.images.length === 0
        );
        if (missingImageVariants.length > 0) {
          const namesStr = missingImageVariants.map((c) => c.colorName).join(', ');
          setSaving(false);
          setMissingImagesConfirm({
            open: true,
            names: namesStr,
            count: missingImageVariants.length,
          });
          return;
        }

        // 5. Ensure at least one variant is marked default
        const hasDefault = variants.some((c) => c.isDefault);
        if (!hasDefault && variants.length > 0) {
          variants[0].isDefault = true;
        }
      }
    }

    await performSave();
  };

  const performSave = async () => {
    setSaving(true);
    setError('');
    const variants = formData.colorVariants || [];
    if (variants.length > 0) {
      const hasDefault = variants.some((c) => c.isDefault);
      if (!hasDefault) {
        variants[0].isDefault = true;
      }
    }

    const payload = { ...formData };
    const pickedSubForPayload = subcategories.find((s) => String(s._id) === String(formData.subcategoryId || ''));
    const isFlowerSizePayload =
      /^artificial\s+flowers$/i.test((formData.category || '').trim()) &&
      /^(strings?|center\s*clip\s*strings?)$/i.test((pickedSubForPayload?.name || '').trim());
    if (isFlowerSizePayload && Array.isArray(formData.sizes)) {
      const pricedRows = formData.sizes
        .map((s) => ({
          price: Number(s.price),
          originalPrice: Number(s.originalPrice),
          inStock: s.inStock !== false && (Number(s.stockCount) || 0) > 0,
        }))
        .filter((s) => Number.isFinite(s.price) && s.price > 0);
      if (pricedRows.length > 0) {
        const pool = pricedRows.filter((s) => s.inStock);
        const lowest = (pool.length > 0 ? pool : pricedRows).reduce((min, cur) => (cur.price < min.price ? cur : min));
        payload.price = lowest.price;
        if (Number.isFinite(lowest.originalPrice) && lowest.originalPrice > lowest.price) {
          payload.originalPrice = lowest.originalPrice;
        }
      }
    }

    try {
      if (isEdit) {
        await api.put(`/products/${productId}`, payload);
      } else {
        await api.post('/products', payload);
      }
      if (onSuccess) onSuccess();
      onClose();
    } catch (err) {
      const msg = err.response?.data?.message || 'Error saving product. Please verify fields and try again.';
      setError(msg);
      toast.error(msg);
    } finally {
      setSaving(false);
    }
  };

  return (
    <AnimatePresence>
      {isOpen && (
        <div
          className="admin-modal-overlay"
          style={{
            position: 'fixed',
            inset: 0,
            background: 'rgba(7, 6, 11, 0.78)',
            backdropFilter: 'blur(10px)',
            WebkitBackdropFilter: 'blur(10px)',
            zIndex: 1000,
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'center',
          }}
        >
          <motion.div
            initial={{ opacity: 0, scale: 0.94, y: 16 }}
            animate={{ opacity: 1, scale: 1, y: 0 }}
            exit={{ opacity: 0, scale: 0.95, y: 8 }}
            transition={{ duration: 0.22, ease: [0.16, 1, 0.3, 1] }}
            onClick={(e) => e.stopPropagation()}
            style={{
              background: 'linear-gradient(180deg, #181726 0%, #12111A 100%)',
              width: '100%',
              maxWidth: 840,
              maxHeight: '92vh',
              overflowY: 'auto',
              border: '1px solid rgba(201, 168, 76, 0.25)',
              position: 'relative',
              boxShadow: '0 24px 60px rgba(0, 0, 0, 0.7)',
            }}
            className="admin-modal-card no-scrollbar"
          >
            <button
              type="button"
              onClick={onClose}
              style={{
                position: 'absolute',
                top: 16,
                right: 16,
                background: 'rgba(255, 255, 255, 0.05)',
                border: '1px solid var(--card-border)',
                color: 'var(--text-secondary)',
                cursor: 'pointer',
                width: 34,
                height: 34,
                borderRadius: 10,
                display: 'flex',
                alignItems: 'center',
                justifyContent: 'center',
                transition: 'all 0.15s ease',
              }}
              onMouseEnter={(e) => (e.currentTarget.style.color = '#FFFFFF')}
              onMouseLeave={(e) => (e.currentTarget.style.color = 'var(--text-secondary)')}
            >
              <X size={18} />
            </button>

            {/* Header */}
            <div style={{ marginBottom: 20, paddingRight: 42 }}>
              <div style={{ display: 'flex', alignItems: 'center', gap: 10, marginBottom: 6 }}>
                <div
                  style={{
                    width: 36,
                    height: 36,
                    borderRadius: 10,
                    background: 'rgba(201, 168, 76, 0.12)',
                    display: 'flex',
                    alignItems: 'center',
                    justifyContent: 'center',
                    color: 'var(--accent-gold)',
                    flexShrink: 0,
                  }}
                >
                  <Gem size={18} />
                </div>
                <h2
                  style={{
                    fontFamily: 'Outfit, sans-serif',
                    fontSize: 'clamp(1.2rem, 3.5vw, 1.5rem)',
                    fontWeight: 800,
                    color: 'var(--text-primary)',
                    margin: 0,
                    letterSpacing: '-0.01em',
                  }}
                >
                  {isEdit ? 'Edit Catalog Piece' : 'Add New Jewellery Piece'}
                </h2>
              </div>
              <p style={{ color: 'var(--text-secondary)', fontSize: '0.84rem', margin: 0 }}>
                {isEdit
                  ? 'Update product pricing, gallery photos, sizes, and collection visibility'
                  : 'Add a new product with multiple angles, sizes, and stock availability'}
              </p>
            </div>

            {error && (
              <div
                style={{
                  background: 'rgba(239, 68, 68, 0.12)',
                  border: '1px solid rgba(239, 68, 68, 0.25)',
                  color: '#F87171',
                  padding: '12px 16px',
                  borderRadius: 12,
                  marginBottom: 20,
                  fontSize: '0.88rem',
                  display: 'flex',
                  alignItems: 'center',
                  gap: 8,
                }}
              >
                <AlertCircle size={16} />
                <span>{error}</span>
              </div>
            )}

            <form onSubmit={handleSubmit}>
              {/* Basic Info */}
              <div className="admin-form-section">
                <div style={{ display: 'flex', alignItems: 'center', gap: 6, marginBottom: 14 }}>
                  <span style={{ fontSize: '0.74rem', color: 'var(--accent-gold)', fontWeight: 700, letterSpacing: '0.08em', textTransform: 'uppercase' }}>
                    1. Product Overview
                  </span>
                </div>
                <div style={{ display: 'flex', flexDirection: 'column', gap: 14 }}>
                  <div className="admin-form-grid-2 is-name-cat">
                    {field(
                      'Product Name *',
                      <input
                        type="text"
                        name="name"
                        required
                        value={formData.name}
                        onChange={handleChange}
                        placeholder="e.g. Matte Gold Temple Kasu Bangle Set"
                        className="admin-input"
                      />
                    )}
                    {field(
                      'Main Category *',
                      <AdminDropdown
                        value={formData.category}
                        onChange={(val) =>
                          setFormData((prev) => ({
                            ...prev,
                            category: val,
                            subcategoryId: prev.category === val ? prev.subcategoryId : '',
                          }))
                        }
                        placeholder="Select Category..."
                        options={categories.map((c) => ({ value: c.name, label: c.name }))}
                        style={{ width: '100%' }}
                      />
                    )}
                  </div>

                  {(() => {
                    const hasSubcategoryField =
                      /^(designer\s+)?glass\s+bangles$/i.test(formData.category || '') ||
                      /^artificial\s+flowers$/i.test((formData.category || '').trim());
                    const hasGiftBoxField = formData.category?.toLowerCase() === 'gift box combo';
                    const hasRightCol = hasSubcategoryField || hasGiftBoxField;

                    return (
                      <div className={hasRightCol ? 'admin-form-grid-2 is-desc-sub' : undefined}>
                        {field(
                          'Description *',
                          <div style={{ minWidth: 0 }}>
                            <textarea
                              name="description"
                              required
                              rows="3"
                              value={formData.description}
                              onChange={handleChange}
                              placeholder="Detailed material, craftsmanship, styling advice..."
                              className="admin-input"
                              style={{ resize: 'vertical', width: '100%', boxSizing: 'border-box' }}
                            />
                            <span className="form-note-hint" style={{ fontSize: '0.72rem', color: 'var(--text-muted)', marginTop: 4, display: 'block', lineHeight: 1.35 }}>
                              Tip: Use separate lines, bullets (•), or "Key: Value" format (e.g. Material: Gold Plated) to automatically format specifications on the customer site.
                            </span>
                          </div>
                        )}

                        {hasRightCol && (
                          <div style={{ display: 'flex', flexDirection: 'column', gap: 14, minWidth: 0 }}>
                            {/* Subcategories are mandatory for Designer Glass Bangles and Artificial Flowers */}
                            {hasSubcategoryField &&
                              field(
                                'Subcategory / Type *',
                                <AdminDropdown
                                  value={formData.subcategoryId || ''}
                                  onChange={(val) => {
                                    const pickedSub = subcategories.find((s) => String(s._id) === String(val));
                                    const isFlowerCat = /^artificial\s+flowers$/i.test((formData.category || '').trim());
                                    const allowsSizes = /^(strings?|center\s*clip\s*strings?)$/i.test((pickedSub?.name || '').trim());
                                    setFormData((prev) => ({
                                      ...prev,
                                      subcategoryId: val,
                                      ...(isFlowerCat && !allowsSizes ? { sizes: [] } : {}),
                                    }));
                                  }}
                                  placeholder="-- Choose Subcategory (Required) --"
                                  options={[
                                    { value: '', label: '-- Choose Subcategory (Required) --' },
                                    ...subcategories
                                      .filter((s) => {
                                        if (!formData.category) return false;
                                        const sCat = (typeof s.category === 'object' ? s.category?.name : s.category) || '';
                                        if (/^(designer\s+)?glass\s+bangles$/i.test(formData.category)) {
                                          return /^(designer\s+)?glass\s+bangles$/i.test(sCat);
                                        }
                                        if (/^artificial\s+flowers$/i.test((formData.category || '').trim())) {
                                          return /^artificial\s+flowers$/i.test(sCat);
                                        }
                                        return false;
                                      })
                                      .map((s) => ({ value: s._id, label: s.name })),
                                  ]}
                                  style={{ width: '100%' }}
                                />,
                                'Required for Designer Glass Bangles & Artificial Flowers'
                              )}

                            {hasGiftBoxField &&
                              field(
                                'Combo Package Details *',
                                <textarea
                                  name="giftBoxDetails"
                                  required
                                  rows="2"
                                  value={formData.giftBoxDetails || ''}
                                  onChange={handleChange}
                                  placeholder="Items included in gift hamper..."
                                  className="admin-input"
                                  style={{ resize: 'vertical', width: '100%', boxSizing: 'border-box' }}
                                />
                              )}
                          </div>
                        )}
                      </div>
                    );
                  })()}

                  {(() => {
                    const pickedSubPrice = subcategories.find((s) => String(s._id) === String(formData.subcategoryId || ''));
                    const isFlowerSizeSubPrice =
                      /^artificial\s+flowers$/i.test((formData.category || '').trim()) &&
                      /^(strings?|center\s*clip\s*strings?)$/i.test((pickedSubPrice?.name || '').trim());
                    const hasPerSizeFlowerPrice =
                      isFlowerSizeSubPrice &&
                      (formData.sizes || []).some((s) => Number(s.price) > 0);
                    return (
                      <div className="admin-form-grid-prices">
                        {field(
                          isFlowerSizeSubPrice ? 'Base / Starting Price (₹)' : 'Selling Price (₹) *',
                          <input
                            type="number"
                            name="price"
                            required={!hasPerSizeFlowerPrice}
                            value={formData.price}
                            onChange={handleChange}
                            placeholder={isFlowerSizeSubPrice ? 'Auto-set from lowest size price' : 'e.g. 999'}
                            className="admin-input"
                          />,
                          isFlowerSizeSubPrice
                            ? 'Optional when size prices are set below — auto-updates to the lowest size price.'
                            : undefined
                        )}
                        {field(
                          'Original MRP Price (₹)',
                          <input
                            type="number"
                            name="originalPrice"
                            value={formData.originalPrice}
                            onChange={handleChange}
                            placeholder="e.g. 1499 (optional, for discount slash)"
                            className="admin-input"
                          />
                        )}
                        {field(
                          'Quantity / Packaging Unit',
                          <div style={{ display: 'grid', gridTemplateColumns: '90px 1fr', gap: 8 }}>
                            <input
                              type="number"
                              min="1"
                              name="packagingQuantity"
                              value={formData.packagingQuantity !== undefined ? formData.packagingQuantity : 1}
                              onChange={handleChange}
                              placeholder="Qty (e.g. 1)"
                              className="admin-input"
                              title="Quantity / Count (e.g. 1, 2, 4, 12)"
                            />
                            <AdminDropdown
                              value={formData.packagingType || ''}
                              onChange={(val) => setFormData((prev) => ({ ...prev, packagingType: val }))}
                              placeholder="-- Unit --"
                              options={[
                                { value: '', label: '-- Unit --' },
                                { value: 'Set', label: 'Set' },
                                { value: 'Dozen', label: 'Dozen' },
                                { value: 'Pieces', label: 'Pieces' },
                                { value: 'Pair', label: 'Pair' },
                                { value: 'Pack', label: 'Pack' },
                                { value: 'Box', label: 'Box' },
                              ]}
                              style={{ width: '100%' }}
                            />
                          </div>,
                          formData.packagingType
                            ? `Display preview: ₹${formData.price || '380'}${formData.originalPrice ? ` ₹${formData.originalPrice}` : ''} (${(() => {
                                const qty = formData.packagingQuantity && Number(formData.packagingQuantity) > 0 ? Number(formData.packagingQuantity) : 1;
                                const unit = (formData.packagingType || '').trim();
                                const lower = unit.toLowerCase();
                                if (lower === 'set') return `${qty} ${qty > 1 ? 'Sets' : 'Set'}`;
                                if (lower === 'dozen') return `${qty} Dozen`;
                                if (lower === 'pieces' || lower === 'piece') return `${qty} ${qty === 1 ? 'Piece' : 'Pieces'}`;
                                if (lower === 'pair' || lower === 'pairs') return `${qty} ${qty === 1 ? 'Pair' : 'Pairs'}`;
                                if (lower === 'pack' || lower === 'packs') return `${qty} ${qty === 1 ? 'Pack' : 'Packs'}`;
                                if (lower === 'box' || lower === 'boxes') return `${qty} ${qty === 1 ? 'Box' : 'Boxes'}`;
                                return `${qty} ${unit}`;
                              })()})`
                            : 'Define the number and unit (e.g. 1 Set, 2 Dozen, 6 Pieces)'
                        )}
                      </div>
                    );
                  })()}
                </div>
              </div>

              {/* TIER 1: Colour Variations (Designer Glass Bangles with sizes, Jumkhas / Jhumkas without sizes) */}
              {(/^(designer\s+)?glass\s+bangles$/i.test((formData.category || '').trim()) ||
                /jh?umkh?as?/i.test((formData.category || '').trim())) && (
                <BangleVariationManager
                  colorVariants={formData.colorVariants || []}
                  allowSizes={/^(designer\s+)?glass\s+bangles$/i.test((formData.category || '').trim())}
                  onChange={(newVariants) =>
                    setFormData((prev) => ({ ...prev, colorVariants: newVariants }))
                  }
                  onUploadImage={handleColorImageUpload}
                />
              )}

              {/* TIER 2: Size-Wise Stock Toggles (Other Bangles, Kids Bangles, & Artificial Flowers: Strings / Center Clip String) */}
              {(() => {
                const catTrimmed = (formData.category || '').trim();
                const isGlassBangles = /^(designer\s+)?glass\s+bangles$/i.test(catTrimmed);
                const isJumkhas = /jh?umkh?as?/i.test(catTrimmed);
                const hasColorVariantsAdded = Array.isArray(formData.colorVariants) && formData.colorVariants.length > 0;
                const isOtherBangles = !isGlassBangles && catTrimmed.toLowerCase().includes('bangle');
                const isKidsCollection = /kids/i.test(catTrimmed);
                const isArtificialFlowers = /^artificial\s+flowers$/i.test(catTrimmed);
                const selectedSub = subcategories.find((s) => String(s._id) === String(formData.subcategoryId || ''));
                const isFlowerSizeSub =
                  isArtificialFlowers && /^(strings?|center\s*clip\s*strings?)$/i.test((selectedSub?.name || '').trim());
                const showSizeInventory = isOtherBangles || isKidsCollection || isFlowerSizeSub;
                const FLOWER_LENGTH_PRESETS = ['8 inch', '12 inch', '16 inch', '24 inch', '32 inch'];

                if (showSizeInventory) {
                  return (
                    <div className="admin-form-section" style={{ display: 'flex', flexDirection: 'column', gap: 16 }}>
                      <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', flexWrap: 'wrap', gap: 10 }}>
                        <div>
                          <span style={{ fontSize: '0.74rem', color: 'var(--accent-gold)', fontWeight: 700, letterSpacing: '0.08em', textTransform: 'uppercase', display: 'block' }}>
                            {isFlowerSizeSub ? '2. Size-Wise Pricing & Stock' : '2. Size-Wise Inventory & Stock Toggles'}
                          </span>
                          <span style={{ fontSize: '0.75rem', color: 'var(--text-muted)' }}>
                            {isFlowerSizeSub
                              ? `Add length options (e.g. 8 inch, 12 inch, 16 inch) with individual price (₹), optional MRP, and stock for ${selectedSub?.name || 'this item'}.`
                              : isKidsCollection
                              ? 'Manage custom kids bangle sizes and individual stock availability.'
                              : `Manage sizes and individual stock availability for ${formData.category}.`}
                          </span>
                        </div>
                        <button
                          type="button"
                          onClick={handleAddSize}
                          className="btn-primary"
                          style={{ padding: '6px 14px', fontSize: '0.78rem', gap: 6 }}
                        >
                          <Plus size={14} /> Add Size
                        </button>
                      </div>

                      {isFlowerSizeSub && (
                        <div style={{ display: 'flex', alignItems: 'center', flexWrap: 'wrap', gap: 6 }}>
                          <span style={{ fontSize: '0.72rem', color: 'var(--text-muted)', marginRight: 2 }}>Quick Add:</span>
                          {FLOWER_LENGTH_PRESETS.map((preset) => {
                            const exists = (formData.sizes || []).some(
                              (s) => (s.size || '').trim().toLowerCase() === preset.toLowerCase()
                            );
                            return (
                              <button
                                key={preset}
                                type="button"
                                disabled={exists}
                                onClick={() =>
                                  setFormData((prev) => ({
                                    ...prev,
                                    sizes: [
                                      ...(prev.sizes || []),
                                      {
                                        size: preset,
                                        order: (prev.sizes || []).length,
                                        inStock: true,
                                        stockCount: 15,
                                        price: '',
                                        originalPrice: '',
                                      },
                                    ],
                                  }))
                                }
                                style={{
                                  padding: '4px 10px',
                                  borderRadius: 999,
                                  fontSize: '0.72rem',
                                  fontWeight: 600,
                                  cursor: exists ? 'default' : 'pointer',
                                  background: exists ? 'rgba(16, 185, 129, 0.14)' : 'rgba(255, 255, 255, 0.05)',
                                  color: exists ? '#10B981' : 'var(--text-secondary)',
                                  border: exists ? '1px solid rgba(16, 185, 129, 0.35)' : '1px solid var(--card-border)',
                                }}
                              >
                                {exists ? `✓ ${preset}` : `+ ${preset}`}
                              </button>
                            );
                          })}
                        </div>
                      )}

                      <div
                        style={{
                          display: 'grid',
                          gridTemplateColumns: isFlowerSizeSub
                            ? 'repeat(auto-fill, minmax(min(100%, 320px), 1fr))'
                            : 'repeat(auto-fill, minmax(min(100%, 245px), 1fr))',
                          gap: 10,
                        }}
                      >
                        {(formData.sizes || []).map((sizeObj, idx) => (
                          <div
                            key={idx}
                            style={{
                              display: 'flex',
                              flexDirection: isFlowerSizeSub ? 'column' : 'row',
                              alignItems: isFlowerSizeSub ? 'stretch' : 'center',
                              gap: 8,
                              background: 'rgba(255, 255, 255, 0.03)',
                              borderRadius: 10,
                              padding: isFlowerSizeSub ? '10px 12px' : '8px 12px',
                              border: '1px solid var(--card-border)',
                            }}
                          >
                            {isFlowerSizeSub ? (
                              <>
                                <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
                                  <input
                                    type="text"
                                    value={sizeObj.size}
                                    onChange={(e) => handleSizeChange(idx, 'size', e.target.value)}
                                    placeholder="e.g. 12 inch"
                                    className="admin-input"
                                    style={{ flex: 1, minWidth: 84, padding: '4px 8px', height: 32, fontSize: '0.82rem' }}
                                  />
                                  <div style={{ display: 'flex', alignItems: 'center', gap: 4 }}>
                                    <span style={{ fontSize: '0.72rem', color: 'var(--text-muted)' }}>Qty:</span>
                                    <input
                                      type="number"
                                      min="0"
                                      value={sizeObj.stockCount !== undefined ? sizeObj.stockCount : 15}
                                      onChange={(e) => handleSizeChange(idx, 'stockCount', e.target.value)}
                                      className="admin-input"
                                      style={{ width: 60, padding: '4px 6px', height: 32, fontSize: '0.82rem' }}
                                    />
                                  </div>
                                  <label style={{ display: 'flex', alignItems: 'center', gap: 4, cursor: 'pointer', fontSize: '0.75rem', color: sizeObj.inStock ? '#10B981' : '#EF4444' }}>
                                    <input
                                      type="checkbox"
                                      checked={Boolean(sizeObj.inStock)}
                                      onChange={(e) => handleSizeChange(idx, 'inStock', e.target.checked)}
                                    />
                                    <span>{sizeObj.inStock ? 'In' : 'Out'}</span>
                                  </label>
                                  <button
                                    type="button"
                                    onClick={() => handleRemoveSize(idx)}
                                    style={{ background: 'transparent', border: 'none', color: 'var(--text-muted)', cursor: 'pointer', padding: 4 }}
                                    title="Remove size"
                                  >
                                    <Trash2 size={13} />
                                  </button>
                                </div>
                                <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 8 }}>
                                  <div style={{ display: 'flex', alignItems: 'center', gap: 5 }}>
                                    <span style={{ fontSize: '0.72rem', color: 'var(--accent-gold)', fontWeight: 600, whiteSpace: 'nowrap' }}>₹ Price:</span>
                                    <input
                                      type="number"
                                      min="1"
                                      value={sizeObj.price !== undefined && sizeObj.price !== null ? sizeObj.price : ''}
                                      onChange={(e) => handleSizeChange(idx, 'price', e.target.value)}
                                      placeholder={formData.price ? String(formData.price) : 'e.g. 180'}
                                      className="admin-input"
                                      style={{ width: '100%', minWidth: 0, padding: '4px 8px', height: 32, fontSize: '0.82rem' }}
                                    />
                                  </div>
                                  <div style={{ display: 'flex', alignItems: 'center', gap: 5 }}>
                                    <span style={{ fontSize: '0.72rem', color: 'var(--text-muted)', whiteSpace: 'nowrap' }}>MRP:</span>
                                    <input
                                      type="number"
                                      min="1"
                                      value={sizeObj.originalPrice !== undefined && sizeObj.originalPrice !== null ? sizeObj.originalPrice : ''}
                                      onChange={(e) => handleSizeChange(idx, 'originalPrice', e.target.value)}
                                      placeholder="Optional"
                                      className="admin-input"
                                      style={{ width: '100%', minWidth: 0, padding: '4px 8px', height: 32, fontSize: '0.82rem' }}
                                    />
                                  </div>
                                </div>
                              </>
                            ) : (
                              <>
                                <input
                                  type="text"
                                  value={sizeObj.size}
                                  onChange={(e) => handleSizeChange(idx, 'size', e.target.value)}
                                  placeholder={isKidsCollection ? 'e.g. 1.6' : 'e.g. 2.4'}
                                  className="admin-input"
                                  style={{ width: 70, padding: '4px 8px', height: 32, fontSize: '0.82rem' }}
                                />
                                <div style={{ display: 'flex', alignItems: 'center', gap: 4, flex: 1 }}>
                                  <span style={{ fontSize: '0.72rem', color: 'var(--text-muted)' }}>Qty:</span>
                                  <input
                                    type="number"
                                    min="0"
                                    value={sizeObj.stockCount !== undefined ? sizeObj.stockCount : 15}
                                    onChange={(e) => handleSizeChange(idx, 'stockCount', e.target.value)}
                                    className="admin-input"
                                    style={{ width: 60, padding: '4px 6px', height: 32, fontSize: '0.82rem' }}
                                  />
                                </div>
                                <label style={{ display: 'flex', alignItems: 'center', gap: 4, cursor: 'pointer', fontSize: '0.75rem', color: sizeObj.inStock ? '#10B981' : '#EF4444' }}>
                                  <input
                                    type="checkbox"
                                    checked={Boolean(sizeObj.inStock)}
                                    onChange={(e) => handleSizeChange(idx, 'inStock', e.target.checked)}
                                  />
                                  <span>{sizeObj.inStock ? 'In' : 'Out'}</span>
                                </label>
                                <button
                                  type="button"
                                  onClick={() => handleRemoveSize(idx)}
                                  style={{ background: 'transparent', border: 'none', color: 'var(--text-muted)', cursor: 'pointer', padding: 4 }}
                                  title="Remove size"
                                >
                                  <Trash2 size={13} />
                                </button>
                              </>
                            )}
                          </div>
                        ))}
                      </div>
                    </div>
                  );
                }

                if (!isGlassBangles && !(isJumkhas && hasColorVariantsAdded)) {
                  return (
                    <div className="admin-form-section" style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', flexWrap: 'wrap', gap: 12 }}>
                      <div style={{ minWidth: 0, flex: '1 1 220px' }}>
                        <span style={{ fontSize: '0.74rem', color: 'var(--accent-gold)', fontWeight: 700, letterSpacing: '0.08em', textTransform: 'uppercase', display: 'block' }}>
                          2. Product Stock Availability
                        </span>
                        <span style={{ fontSize: '0.75rem', color: 'var(--text-muted)' }}>
                          {isArtificialFlowers && !formData.subcategoryId
                            ? 'Select Strings or Center Clip String subcategory above if this piece requires inch sizes.'
                            : 'Toggle availability and optionally set stock count for this piece.'}
                        </span>
                      </div>
                      <div style={{ display: 'flex', alignItems: 'center', gap: 14, flexWrap: 'wrap' }}>
                        <div style={{ display: 'flex', alignItems: 'center', gap: 6 }}>
                          <span style={{ fontSize: '0.75rem', color: 'var(--text-muted)' }}>Stock Qty:</span>
                          <input
                            type="number"
                            min="0"
                            name="inStockCount"
                            value={formData.inStockCount ?? ''}
                            onChange={handleChange}
                            placeholder="Optional"
                            className="admin-input"
                            style={{ width: 84, padding: '4px 8px', height: 32, fontSize: '0.82rem' }}
                          />
                        </div>
                        <label style={{ display: 'flex', alignItems: 'center', gap: 8, cursor: 'pointer', fontSize: '0.88rem', fontWeight: 600, color: formData.inStock ? '#10B981' : '#EF4444' }}>
                          <input
                            type="checkbox"
                            name="inStock"
                            checked={Boolean(formData.inStock)}
                            onChange={handleChange}
                            style={{ width: 18, height: 18, cursor: 'pointer' }}
                          />
                          <span>{formData.inStock ? 'In Stock (Available)' : 'Out of Stock'}</span>
                        </label>
                      </div>
                    </div>
                  );
                }

                return null;
              })()}

              {/* Product Gallery Images */}
              <div className="admin-form-section">
                <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', marginBottom: 12 }}>
                  <span style={{ fontSize: '0.74rem', color: 'var(--accent-gold)', fontWeight: 700, letterSpacing: '0.08em', textTransform: 'uppercase' }}>
                    3. Showcase Photography Gallery
                  </span>
                  <span className="form-note-hint" style={{ fontSize: '0.75rem', color: 'var(--text-muted)' }}>
                    First photo is primary card image
                  </span>
                </div>

                {/* Option A Studio Photography Guidelines Banner */}
                <div
                  className="form-note-hint form-image-standard-banner"
                  style={{
                    display: 'flex',
                    alignItems: 'center',
                    gap: 10,
                    padding: '9px 13px',
                    borderRadius: 10,
                    background: 'rgba(201, 168, 76, 0.08)',
                    border: '1px solid rgba(201, 168, 76, 0.22)',
                    marginBottom: 14,
                    fontSize: '0.74rem',
                    color: 'var(--accent-gold, #C9A84C)',
                    lineHeight: 1.45,
                  }}
                >
                  <span style={{ fontSize: '1.05rem', flexShrink: 0 }}>📐</span>
                  <div>
                    <strong style={{ color: '#FAF9FC' }}>Studio Image Standard:</strong>{' '}
                    <span style={{ color: 'var(--text-secondary, #D1D5DB)' }}>
                      Standardize studio photography to <strong style={{ color: '#FAF9FC' }}>1080×1350 px</strong> (4:5 Portrait) or <strong style={{ color: '#FAF9FC' }}>1200×1200 px</strong> (1:1 Square) for razor-sharp product cards, uniform grids, and zero letterboxing.
                    </span>
                  </div>
                </div>

                <div style={{ display: 'flex', flexWrap: 'wrap', gap: 14, alignItems: 'center' }}>
                  {(formData.images || []).map((img, idx) => (
                    <div
                      key={idx}
                      style={{
                        position: 'relative',
                        width: 94,
                        height: 94,
                        borderRadius: 10,
                        overflow: 'hidden',
                        border: idx === 0 ? '2px solid var(--accent-gold)' : '1px solid var(--card-border)',
                        boxShadow: '0 4px 12px rgba(0,0,0,0.3)',
                        flexShrink: 0,
                      }}
                    >
                      <img src={img.url} alt={`Preview ${idx}`} style={{ width: '100%', height: '100%', objectFit: 'cover' }} />
                      {idx === 0 && (
                        <div
                          style={{
                            position: 'absolute',
                            bottom: 0,
                            left: 0,
                            right: 0,
                            background: 'rgba(201, 168, 76, 0.85)',
                            color: '#0A0A0F',
                            fontSize: '0.62rem',
                            fontWeight: 800,
                            textAlign: 'center',
                            padding: '2px 0',
                            letterSpacing: '0.05em',
                            textTransform: 'uppercase',
                          }}
                        >
                          Primary
                        </div>
                      )}
                      <button
                        type="button"
                        onClick={() => {
                          setFormData({ ...formData, images: formData.images.filter((_, i) => i !== idx) });
                        }}
                        style={{
                          position: 'absolute',
                          top: 4,
                          right: 4,
                          width: 22,
                          height: 22,
                          borderRadius: '50%',
                          background: 'rgba(0, 0, 0, 0.75)',
                          border: 'none',
                          color: '#EF4444',
                          cursor: 'pointer',
                          display: 'flex',
                          alignItems: 'center',
                          justifyContent: 'center',
                        }}
                      >
                        <Trash2 size={12} />
                      </button>
                    </div>
                  ))}

                  {/* Upload Button */}
                  <label
                    style={{
                      display: 'flex',
                      flexDirection: 'column',
                      alignItems: 'center',
                      justifyContent: 'center',
                      width: 94,
                      height: 94,
                      borderRadius: 10,
                      border: '1px dashed rgba(201, 168, 76, 0.4)',
                      cursor: uploadingImage ? 'not-allowed' : 'pointer',
                      background: 'rgba(201, 168, 76, 0.04)',
                      color: 'var(--accent-gold)',
                      transition: 'all 0.2s ease',
                      gap: 4,
                      flexShrink: 0,
                    }}
                    onMouseEnter={(e) => {
                      if (!uploadingImage) {
                        e.currentTarget.style.borderColor = 'var(--accent-gold)';
                        e.currentTarget.style.background = 'rgba(201, 168, 76, 0.1)';
                      }
                    }}
                    onMouseLeave={(e) => {
                      if (!uploadingImage) {
                        e.currentTarget.style.borderColor = 'rgba(201, 168, 76, 0.4)';
                        e.currentTarget.style.background = 'rgba(201, 168, 76, 0.04)';
                      }
                    }}
                  >
                    <input
                      type="file"
                      accept="image/*"
                      onChange={handleImageUpload}
                      disabled={uploadingImage}
                      style={{ display: 'none' }}
                    />
                    {uploadingImage ? (
                      <div
                        style={{
                          width: 20,
                          height: 20,
                          borderRadius: '50%',
                          border: '2px solid rgba(201, 168, 76, 0.3)',
                          borderTopColor: 'var(--accent-gold)',
                          animation: 'spin 0.8s linear infinite',
                        }}
                      />
                    ) : (
                      <>
                        <Upload size={20} />
                        <span style={{ fontSize: '0.72rem', fontWeight: 600 }}>Add Photo</span>
                      </>
                    )}
                  </label>
                </div>
                <style>{`
                  @keyframes spin { 0% { transform: rotate(0deg); } 100% { transform: rotate(360deg); } }
                  @media (max-width: 648px) {
                    .form-note-hint,
                    .form-image-standard-banner,
                    .form-section-note {
                      display: none !important;
                    }
                  }
                `}</style>
              </div>

              {/* Status & Display Badges Settings */}
              <div className="admin-form-section">
                <span style={{ display: 'block', fontSize: '0.74rem', color: 'var(--accent-gold)', fontWeight: 700, letterSpacing: '0.08em', textTransform: 'uppercase', marginBottom: 14 }}>
                  4. Visibility & Stock Badges
                </span>
                <div className="admin-form-grid-badges">
                  {[
                    {
                      name: 'isBestseller',
                      label: 'Bestseller Feature',
                      desc: 'Showcases item in the curated Best Sellers section on homepage',
                      Icon: Star,
                      color: 'var(--accent-gold)',
                    },
                    {
                      name: 'isOffer',
                      label: 'Special Offer Tag',
                      desc: 'Highlights item in special offers banner with discount ribbons',
                      Icon: Tag,
                      color: 'var(--accent-pink)',
                    },
                    {
                      name: 'isActive',
                      label: 'Live on Storefront',
                      desc: 'Turn off to temporarily hide piece from customer catalog',
                      Icon: Eye,
                      color: '#10B981',
                    },
                    {
                      name: 'inStock',
                      label: 'Inventory In-Stock',
                      desc: 'Uncheck if sold out to disable purchase on the customer cart',
                      Icon: CheckCircle2,
                      color: '#34D399',
                    },
                  ].map(({ name, label, desc, Icon, color }) => (
                    <div
                      key={name}
                      onClick={() => setFormData((prev) => ({ ...prev, [name]: !prev[name] }))}
                      style={{
                        display: 'flex',
                        alignItems: 'center',
                        gap: 14,
                        cursor: 'pointer',
                        padding: '12px 14px',
                        borderRadius: 12,
                        background: formData[name] ? 'rgba(255, 255, 255, 0.05)' : 'rgba(255, 255, 255, 0.02)',
                        border: formData[name] ? `1px solid ${color}` : '1px solid var(--card-border)',
                        transition: 'all 0.2s ease',
                      }}
                    >
                      <div
                        style={{
                          width: 36,
                          height: 36,
                          borderRadius: 10,
                          background: formData[name] ? `${color}25` : 'rgba(255, 255, 255, 0.04)',
                          color: formData[name] ? color : 'var(--text-muted)',
                          display: 'flex',
                          alignItems: 'center',
                          justifyContent: 'center',
                          flexShrink: 0,
                          transition: 'all 0.2s ease',
                        }}
                      >
                        <Icon size={18} />
                      </div>
                      <div style={{ minWidth: 0, flex: 1 }}>
                        <div style={{ color: 'var(--text-primary)', fontWeight: 600, fontSize: '0.88rem' }}>{label}</div>
                        <div style={{ color: 'var(--text-muted)', fontSize: '0.74rem', marginTop: 2, lineHeight: 1.35 }}>{desc}</div>
                      </div>
                      <div
                        style={{
                          width: 20,
                          height: 20,
                          borderRadius: 6,
                          border: formData[name] ? `2px solid ${color}` : '2px solid rgba(255, 255, 255, 0.2)',
                          background: formData[name] ? color : 'transparent',
                          display: 'flex',
                          alignItems: 'center',
                          justifyContent: 'center',
                          color: '#0A0A0F',
                          flexShrink: 0,
                          transition: 'all 0.2s ease',
                        }}
                      >
                        {formData[name] && <CheckCircle2 size={14} color="#FFFFFF" />}
                      </div>
                    </div>
                  ))}
                </div>
              </div>

              {/* Form Action Buttons */}
              <div style={{ display: 'flex', justifyContent: 'flex-end', gap: 12, marginTop: 12 }}>
                <button type="button" onClick={onClose} className="btn-secondary" style={{ padding: '10px 20px' }}>
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={saving}
                  className="btn-primary"
                  style={{ minWidth: 150, justifyContent: 'center', padding: '10px 24px', gap: 8 }}
                >
                  {saving ? (
                    'Saving Piece...'
                  ) : isEdit ? (
                    'Save Changes'
                  ) : (
                    <>
                      <Plus size={16} /> List Product
                    </>
                  )}
                </button>
              </div>
            </form>
          </motion.div>
        </div>
      )}

      <ConfirmModal
        isOpen={missingImagesConfirm.open}
        onClose={() => {
          if (!saving) setMissingImagesConfirm({ open: false, names: '', count: 0 });
        }}
        onConfirm={async () => {
          setMissingImagesConfirm({ open: false, names: '', count: 0 });
          await performSave();
        }}
        title="Save Without Variation Photos?"
        message={`${missingImagesConfirm.count} colour variation(s) do not have any photos uploaded yet. Do you want to proceed and save anyway?`}
        itemName={missingImagesConfirm.names || null}
        confirmText="Save Anyway"
        cancelText="Go Back"
        type="warning"
        loading={saving}
      />
    </AnimatePresence>
  );
};

export default AddEditProductModal;
