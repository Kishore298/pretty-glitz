const LOCAL_MEDIA_WEBP_RE = /^(https?:\/\/[^?#]+\/uploads\/media\/[^/?#]+?)(?:-(?:200|400|800)w)?\.webp([?#].*)?$/i;

/**
 * Optimizes an image URL for delivery.
 * Supports both local MilesWeb responsive WebP assets (`/uploads/media/<name>.webp`)
 * and legacy Cloudinary URLs (`res.cloudinary.com/<cloud>/image/upload/...`).
 *
 * @param {string} url - The stored image URL
 * @param {number|object} options - Desired width in pixels OR an options object { width, height, crop, gravity }
 * @returns {string} - The size-optimized image URL
 */
export const optimizeImageUrl = (url, options = 600) => {
  if (!url || typeof url !== 'string') {
    return url;
  }

  let width, height, crop = 'limit', gravity;

  if (typeof options === 'number') {
    width = options;
  } else if (options && typeof options === 'object') {
    width = options.width;
    height = options.height;
    crop = options.crop || 'limit';
    gravity = options.gravity;
  }

  // 1. Local MilesWeb storage responsive WebP variants (-200w, -400w, -800w, master .webp)
  const localMatch = url.match(LOCAL_MEDIA_WEBP_RE);
  if (localMatch) {
    const [, basePath, suffix = ''] = localMatch;
    if (width && width <= 240) return `${basePath}-200w.webp${suffix}`;
    if (width && width <= 500) return `${basePath}-400w.webp${suffix}`;
    if (width && width <= 900) return `${basePath}-800w.webp${suffix}`;
    return `${basePath}.webp${suffix}`;
  }

  // 2. Legacy Cloudinary URLs (kept compatible for unmigrated or external links)
  const match =
    url.match(/^(https?:\/\/[^/]*cloudinary\.com\/[^/]+\/image\/upload\/)(.*)$/i) ||
    url.match(/^(https?:\/\/[^/]*cloudinary\.com\/image\/upload\/)(.*)$/i);

  if (!match) {
    return url;
  }

  const [, prefix, rest] = match;
  const firstSlash = rest.indexOf('/');
  const firstSeg = firstSlash === -1 ? '' : rest.slice(0, firstSlash);
  const hasExistingTransforms =
    Boolean(firstSeg) &&
    !/^v\d+$/.test(firstSeg) &&
    /^[a-z]{1,3}_[^,/]+(?:,[a-z]{1,3}_[^,/]+)*$/i.test(firstSeg);

  if (hasExistingTransforms) {
    return url;
  }

  let transformations = 'f_auto,q_auto:good';
  if (crop) transformations += `,c_${crop}`;
  if (width) transformations += `,w_${width}`;
  if (height) transformations += `,h_${height}`;
  if (gravity) transformations += `,g_${gravity}`;

  return `${prefix}${transformations}/${rest}`;
};

/**
 * Generates responsive srcset string for local MilesWeb WebP or Cloudinary images.
 */
export const getResponsiveImageSrcSet = (url, widths = [400, 800, 1600]) => {
  if (!url || typeof url !== 'string') return undefined;

  if (LOCAL_MEDIA_WEBP_RE.test(url)) {
    const seenUrls = new Set();
    const entries = [];
    widths.forEach((w) => {
      const descriptorWidth = w <= 240 ? 200 : w <= 500 ? 400 : w <= 900 ? 800 : w;
      const variantUrl = optimizeImageUrl(url, descriptorWidth);
      if (variantUrl && !seenUrls.has(variantUrl)) {
        seenUrls.add(variantUrl);
        entries.push(`${variantUrl} ${descriptorWidth}w`);
      }
    });
    return entries.length > 1 ? entries.join(', ') : undefined;
  }

  const sample = optimizeImageUrl(url, widths[0]);
  if (!sample || sample === url) return undefined;
  return widths.map((w) => `${optimizeImageUrl(url, w)} ${w}w`).join(', ');
};